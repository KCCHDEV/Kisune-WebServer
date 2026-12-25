package core

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strconv"
	"strings"
	"time"
)

func (app *application) benchRoutes(mux *http.ServeMux) {
	app.cachedPage(mux, "/benchmark", 10*time.Second, page{Title: "ทดสอบความเร็ว", View: "benchmark"})
	renderLive := func(context.Context) ([]byte, error) {
		return app.pageBytes(page{Title: "สถานะเซิร์ฟเวอร์", View: "bench-info", Data: app.serverInfo()})
	}
	mux.HandleFunc("GET /benchmark/live", func(w http.ResponseWriter, r *http.Request) {
		app.cachedHTML(w, r, cachePolicy{fresh: 10 * time.Second}, renderLive)
	})
	mux.HandleFunc("POST /benchmark", app.inProcess)
	mux.HandleFunc("GET /api/bench/inprocess", app.inProcess)
	mux.HandleFunc("GET /api/bench/info", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, app.serverInfo())
	})
	mux.HandleFunc("GET /api/bench/text", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprint(w, "Hello, Kitsune!")
	})
	mux.HandleFunc("GET /api/bench/json", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"message": "Hello, Kitsune!", "runtime": "go", "time": time.Now().UnixMilli()})
	})
	mux.HandleFunc("GET /api/bench/db", func(w http.ResponseWriter, r *http.Request) {
		row := app.db.reader.QueryRowContext(r.Context(), "SELECT id,name,category,price FROM products WHERE id >= ? ORDER BY id LIMIT 1", 1+rand.IntN(productCount))
		item, err := scanProduct(row)
		if err != nil {
			app.internalError(w, r, err)
			return
		}
		writeJSON(w, 200, item)
	})
	mux.HandleFunc("GET /api/bench/html", func(w http.ResponseWriter, r *http.Request) {
		list, err := app.benchProducts(r.Context())
		if err != nil {
			app.internalError(w, r, err)
			return
		}
		app.renderFragment(w, 200, "product-table", list)
	})
	renderProducts := func(ctx context.Context) ([]byte, error) {
		list, err := app.benchProducts(ctx)
		if err != nil {
			return nil, err
		}
		var output strings.Builder
		err = app.viewComponent(app.views, "product-table", list).Render(ctx, &output)
		return []byte(output.String()), err
	}
	mux.HandleFunc("GET /api/bench/cached", func(w http.ResponseWriter, r *http.Request) {
		app.cachedHTML(w, r, cachePolicy{fresh: time.Minute}, renderProducts)
	})
}

func (app *application) benchProducts(ctx context.Context) ([]product, error) {
	return queryList(ctx, app.db.reader, scanProduct,
		"SELECT id,name,category,price FROM products WHERE id > ? ORDER BY id LIMIT 50", rand.IntN(productCount-50))
}

func (app *application) serverInfo() map[string]any {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	mode := "dev"
	if app.config.production {
		mode = "production"
	}
	return map[string]any{
		"go": runtime.Version(), "core": "Kitsune", "platform": runtime.GOOS + " " + runtime.GOARCH,
		"cores": runtime.NumCPU(), "memoryMB": mem.Sys / (1024 * 1024), "uptime": app.uptime(), "mode": mode,
		"jobs": app.jobsStats(),
	}
}

func (app *application) jobsStats() any {
	if app.jobs == nil {
		return JobStats{}
	}
	return app.jobs.Stats()
}

type benchResult struct {
	ID        string  `json:"id"`
	Label     string  `json:"label"`
	Route     string  `json:"route"`
	N         int     `json:"n"`
	MS        float64 `json:"ms"`
	OpsPerSec int64   `json:"opsPerSec"`
	NSPerOp   int64   `json:"nsPerOp"`
}

func (app *application) inProcess(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	n := 50000
	value := r.URL.Query().Get("n")
	if r.Method == http.MethodPost {
		if err := r.ParseForm(); err != nil {
			app.bodyError(w, r, err)
			return
		}
		value = r.PostForm.Get("n")
	}
	if value != "" {
		n, _ = strconv.Atoi(value)
	}
	if n < 1000 || n > 200000 {
		app.validationError(w, r, []validationIssue{{"n", "จำนวน request ต้องอยู่ระหว่าง 1,000–200,000"}})
		return
	}
	select {
	case app.benchSlot <- struct{}{}:
		defer func() { <-app.benchSlot }()
	default:
		w.Header().Set("Retry-After", "1")
		app.writeError(w, r, 429, "กำลังรัน benchmark")
		return
	}
	results, err := app.benchmark(r.Context(), n)
	if err != nil {
		if r.Context().Err() == nil {
			app.internalError(w, r, err)
		}
		return
	}
	if r.Method == http.MethodPost {
		app.renderFragment(w, 200, "bench-results", results)
		return
	}
	writeJSON(w, 200, results)
}

func (app *application) benchmark(ctx context.Context, n int) ([]benchResult, error) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /text", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "Hello, Kitsune!")
	})
	mux.HandleFunc("GET /json", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"message": "Hello, Kitsune!", "ok": true})
	})
	mux.HandleFunc("GET /users/{id}", func(w http.ResponseWriter, r *http.Request) {
		if id, ok := app.pathID(w, r); ok {
			writeJSON(w, 200, map[string]int64{"id": id})
		}
	})
	mux.HandleFunc("POST /validate", func(w http.ResponseWriter, r *http.Request) {
		var input struct {
			Name string
			Age  int
		}
		if err := decodeBody(r, &input); err != nil || input.Name == "" || input.Age < 0 {
			w.WriteHeader(422)
			return
		}
		writeJSON(w, 200, map[string]string{"hello": input.Name})
	})
	cases := []struct{ id, label, method, path, body string }{
		{"text", "ข้อความล้วน", "GET", "/text", ""},
		{"json", "ตอบ JSON", "GET", "/json", ""},
		{"params", "Path param + validate", "GET", "/users/42", ""},
		{"body", "Parse + validate body", "POST", "/validate", `{"name":"Go","age":3}`},
	}
	results := make([]benchResult, 0, len(cases))
	for _, c := range cases {
		run := func() int {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequestWithContext(ctx, c.method, c.path, strings.NewReader(c.body)))
			return w.Code
		}
		if status := run(); status != 200 {
			return nil, fmt.Errorf("benchmark %s returned %d", c.id, status)
		}
		start := time.Now()
		for i := 0; i < n; i++ {
			if err := ctx.Err(); err != nil {
				return nil, err
			}
			run()
		}
		elapsed := time.Since(start)
		results = append(results, benchResult{
			ID: c.id, Label: c.label, Route: c.method + " " + c.path, N: n,
			MS:        float64(elapsed) / float64(time.Millisecond),
			OpsPerSec: int64(float64(n) / elapsed.Seconds()), NSPerOp: elapsed.Nanoseconds() / int64(n),
		})
	}
	return results, nil
}
