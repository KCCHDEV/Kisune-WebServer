package core

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"
)

func streamTestRoute(t *testing.T) routeTemplate {
	t.Helper()
	routes, err := discoverFileRoutes(fstest.MapFS{
		"layout.html":     {Data: []byte(`<section aria-label="outer layout">{{.Content}}</section>`)},
		"loading.html":    {Data: []byte(`{{define "title"}}Waiting{{end}}<p role="status">LOADING</p>`)},
		"slow/page.html":  {Data: []byte(`{{define "title"}}Finished{{end}}<h1>{{.Data}}</h1>`)},
		"slow/route.json": {Data: []byte(`{"module":"slow","stream":true}`)},
		"not-found.html":  {Data: []byte(`<p>SCOPED NOT FOUND</p>`)},
		"error.html":      {Data: []byte(`<p>SCOPED FAILURE</p>`)},
	})
	if err != nil || len(routes) != 1 || routes[0].loading.page == nil {
		t.Fatalf("discover streaming route: %v, %v", routes, err)
	}
	return routes[0]
}

func streamTestServer(t *testing.T, module PageModule) *httptest.Server {
	t.Helper()
	route := streamTestRoute(t)
	ctx, cancel := context.WithCancel(context.Background())
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		route.serveStream(ctx, w, r, route.data(r, module, false), module)
	}))
	server.Client().Timeout = 4 * time.Second
	t.Cleanup(func() {
		cancel()
		server.Close()
	})
	return server
}

func readStreamPrefix(t *testing.T, reader *bufio.Reader) string {
	t.Helper()
	var seen strings.Builder
	for {
		line, err := reader.ReadString('\n')
		seen.WriteString(line)
		if err != nil {
			t.Fatalf("read loading HTML: %v (%s)", err, seen.String())
		}
		if strings.Contains(line, "LOADING") {
			return seen.String()
		}
	}
}

func TestFlushesLoadingBeforeLoaderReturns(t *testing.T) {
	release := make(chan struct{})
	unblock := sync.OnceFunc(func() { close(release) })
	defer unblock()
	server := streamTestServer(t, PageModule{Load: func(ctx context.Context, request PageRequest) (any, error) {
		select {
		case <-release:
			return "LOADED " + request.Query.Get("q"), nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}})
	res, err := server.Client().Get(server.URL + "?q=%3Cunsafe%3E")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	reader := bufio.NewReader(res.Body)
	prefix := readStreamPrefix(t, reader)
	if res.StatusCode != 200 || res.Header.Get("Cache-Control") != "no-store" ||
		!strings.Contains(prefix, "outer layout") || !strings.Contains(prefix, "<title>Waiting · ") ||
		strings.Contains(prefix, "LOADED") {
		t.Fatalf("unexpected first chunk: %d %v %s", res.StatusCode, res.Header, prefix)
	}
	unblock()
	last, err := io.ReadAll(reader)
	body := string(last)
	if err != nil || !strings.Contains(body, "LOADED &lt;unsafe&gt;") ||
		!strings.Contains(body, "data-title=\"Finished · ") || !strings.Contains(body, "</html>") ||
		res.Trailer.Get(streamStatusHeader) != "200" {
		t.Fatalf("unexpected streamed completion: %v %v %s", err, res.Trailer, body)
	}
}

func TestStreamErrorBeforeAndAfterHeaders(t *testing.T) {
	for _, test := range []struct {
		name     string
		cause    error
		late     bool
		status   int
		trailer  string
		wantBody string
	}{
		{"early404", ErrPageNotFound, false, 404, "", "SCOPED NOT FOUND"},
		{"late404", ErrPageNotFound, true, 200, "404", "SCOPED NOT FOUND"},
		{"late500", errors.New("database detail"), true, 200, "500", "SCOPED FAILURE"},
	} {
		t.Run(test.name, func(t *testing.T) {
			release := make(chan struct{})
			unblock := sync.OnceFunc(func() { close(release) })
			defer unblock()
			server := streamTestServer(t, PageModule{Load: func(ctx context.Context, _ PageRequest) (any, error) {
				if test.late {
					select {
					case <-release:
					case <-ctx.Done():
						return nil, ctx.Err()
					}
				}
				return nil, test.cause
			}})
			res, err := server.Client().Get(server.URL)
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			reader := bufio.NewReader(res.Body)
			if test.late {
				readStreamPrefix(t, reader)
				unblock()
			}
			body, err := io.ReadAll(reader)
			if err != nil || res.StatusCode != test.status || res.Trailer.Get(streamStatusHeader) != test.trailer ||
				!strings.Contains(string(body), test.wantBody) || strings.Contains(string(body), "database detail") {
				t.Fatalf("unexpected error response: %d %v %v %s", res.StatusCode, res.Trailer, err, body)
			}
		})
	}
}

func TestStreamDisconnectCancelsLoader(t *testing.T) {
	canceled := make(chan struct{})
	server := streamTestServer(t, PageModule{Load: func(ctx context.Context, _ PageRequest) (any, error) {
		<-ctx.Done()
		close(canceled)
		return nil, ctx.Err()
	}})
	res, err := server.Client().Get(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	select {
	case <-canceled:
	case <-time.After(2 * time.Second):
		t.Fatal("disconnect did not cancel the page loader")
	}
}

func TestBoostNavigationUsesBufferedStreamRoute(t *testing.T) {
	_, handler := testApplication(t)
	response := request(t, handler, "GET", "/examples/stream", "", map[string]string{"HX-Request": "true", "HX-Boosted": "true"}, 200)
	if !strings.Contains(response.Body.String(), "<h2>สินค้าใน SQLite</h2>") ||
		strings.Contains(response.Body.String(), "data-kitsune-stream-loading") ||
		response.Header().Get("Trailer") != "" {
		t.Fatalf("Kit navigation did not use complete HTML: %v", response.Header())
	}
}

func TestTemplRouteStreamsItsLoadingLayout(t *testing.T) {
	_, handler := testApplication(t)
	server := httptest.NewServer(handler)
	defer server.Close()
	server.Client().Timeout = 4 * time.Second
	res, err := server.Client().Get(server.URL + "/examples/stream")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	reader := bufio.NewReader(res.Body)
	prefix, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(prefix, "data-kitsune-stream-loading") ||
		!strings.Contains(prefix, "<h1>Streaming SSR</h1>") || strings.Contains(prefix, "สินค้าใน SQLite") {
		t.Fatalf("unexpected loading chunk: %v: %s", err, prefix)
	}
	suffix, err := io.ReadAll(reader)
	if err != nil || res.StatusCode != http.StatusOK || res.Trailer.Get(streamStatusHeader) != "200" ||
		!strings.Contains(string(suffix), "data-kitsune-stream-result") ||
		!strings.Contains(string(suffix), "<h2>สินค้าใน SQLite</h2>") ||
		!strings.HasSuffix(string(suffix), "</html>") {
		t.Fatalf("unexpected completed stream: %d %v %v: %s", res.StatusCode, res.Trailer, err, suffix)
	}
}
