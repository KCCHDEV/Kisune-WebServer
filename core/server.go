package core

import (
	"bufio"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

type configuration struct {
	host, port, dbFile, adminKey                   string
	production, logRequests, serverTiming, metrics bool
	maxBody                                        int64
	dbReaders                                      int
	sessionTTL, shutdownTimeout                    time.Duration
	allowedOrigins, corsOrigins                    []string
	corsCredentials                                bool
}

func loadConfig() (configuration, error) {
	cfg := configuration{
		host: os.Getenv("HOST"), port: env("PORT", "3000"),
		dbFile: env("DB_FILE", "data.sqlite"), adminKey: os.Getenv("ADMIN_KEY"),
		production:  os.Getenv("NODE_ENV") == "production",
		logRequests: os.Getenv("LOG") != "0", serverTiming: os.Getenv("SERVER_TIMING") != "0",
		metrics:         os.Getenv("METRICS") == "1",
		corsCredentials: os.Getenv("CORS_CREDENTIALS") == "1",
		allowedOrigins:  splitOrigins(os.Getenv("ALLOWED_ORIGINS")),
		corsOrigins:     splitOrigins(os.Getenv("CORS_ORIGINS")),
	}
	port, err := strconv.Atoi(cfg.port)
	if err != nil || port < 0 || port > 65535 {
		return cfg, errors.New("PORT is out of range")
	}
	bodyMB, err := positiveInt("MAX_BODY_MB", 16, 1024)
	if err != nil {
		return cfg, err
	}
	cfg.maxBody = int64(bodyMB) * 1024 * 1024
	cfg.dbReaders, err = strconv.Atoi(env("DB_READERS", "4"))
	if err != nil || cfg.dbReaders < 0 || cfg.dbReaders > 32 {
		return cfg, errors.New("DB_READERS is out of range")
	}
	ttl, err := positiveInt("SESSION_TTL", 604800, 31536000)
	if err != nil {
		return cfg, err
	}
	cfg.sessionTTL = time.Duration(ttl) * time.Second
	shutdown, err := positiveInt("SHUTDOWN_TIMEOUT_MS", 10000, 3600000)
	if err != nil {
		return cfg, err
	}
	cfg.shutdownTimeout = time.Duration(shutdown) * time.Millisecond
	if !cfg.production && cfg.adminKey == "" {
		cfg.adminKey = "dev-secret"
	}
	if cfg.production && cfg.adminKey == "dev-secret" {
		return cfg, errors.New("set a distinct ADMIN_KEY in production")
	}
	return cfg, nil
}

func splitOrigins(value string) []string {
	var origins []string
	for _, origin := range strings.Split(value, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

type application struct {
	*site
	db        *database
	config    configuration
	ctx       context.Context
	cancel    context.CancelFunc
	started   time.Time
	draining  atomic.Bool
	requests  atomic.Uint64
	inflight  atomic.Int64
	clicks    atomic.Uint64
	streams   atomic.Int64
	cache     *responseCache
	dataCache DataCache
	images    *imageOptimizer
	chat      chatRoom
	benchSlot chan struct{}
	modules   map[string]PageModule
}

func newApplication(ctx context.Context, site *site, db *database, cfg configuration) *application {
	ctx, cancel := context.WithCancel(ctx)
	app := &application{
		site: site, db: db, config: cfg, ctx: ctx, cancel: cancel, started: time.Now(),
		cache:     newResponseCache(),
		images:    newImageOptimizer(ctx, site.catalog),
		chat:      chatRoom{clients: make(map[*chatClient]struct{})},
		benchSlot: make(chan struct{}, 1),
	}
	if site.project.Modules != nil {
		app.modules = site.project.Modules(Services{
			Reader: db.reader, Writer: db.writer, DataCache: &app.dataCache,
			RevalidatePath: app.cache.revalidatePath, RevalidateTag: app.revalidateTag,
		})
	}
	return app
}

func (app *application) close() {
	app.cancel()
	app.chat.close()
	app.cache.close()
	app.images.cache.close()
}

func (app *application) handler() (http.Handler, error) {
	mux := http.NewServeMux()
	app.apiRoutes(mux)
	app.pageRoutes(mux)
	if app.project.Examples {
		app.demoRoutes(mux)
		app.benchRoutes(mux)
	}
	rules, err := LoadRoutingRules(app.project.Files, "templates/routing.json")
	if err != nil {
		return nil, err
	}
	if err := app.fileRoutes(mux, rules); err != nil {
		return nil, err
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"status": "ok", "uptime": app.uptime(), "pid": os.Getpid()})
	})
	mux.HandleFunc("GET /readyz", app.ready)
	if app.config.metrics {
		mux.HandleFunc("GET /metrics", app.metrics)
	}
	mux.HandleFunc("GET /public/{asset...}", app.staticFile)
	mux.HandleFunc("GET "+imageEndpoint+"{asset...}", app.images.serve)

	csrf := http.NewCrossOriginProtection()
	for _, origin := range app.config.allowedOrigins {
		if err := csrf.AddTrustedOrigin(origin); err != nil {
			log.Printf("invalid ALLOWED_ORIGINS entry %q: %v", origin, err)
		}
	}
	csrf.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		app.writeError(w, r, 403, "Cross-origin request blocked")
	}))
	return app.wrapHTTP(mux, csrf, rules), nil
}

