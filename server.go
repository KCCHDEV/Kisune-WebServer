package main

import (
	"bufio"
	"context"
	"crypto/subtle"
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

//go:embed public templates
var assets embed.FS

type configuration struct {
	host, port, dbFile, adminKey                   string
	production, logRequests, serverTiming, metrics bool
	maxBody                                        int64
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
	db        *sql.DB
	config    configuration
	ctx       context.Context
	cancel    context.CancelFunc
	started   time.Time
	draining  atomic.Bool
	requests  atomic.Uint64
	inflight  atomic.Int64
	clicks    atomic.Uint64
	streams   atomic.Int64
	cache     responseCache
	chat      chatRoom
	benchSlot chan struct{}
}

func newApplication(ctx context.Context, db *sql.DB, cfg configuration) *application {
	ctx, cancel := context.WithCancel(ctx)
	return &application{
		db: db, config: cfg, ctx: ctx, cancel: cancel, started: time.Now(),
		cache:     responseCache{entries: make(map[string]cachedResponse)},
		chat:      chatRoom{clients: make(map[*chatClient]struct{})},
		benchSlot: make(chan struct{}, 1),
	}
}

func (app *application) close() {
	app.cancel()
	app.chat.close()
}

func (app *application) handler() http.Handler {
	mux := http.NewServeMux()
	app.apiRoutes(mux)
	app.pageRoutes(mux)
	app.demoRoutes(mux)
	app.benchRoutes(mux)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"status": "ok", "uptime": app.uptime(), "pid": os.Getpid()})
	})
	mux.HandleFunc("GET /readyz", app.ready)
	if app.config.metrics {
		mux.HandleFunc("GET /metrics", app.metrics)
	}
	mux.HandleFunc("GET /public/{asset...}", staticFile)

	csrf := http.NewCrossOriginProtection()
	for _, origin := range app.config.allowedOrigins {
		if err := csrf.AddTrustedOrigin(origin); err != nil {
			log.Printf("invalid ALLOWED_ORIGINS entry %q: %v", origin, err)
		}
	}
	csrf.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, 403, "Cross-origin request blocked")
	}))
	protected := csrf.Handler(mux)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w = &responseWriter{ResponseWriter: w, started: time.Now(), timing: app.config.serverTiming}
		app.requests.Add(1)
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
			writeError(w, r, 503, "Service Unavailable")
			return
		}
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, app.config.maxBody)
		}
		if app.applyCORS(w, r) {
			return
		}
		if _, pattern := mux.Handler(r); pattern == "" && routeMissing(mux, r) {
			writeError(w, r, 404, "Not Found")
			return
		}
		protected.ServeHTTP(w, r)
	})
}

func routeMissing(mux *http.ServeMux, r *http.Request) bool {
	probe := r.Clone(r.Context())
	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
		probe.Method = method
		if _, pattern := mux.Handler(probe); pattern != "" {
			return false
		}
	}
	return true
}

type responseWriter struct {
	http.ResponseWriter
	started time.Time
	timing  bool
	wrote   bool
}

func (w *responseWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *responseWriter) WriteHeader(status int) {
	if !w.wrote && w.timing {
		w.Header().Set("Server-Timing", fmt.Sprintf("app;dur=%.3f", float64(time.Since(w.started))/float64(time.Millisecond)))
	}
	w.wrote = true
	w.ResponseWriter.WriteHeader(status)
}

func (w *responseWriter) Write(data []byte) (int, error) {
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
	ok := app.db.QueryRowContext(ctx, "SELECT 1").Scan(&one) == nil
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
			writeError(w, r, 401, "Unauthorized")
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

func staticFile(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("asset")
	if !fs.ValidPath(name) || name == "." || strings.ContainsAny(name, "\\:") {
		http.NotFound(w, r)
		return
	}
	data, err := assets.ReadFile("public/" + name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	maxAge := "public, max-age=300"
	if r.URL.Query().Get("v") != "" || strings.HasPrefix(name, "fonts/") {
		maxAge = "public, max-age=31536000, immutable"
	}
	w.Header().Set("Cache-Control", maxAge)
	serveBytes(w, r, name, data, true, hashETag(data))
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON: %v", err)
	}
}

func writeError(w http.ResponseWriter, r *http.Request, status int, message string) {
	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, status, map[string]string{"error": message})
		return
	}
	renderPage(w, status, page{Title: http.StatusText(status), View: "error", Data: message})
}

func internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	writeError(w, r, 500, "Internal Server Error")
}

func bodyError(w http.ResponseWriter, r *http.Request, err error) {
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		writeError(w, r, 413, "Request body too large")
		return
	}
	writeError(w, r, 400, "อ่านข้อมูลที่ส่งมาไม่ได้")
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
