package main

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

//go:embed client.js dashboard.js dashboard.css inspector.js inspector.css
var devAssets embed.FS

const maxBuildLog = 48 << 10
const recentLimit = 60

type requestStartKey struct{}

type devRequest struct {
	Method    string `json:"method"`
	Path      string `json:"path"`
	Status    int    `json:"status"`
	ElapsedMS int64  `json:"elapsedMs"`
	Cache     string `json:"cache,omitempty"`
}

type buildLog struct {
	mu      sync.Mutex
	data    []byte
	stopped bool
	cut     bool
}

func (b *buildLog) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if !b.stopped {
		remaining := maxBuildLog - len(b.data)
		b.cut = b.cut || len(data) > remaining
		b.data = append(b.data, data[:min(remaining, len(data))]...)
	}
	return len(data), nil
}

func (b *buildLog) stop() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.stopped = true
	b.data = nil
}

func (b *buildLog) report(err error) string {
	b.mu.Lock()
	defer b.mu.Unlock()
	report := err.Error()
	if data := strings.TrimSpace(string(b.data)); data != "" {
		report += "\n\n" + data
	}
	if b.cut {
		report += "\n\n[Build output truncated. See the terminal for the full log.]"
	}
	return report
}

type devState struct {
	Tools      bool     `json:"tools"`
	Status     string   `json:"status"`
	Revision   string   `json:"revision"`
	Styles     uint64   `json:"styles"`
	Build      int      `json:"build"`
	ElapsedMS  int64    `json:"elapsedMs"`
	Files      []string `json:"files"`
	FileCount  int      `json:"fileCount"`
	ErrorBuild int      `json:"errorBuild,omitempty"`
	Error      string   `json:"error,omitempty"`
}

type preview struct {
	mu           sync.RWMutex
	proxy        http.Handler
	state        devState
	changed      chan struct{}
	public       *os.Root
	requests     [recentLimit]devRequest
	requestCount int
	requestNext  int
	rebuild      chan struct{}
}

func newPreview(public *os.Root) *preview {
	return &preview{
		state: devState{Status: "starting", Files: []string{}}, changed: make(chan struct{}), public: public, rebuild: make(chan struct{}, 1),
	}
}

func (p *preview) publish(update func(*devState)) {
	p.mu.Lock()
	defer p.mu.Unlock()
	update(&p.state)
	close(p.changed)
	p.changed = make(chan struct{})
}

func (p *preview) buildStarted(number int, files []string) {
	p.publish(func(s *devState) {
		s.Status, s.Build, s.ElapsedMS = "building", number, 0
		s.Files, s.FileCount = files[:min(len(files), 20)], len(files)
	})
}

func (p *preview) buildReady(proxy http.Handler, revision string, started time.Time) {
	p.publish(func(s *devState) {
		p.proxy = proxy
		s.Status, s.Revision, s.Error, s.ErrorBuild = "ready", revision, "", 0
		s.ElapsedMS = time.Since(started).Milliseconds()
	})
}

func (p *preview) buildFailed(started time.Time, diagnostic string) {
	p.publish(func(s *devState) {
		s.Status, s.Error, s.ErrorBuild = "failed", diagnostic, s.Build
		s.ElapsedMS = time.Since(started).Milliseconds()
	})
}

func (p *preview) stylesChanged(files []string) {
	p.publish(func(s *devState) {
		s.Styles++
		s.Files, s.FileCount = files[:min(len(files), 20)], len(files)
	})
}

func (p *preview) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /_kitsune/live-reload.js", devAsset("client.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /_kitsune/live-reload", p.events)
	mux.HandleFunc("GET /_kitsune/dev/{$}", localOnly(dashboard))
	mux.HandleFunc("GET /_kitsune/dev/dashboard.js", localOnly(devAsset("dashboard.js", "text/javascript; charset=utf-8")))
	mux.HandleFunc("GET /_kitsune/dev/dashboard.css", localOnly(devAsset("dashboard.css", "text/css; charset=utf-8")))
	mux.HandleFunc("GET /_kitsune/dev/routes.json", localOnly(p.serve))
	mux.HandleFunc("GET /_kitsune/dev/route.json", localOnly(p.serve))
	mux.HandleFunc("GET /_kitsune/dev/inspector.js", localOnly(devAsset("inspector.js", "text/javascript; charset=utf-8")))
	mux.HandleFunc("GET /_kitsune/dev/inspector.css", localOnly(devAsset("inspector.css", "text/css; charset=utf-8")))
	protect := http.NewCrossOriginProtection()
	mux.Handle("POST /_kitsune/dev/rebuild", protect.Handler(localOnly(p.requestBuild)))
	mux.HandleFunc("GET /_kitsune/dev/requests.json", localOnly(p.recentRequests))
	mux.HandleFunc("/_kitsune/dev/", http.NotFound)
	mux.HandleFunc("GET /public/{asset...}", p.servePublic)
	mux.HandleFunc("/", p.serve)
}

func localClient(r *http.Request) bool {
	remote, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || !net.ParseIP(remote).IsLoopback() {
		return false
	}
	host := strings.Trim(r.Host, "[]")
	if value, _, err := net.SplitHostPort(r.Host); err == nil {
		host = value
	}
	return strings.EqualFold(host, "localhost") || net.ParseIP(host).IsLoopback()
}