func (app *application) wrapHTTP(mux *http.ServeMux, csrf *http.CrossOriginProtection, rules RoutingRules) http.Handler {
	hasRules := !rules.Empty()
	protected := csrf.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hasRules {
			r = rules.Apply(w, r)
			if r == nil {
				return
			}
		}
		w.(*responseWriter).request = r
		mux.ServeHTTP(w, r)
	}))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		response := &responseWriter{ResponseWriter: w, site: app.site}
		if app.config.serverTiming {
			response.started = time.Now()
		}
		if app.config.metrics {
			app.requests.Add(1)
		}
		app.inflight.Add(1)
		defer app.inflight.Add(-1)
		if app.config.logRequests {
			defer func() { log.Printf("%s %s", r.Method, r.URL.Path) }()
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		if app.draining.Load() && r.URL.Path != "/healthz" && r.URL.Path != "/readyz" {
			app.writeError(response, r, 503, "Service Unavailable")
			return
		}
		if r.Body != nil && r.Body != http.NoBody {
			r.Body = http.MaxBytesReader(w, r.Body, app.config.maxBody)
		}
		if app.applyCORS(response, r) {
			return
		}
		protected.ServeHTTP(response, r)
	})
}

type responseWriter struct {
	http.ResponseWriter
	site     *site
	request  *http.Request
	started  time.Time
	wrote    bool
	replaced bool
}

func (w *responseWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *responseWriter) WriteHeader(status int) {
	if !w.wrote && status == http.StatusNotFound && w.request != nil && w.request.Pattern == "" {
		// ServeMux supplies an empty pattern for its own 404. Preserve the
		// application's error page while keeping one lookup on matched routes.
		r := w.request
		w.request = nil
		w.site.writeError(w, r, status, "Not Found")
		w.replaced = true
		return
	}
	if !w.wrote && !w.started.IsZero() {
		var timing [40]byte
		value := append(timing[:0], "app;dur="...)
		value = strconv.AppendFloat(value, float64(time.Since(w.started))/float64(time.Millisecond), 'f', 3, 64)
		w.Header().Set("Server-Timing", string(value))
	}
	w.wrote = true
	w.ResponseWriter.WriteHeader(status)
}

func (w *responseWriter) Write(data []byte) (int, error) {
	if w.replaced {
		return len(data), nil
	}
	if !w.wrote {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(data)
}

func (w *responseWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	return http.NewResponseController(w.ResponseWriter).Hijack()
}

func (app *application) uptime() int64 {
	return int64(time.Since(app.started).Round(time.Second) / time.Second)
}

func (app *application) ready(w http.ResponseWriter, r *http.Request) {
	if app.draining.Load() {
		writeJSON(w, 503, map[string]any{"status": "draining", "inflight": app.inflight.Load()})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Second)
	defer cancel()
	start := time.Now()
	var one int
	ok := app.db.reader.QueryRowContext(ctx, "SELECT 1").Scan(&one) == nil
	status, code := "ready", 200
	if !ok {
		status, code = "unavailable", 503
	}
	writeJSON(w, code, map[string]any{"status": status, "checks": map[string]any{
		"db": map[string]any{"ok": ok, "ms": float64(time.Since(start)) / float64(time.Millisecond)},
	}})
}

func (app *application) metrics(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	fmt.Fprintf(w, "# TYPE kitsune_http_requests_total counter\nkitsune_http_requests_total %d\n# TYPE kitsune_http_inflight gauge\nkitsune_http_inflight %d\n",
		app.requests.Load(), app.inflight.Load())
}

func (app *application) requireAdmin(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if app.config.adminKey == "" || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-API-Key")), []byte(app.config.adminKey)) != 1 {
			app.writeError(w, r, 401, "Unauthorized")
			return
		}
		next(w, r)
	}
}

func (app *application) applyCORS(w http.ResponseWriter, r *http.Request) bool {
	if !strings.HasPrefix(r.URL.Path, "/api/") || len(app.config.corsOrigins) == 0 {
		return false
	}
	w.Header().Add("Vary", "Origin")
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	for _, allowed := range app.config.corsOrigins {
		if allowed != "*" && allowed != origin {
			continue
		}
		w.Header().Set("Access-Control-Allow-Origin", allowed)
		if allowed != "*" && app.config.corsCredentials {
			w.Header().Set("Access-Control-Allow-Credentials", "true")
		}
		if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(204)
			return true
		}
		break
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON: %v", err)
	}
}

func (site *site) writeError(w http.ResponseWriter, r *http.Request, status int, message string) {
	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, status, map[string]string{"error": message})
		return
	}
	site.renderPage(w, status, page{Title: http.StatusText(status), View: "error", Data: message})
}

func (site *site) internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	site.writeError(w, r, 500, "Internal Server Error")
}

func (site *site) bodyError(w http.ResponseWriter, r *http.Request, err error) {
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		site.writeError(w, r, 413, "Request body too large")
		return
	}
	site.writeError(w, r, 400, "อ่านข้อมูลที่ส่งมาไม่ได้")
}

func decodeBody(r *http.Request, value any) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(value); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		if err != nil {
			return err
		}
		return errors.New("expected one JSON value")
	}
	return nil
}
