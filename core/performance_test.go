package core

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func BenchmarkHTTPDispatch(b *testing.B) {
	_, handler := testApplication(b)
	for _, test := range []struct {
		name, method, path string
		status             int
	}{
		{"Text", "GET", "/api/bench/text", http.StatusOK},
		{"JSON", "GET", "/api/hello", http.StatusOK},
		{"NotFound", "GET", "/api/missing", http.StatusNotFound},
		{"WrongMethod", "POST", "/api/hello", http.StatusMethodNotAllowed},
	} {
		b.Run(test.name, func(b *testing.B) {
			req := httptest.NewRequest(test.method, test.path, nil)
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != test.status {
				b.Fatalf("got %d, want %d", res.Code, test.status)
			}
			b.ReportAllocs()
			for b.Loop() {
				handler.ServeHTTP(httptest.NewRecorder(), req)
			}
		})
	}
}

func TestAssetVersionsAndRanges(t *testing.T) {
	_, handler := testApplication(t)
	path := testSite().assetURL("style.css")
	identity := request(t, handler, "GET", path, "", nil, 200)
	br := request(t, handler, "GET", path, "", map[string]string{"Accept-Encoding": "br"}, 200)
	if !strings.Contains(br.Header().Get("Cache-Control"), "immutable") || br.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("unexpected headers: %v", br.Header())
	}
	if br.Header().Get("ETag") == identity.Header().Get("ETag") {
		t.Fatal("different encodings share an ETag")
	}
	partial := request(t, handler, "GET", path, "", map[string]string{"Accept-Encoding": "br", "Range": "bytes=0-15"}, 206)
	if partial.Header().Get("Content-Encoding") != "" || partial.Body.String() != identity.Body.String()[:16] {
		t.Fatal("range request did not return bytes from the identity representation")
	}
	head := request(t, handler, "HEAD", path, "", map[string]string{"Accept-Encoding": "br"}, 200)
	if head.Body.Len() != 0 || head.Header().Get("Content-Length") != br.Header().Get("Content-Length") ||
		head.Header().Get("ETag") != br.Header().Get("ETag") {
		t.Fatal("HEAD did not use the same representation headers as GET")
	}
	disabled := request(t, handler, "GET", path, "", map[string]string{"Accept-Encoding": "gzip;q=0"}, 200)
	if disabled.Header().Get("Content-Encoding") != "" || disabled.Body.String() != identity.Body.String() {
		t.Fatal("response used an encoding the client disabled")
	}
	request(t, handler, "GET", path, "", map[string]string{"If-Match": "\"old\""}, 412)

	stale := request(t, handler, "GET", "/public/style.css?v=old", "", nil, 200)
	if strings.Contains(stale.Header().Get("Cache-Control"), "immutable") {
		t.Fatal("old asset version was marked immutable")
	}
}

func TestCacheClearDuringRender(t *testing.T) {
	cache := newResponseCache()
	ctx := context.Background()
	policy := cachePolicy{fresh: time.Minute}
	started := make(chan struct{})
	finish := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, _, _ = cache.get(ctx, ctx, "/a", policy, func(context.Context) ([]byte, error) {
			close(started)
			<-finish
			return []byte("old"), nil
		})
	}()
	<-started
	defer func() {
		close(finish)
		<-done
	}()
	second := make(chan cachedResponse, 1)
	go func() {
		_, _, _ = cache.get(ctx, ctx, "/b", policy, func(context.Context) ([]byte, error) { return []byte("other"), nil })
		cache.clear()
		entry, _, _ := cache.get(ctx, ctx, "/a", policy, func(context.Context) ([]byte, error) { return []byte("new"), nil })
		second <- entry
	}()
	select {
	case entry := <-second:
		if string(entry.content.identity.body) != "new" {
			t.Fatal("cache clear retained an in-flight entry")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("unrelated cache work blocked behind a render")
	}
}

func BenchmarkPublicResponses(b *testing.B) {
	_, handler := testApplication(b)
	cases := []struct{ name, path, encoding string }{
		{"CSS/Brotli", "/public/style.css", "br"},
		{"CSS/Identity", "/public/style.css", ""},
		{"Page/Gzip", "/about", "gzip"},
		{"Page/Identity", "/about", ""},
	}
	for _, c := range cases {
		b.Run(c.name, func(b *testing.B) {
			request := httptest.NewRequest("GET", c.path, nil)
			request.Header.Set("Accept-Encoding", c.encoding)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != 200 || response.Header().Get("Content-Encoding") != c.encoding {
				b.Fatalf("unexpected response %d with %q encoding", response.Code, response.Header().Get("Content-Encoding"))
			}
			b.ReportAllocs()
			for b.Loop() {
				handler.ServeHTTP(httptest.NewRecorder(), request)
			}
		})
	}
}

func BenchmarkTemplateAssets(b *testing.B) {
	s := testSite()
	names := [...]string{"style.css", "theme.js", "kit.js"}
	for _, name := range names {
		if !strings.Contains(s.assetURL(name), "?v=") {
			b.Fatalf("asset %q has no version", name)
		}
	}
	b.ReportAllocs()
	for b.Loop() {
		for _, name := range names {
			_ = s.assetURL(name)
		}
	}
}
