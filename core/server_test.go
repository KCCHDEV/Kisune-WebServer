package core

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/KCCHDEV/Kisune-WebServer/src/api"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages"

	"github.com/gorilla/websocket"
)

func testApplication(t testing.TB) (*application, http.Handler) {
	t.Helper()
	db, err := openDatabase(filepath.Join(t.TempDir(), "test.sqlite"), 4, true)
	if err != nil {
		t.Fatal(err)
	}
	app := newApplication(context.Background(), testSite(), db, configuration{
		maxBody: 16 << 20, serverTiming: true, adminKey: "test-key", sessionTTL: time.Hour,
	})
	t.Cleanup(func() {
		app.close()
		if err := db.Close(); err != nil {
			t.Error(err)
		}
	})
	handler, err := app.handler()
	if err != nil {
		t.Fatal(err)
	}
	return app, handler
}

func request(t *testing.T, handler http.Handler, method, path, body string, headers map[string]string, status int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	for name, value := range headers {
		r.Header.Set(name, value)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	if w.Code != status {
		t.Fatalf("%s %s = %d, want %d: %s", method, path, w.Code, status, w.Body)
	}
	return w
}

func TestShowcaseAndGuideLinks(t *testing.T) {
	_, handler := testApplication(t)
	get := func(path string) string {
		return request(t, handler, "GET", path, "", nil, 200).Body.String()
	}
	home, docs := get("/"), get("/docs")
	if !strings.Contains(home, `href="/tour"`) || !strings.Contains(get("/tour"), "data-show-intro") {
		t.Fatal("the illustrated server tour must be reachable from the showcase")
	}
	for _, name := range []string{"home.css", "home.js"} {
		url := testSite().assetURL(name)
		if !strings.Contains(home, url) || !strings.Contains(docs, url) || !strings.Contains(url, "?v=") {
			t.Errorf("missing versioned showcase asset %s", url)
		}
		get(url)
	}
	for _, id := range []string{"try-route", "try-static", "try-stream", "try-cache", "try-api", "realtime", "showcase"} {
		if !strings.Contains(docs, `href="/#`+id+`"`) || !strings.Contains(home, `id="`+id+`"`) {
			t.Errorf("guide does not link to a valid showcase target %s", id)
		}
	}
}

func TestRoutes(t *testing.T) {
	_, handler := testApplication(t)
	for _, path := range []string{
		"/", "/about", "/examples", "/benchmark", "/benchmark/live", "/docs", "/docs/guides", "/docs/layouts",
		"/docs/todos", "/users", "/examples/auth", "/examples/cache", "/examples/htmx", "/examples/routing/42",
		"/examples/routing/files/docs/start", "/examples/sse", "/examples/websocket", "/examples/upload",
		"/examples/testing", "/examples/validation", "/openapi",
	} {
		response := request(t, handler, "GET", path, "", nil, 200)
		if !strings.Contains(response.Body.String(), "<!doctype html>") || !strings.Contains(response.Body.String(), "/public/kit.js") {
			t.Errorf("%s is missing the page layout", path)
		}
	}
	for _, path := range []string{"/healthz", "/readyz", "/api/hello?name=Go", "/api/bench/db", "/api/bench/html", "/api/bench/cached", "/openapi/json", "/public/kit.js"} {
		request(t, handler, "GET", path, "", nil, 200)
	}
	request(t, handler, "GET", "/public/..%2fgo.mod", "", nil, 404)
	request(t, handler, "GET", "/api/missing", "", nil, 404)
	request(t, handler, "GET", "/api/admin/stats", "", nil, 401)
	request(t, handler, "GET", "/api/admin/stats", "", map[string]string{"X-API-Key": "test-key"}, 200)
	hello := request(t, handler, "GET", "/api/hello", "", map[string]string{"X-Request-Id": "trace-1"}, 200)
	if hello.Header().Get("X-Request-Id") != "trace-1" {
		t.Fatal("request id was not preserved")
	}
	request(t, handler, "GET", "/api/admin/jobs", "", map[string]string{"X-API-Key": "test-key"}, 200)
}

func TestUsersAndFragments(t *testing.T) {
	_, handler := testApplication(t)
	request(t, handler, "POST", "/api/users", `{"name":"","email":"x"}`, nil, 422)
	request(t, handler, "POST", "/api/users", `{"name":"Test","email":"test@example.com"} {}`, nil, 400)
	const payload = `{"name":"<script>test</script>","email":"test@example.com"}`
	created := request(t, handler, "POST", "/api/users", payload, nil, 201)
	var u user
	if err := json.Unmarshal(created.Body.Bytes(), &u); err != nil || u.ID < 1 {
		t.Fatalf("invalid user response: %s, %v", created.Body, err)
	}
	request(t, handler, "POST", "/api/users", payload, nil, 409)
	list := request(t, handler, "GET", "/users", "", nil, 200).Body.String()
	if strings.Contains(list, u.Name) || !strings.Contains(list, "&lt;script&gt;test&lt;/script&gt;") {
		t.Fatal("user name was not escaped")
	}
	form := map[string]string{"Content-Type": "application/x-www-form-urlencoded", "HX-Request": "true"}
	response := request(t, handler, "POST", "/users", "name=Demo&email=demo%40example.com", form, 201)
	if !strings.HasPrefix(strings.TrimSpace(response.Body.String()), "<li") {
		t.Fatalf("unexpected fragment: %s", response.Body)
	}
	response = request(t, handler, "POST", "/users", "name=Demo&email=demo%40example.com", form, 422)
	if response.Header().Get("HX-Retarget") != "#form-error" {
		t.Fatal("form error is not targeted")
	}
	results := request(t, handler, "GET", "/examples/htmx/search?q=RGB", "", nil, 200)
	if !strings.Contains(results.Body.String(), "RGB") {
		t.Fatal("product search did not find seeded rows")
	}
}

func TestSessionAndCrossOrigin(t *testing.T) {
	_, handler := testApplication(t)
	request(t, handler, "POST", "/api/me", `{"name":"Kai"}`, map[string]string{"Sec-Fetch-Site": "cross-site"}, 403)
	w := request(t, handler, "POST", "/api/me", `{"name":"Kai"}`, nil, 200)
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != "sid" || !cookies[0].HttpOnly {
		t.Fatalf("invalid session cookie: %v", cookies)
	}
	header := map[string]string{"Cookie": "sid=" + cookies[0].Value}
	w = request(t, handler, "GET", "/api/me", "", header, 200)
	if !strings.Contains(w.Body.String(), "Kai") {
		t.Fatal("session was not loaded")
	}
	w = request(t, handler, "POST", "/api/me", `{"name":"Kim"}`, header, 200)
	replacement := w.Result().Cookies()[0].Value
	w = request(t, handler, "GET", "/api/me", "", header, 200)
	if strings.TrimSpace(w.Body.String()) != `{"user":null}` {
		t.Fatal("rotated session is still active")
	}
	header["Cookie"] = "sid=" + replacement
	request(t, handler, "DELETE", "/api/me", "", header, 200)
	w = request(t, handler, "GET", "/api/me", "", header, 200)
	if strings.TrimSpace(w.Body.String()) != `{"user":null}` {
		t.Fatal("deleted session is still active")
	}
}

func TestCacheAndReadiness(t *testing.T) {
	app, handler := testApplication(t)
	headers := map[string]string{"Accept-Encoding": "br, gzip"}
	first := request(t, handler, "GET", "/about", "", headers, 200)
	second := request(t, handler, "GET", "/about", "", headers, 200)
	if first.Header().Get("X-Cache") != "MISS" || second.Header().Get("X-Cache") != "HIT" {
		t.Fatal("incorrect cache status")
	}
	if second.Header().Get("Content-Encoding") != "br" || second.Header().Get("Server-Timing") == "" {
		t.Fatal("missing content encoding or server timing")
	}
	headers["If-None-Match"] = second.Header().Get("ETag")
	request(t, handler, "GET", "/about", "", headers, 304)
	gzip := request(t, handler, "GET", "/about", "", map[string]string{"Accept-Encoding": "br;q=0, gzip"}, 200)
	if gzip.Header().Get("Content-Encoding") != "gzip" {
		t.Fatal("q=0 encoding was selected")
	}
	app.draining.Store(true)
	request(t, handler, "GET", "/readyz", "", nil, 503)
	request(t, handler, "GET", "/healthz", "", nil, 200)
	request(t, handler, "GET", "/api/hello", "", nil, 503)
}

func TestExistingDatabase(t *testing.T) {
	file := filepath.Join(t.TempDir(), "existing.sqlite")
	old, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	_, err = old.Exec(`
		CREATE TABLE users (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
			created_at TEXT NOT NULL DEFAULT (datetime('now'))
		);
		INSERT INTO users (id,name,email) VALUES (123,'Existing','existing@example.com');
		CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL);
		INSERT INTO products VALUES (123,'Existing product','Test',100);
	`)
	if err != nil {
		old.Close()
		t.Fatal(err)
	}
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := openDatabase(file, 4, true)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var name string
	if err := db.reader.QueryRow("SELECT name FROM users WHERE id = 123").Scan(&name); err != nil || name != "Existing" {
		t.Fatalf("existing user changed: %q, %v", name, err)
	}
	if err := db.reader.QueryRow("SELECT name FROM products WHERE id = 123").Scan(&name); err != nil || name != "Existing product" {
		t.Fatalf("existing product changed: %q, %v", name, err)
	}
}

func TestSSEAndWebSocket(t *testing.T) {
	_, handler := testApplication(t)
	server := httptest.NewServer(handler)
	defer server.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "GET", server.URL+"/examples/sse/stream", nil)
	if err != nil {
		t.Fatal(err)
	}
	res, err := server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	firstLine, err := bufio.NewReader(res.Body).ReadString('\n')
	res.Body.Close()
	if err != nil || firstLine != "event: clock\n" {
		t.Fatalf("SSE first event: %q, %v", firstLine, err)
	}
	url := "ws" + strings.TrimPrefix(server.URL, "http") + "/examples/websocket/socket"
	dial := func() *websocket.Conn {
		t.Helper()
		conn, _, err := websocket.DefaultDialer.DialContext(ctx, url, http.Header{"Origin": {server.URL}})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { conn.Close() })
		conn.SetReadDeadline(time.Now().Add(5 * time.Second))
		if _, _, err := conn.ReadMessage(); err != nil {
			t.Fatal(err)
		}
		return conn
	}
	first, second := dial(), dial()
	if err := first.WriteJSON(map[string]string{"name": "Go", "message": "<b>hello</b>"}); err != nil {
		t.Fatal(err)
	}
	_, message, err := second.ReadMessage()
	if err != nil || !strings.Contains(string(message), "&lt;b&gt;hello&lt;/b&gt;") {
		t.Fatalf("broadcast: %q, %v", message, err)
	}
}

const projectName = "Kitsune"

var testSite = sync.OnceValue(func() *site {
	s, err := newSite(Project{Name: projectName, Examples: true, Files: os.DirFS(".."), RegisterAPI: api.Register,
		Pages: pages.ExamplePages(), Layouts: pages.GeneratedLayouts(),
	})
	if err != nil {
		panic(err)
	}
	return s
})

func discoverFileRoutes(source fs.FS) ([]routeTemplate, error) {
	return testSite().discoverRoutes(source, testSite().templateFunctions)
}