func localOnly(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !localClient(r) {
			http.NotFound(w, r)
			return
		}
		next(w, r)
	}
}

func (p *preview) serve(w http.ResponseWriter, r *http.Request) {
	p.mu.RLock()
	proxy := p.proxy
	p.mu.RUnlock()
	if proxy == nil {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		if r.Method != http.MethodHead {
			io.WriteString(w, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Kitsune Dev</title><p>Waiting for the first Kitsune build.</p><script src="/_kitsune/live-reload.js" defer></script></html>`)
		}
		return
	}
	if strings.HasPrefix(r.URL.Path, "/_kitsune/dev/") {
		proxy.ServeHTTP(w, r)
		return
	}
	started := context.WithValue(r.Context(), requestStartKey{}, time.Now())
	proxy.ServeHTTP(w, r.WithContext(started))
}

func (p *preview) proxyTo(address *url.URL) *httputil.ReverseProxy {
	proxy := httputil.NewSingleHostReverseProxy(address)
	proxy.ModifyResponse = func(response *http.Response) error {
		p.recordRequest(response.Request, response.StatusCode, response.Header.Get("X-Cache"))
		return nil
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, _ error) {
		p.recordRequest(r, http.StatusBadGateway, "")
		http.Error(w, "Kitsune worker unavailable", http.StatusBadGateway)
	}
	return proxy
}

func (p *preview) recordRequest(r *http.Request, status int, cache string) {
	started, ok := r.Context().Value(requestStartKey{}).(time.Time)
	if !ok {
		return
	}
	path := r.URL.EscapedPath()
	if len(path) > 4096 {
		path = path[:4096] + "..."
	}
	entry := devRequest{
		Method: r.Method, Path: path, Status: status, ElapsedMS: time.Since(started).Milliseconds(), Cache: cache,
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.requests[p.requestNext] = entry
	p.requestNext = (p.requestNext + 1) % recentLimit
	p.requestCount = min(p.requestCount+1, recentLimit)
}

func (p *preview) recentRequests(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	p.mu.RLock()
	requests := make([]devRequest, 0, p.requestCount)
	for i := 0; i < p.requestCount; i++ {
		index := (p.requestNext + recentLimit - 1 - i) % recentLimit
		entry := p.requests[index]
		if path == "" || entry.Path == path || strings.HasPrefix(entry.Path, strings.TrimSuffix(path, "/")+"/_/") {
			requests = append(requests, entry)
		}
	}
	p.mu.RUnlock()
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(requests)
}

func (p *preview) requestBuild(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("X-Kitsune-Dev") != "rebuild" {
		http.Error(w, "Expected a dev rebuild request", http.StatusBadRequest)
		return
	}
	select {
	case p.rebuild <- struct{}{}:
	default:
	}
	w.WriteHeader(http.StatusAccepted)
}

func (p *preview) servePublic(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("asset")
	if !stylesheet("public/" + name) {
		p.serve(w, r)
		return
	}
	file, err := p.public.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/css; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, time.Time{}, file)
}

func (p *preview) events(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	if r.Method == http.MethodHead {
		return
	}
	local := localClient(r)
	controller := http.NewResponseController(w)
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		p.mu.RLock()
		state, changed := p.state, p.changed
		p.mu.RUnlock()
		state.Tools = local
		if !local {
			state.Error, state.ErrorBuild, state.Files, state.FileCount = "", 0, []string{}, 0
		}
		data, err := json.Marshal(state)
		if err != nil {
			return
		}
		_ = controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if _, err := fmt.Fprintf(w, "data: %s\n\n", data); err != nil || controller.Flush() != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-changed:
		case <-heartbeat.C:
		}
	}
}

func devAsset(name, contentType string) http.HandlerFunc {
	body, err := devAssets.ReadFile(name)
	if err != nil {
		panic(err)
	}
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Method != http.MethodHead {
			_, _ = w.Write(body)
		}
	}
}

func dashboard(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodHead {
		return
	}
	io.WriteString(w, `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Kitsune Dev</title>
  <link rel="stylesheet" href="/_kitsune/dev/dashboard.css">
  <script src="/_kitsune/dev/dashboard.js" defer></script>
</head>
<body><main>
  <header><h1>Kitsune Dev</h1><a href="/">Open app</a></header>
  <section aria-labelledby="build-heading">
    <h2 id="build-heading">Build</h2>
    <p id="build-status" role="status">Connecting…</p>
    <details id="files" hidden><summary></summary><ul></ul></details>
    <pre id="diagnostic" hidden></pre>
  </section>
  <section aria-labelledby="routes-heading">
    <h2 id="routes-heading">File routes</h2>
    <label>Filter routes <input type="search" id="route-filter" placeholder="Path, source or module"></label>
    <div class="table-wrap"><table>
      <thead><tr><th>Path</th><th>Source</th><th>Module</th><th>Rendering</th></tr></thead>
      <tbody id="routes"></tbody>
    </table></div>
    <p id="route-status" role="status">Waiting for a successful build.</p>
  </section>
  <section aria-labelledby="requests-heading">
    <h2 id="requests-heading">Recent app requests</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Method</th><th>Path</th><th>Status</th><th>Time to headers</th></tr></thead>
      <tbody id="requests"></tbody>
    </table></div>
    <p id="request-status">Waiting for requests.</p>
  </section>
</main></body></html>`)
}
