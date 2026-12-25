package core

import (
	"context"
	"crypto/subtle"
	"fmt"
	"log"
	"net/http"
	"os"
	"sync/atomic"
	"time"
)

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
	limiter   *Limiter
	jobs      *JobQueue
	sessions  Sessions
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
	if cfg.rateLimit != nil {
		app.limiter = NewLimiter(cfg.rateLimit.max, cfg.rateLimit.windowMs)
	}
	if db != nil {
		app.jobs = newJobQueue(db.writer)
		app.sessions = Sessions{app: app}
		if site.project.Jobs != nil {
			site.project.Jobs(app.jobs)
		}
	}
	if site.project.Modules != nil && db != nil {
		app.modules = site.project.Modules(Services{
			Reader: db.reader, Writer: db.writer, DataCache: &app.dataCache,
			RevalidatePath: app.cache.revalidatePath, RevalidateTag: app.revalidateTag,
			Jobs: app.jobs, Sessions: app.sessions,
		})
	}
	return app
}

func (app *application) close() {
	app.cancel()
	if app.jobs != nil {
		app.jobs.Stop(5 * time.Second)
	}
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
