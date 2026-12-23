package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/KCCHDEV/Kisune-WebServer/core"
)

func TestDispatchPreservesNotFoundAndAllowedMethods(t *testing.T) {
	_, handler := testApplication(t)
	api := request(t, handler, "GET", "/api/missing", "", nil, 404)
	if !strings.HasPrefix(api.Header().Get("Content-Type"), "application/json") || !strings.Contains(api.Body.String(), `"error":"Not Found"`) {
		t.Fatalf("API 404: %v %s", api.Header(), api.Body)
	}
	page := request(t, handler, "GET", "/missing", "", nil, 404)
	if !strings.Contains(page.Body.String(), "<html") {
		t.Fatalf("page 404: %s", page.Body)
	}
	method := request(t, handler, "POST", "/api/hello", "", nil, 405)
	if method.Header().Get("Allow") != "GET, HEAD" {
		t.Fatalf("unexpected Allow header: %s", method.Header().Get("Allow"))
	}
	matched := request(t, handler, "GET", "/public/does-not-exist.css", "", nil, 404)
	if !strings.HasPrefix(matched.Header().Get("Content-Type"), "text/plain") {
		t.Fatalf("ServeMux replaced a matched route's response: %v", matched.Header())
	}
}

func TestRoutingRulesKeepNativeMuxBehavior(t *testing.T) {
	app, _ := testApplication(t)
	rules, err := core.CompileRoutingRules([]byte(`{
		"headers":[{"source":"/guide/*","headers":{"X-Section":"guides"}}],
		"rewrites":[{"source":"/guide/start","destination":"/docs/start"}],
		"redirects":[{"source":"/old","destination":"/guide/start","permanent":true}]
	}`))
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /docs/{slug}", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, "%s %s", r.PathValue("slug"), r.URL.Query().Get("mode"))
	})
	handler := app.wrapHTTP(mux, http.NewCrossOriginProtection(), rules)
	redirect := request(t, handler, "GET", "/old?mode=a%2Bb", "", nil, 308)
	if redirect.Header().Get("Location") != "/guide/start?mode=a%2Bb" {
		t.Fatalf("redirect dropped the path or query: %v", redirect.Header())
	}
	rewritten := request(t, handler, "GET", "/guide/start?mode=a%2Bb", "", nil, 200)
	if rewritten.Header().Get("X-Section") != "guides" || rewritten.Body.String() != "start a+b" || rewritten.Header().Get("Location") != "" {
		t.Fatalf("rewrite lost headers, path values, or query: %v %q", rewritten.Header(), rewritten.Body)
	}
	request(t, handler, "POST", "/old", "", map[string]string{"Sec-Fetch-Site": "cross-site"}, 403)
	request(t, handler, "POST", "/guide/start", "", nil, 405)
}

func TestRoutingRulesRejectInvalidConfiguration(t *testing.T) {
	for _, source := range []string{
		`null`,
		`{"redirects":[{"source":"/a","destination":"//external.example/x"}]}`,
		`{"redirects":[{"source":"/a","destination":"/b"},{"source":"/b","destination":"/a"}]}`,
		`{"rewrites":[{"source":"/a","destination":"/b"},{"source":"/a","destination":"/c"}]}`,
		`{"headers":[{"source":"/a","headers":{"Content-Length":"1"}}]}`,
		`{"headers":[{"source":"/a","headers":{"X-Name":"one\r\ntwo"}}]}`,
	} {
		if _, err := core.CompileRoutingRules([]byte(source)); err == nil {
			t.Errorf("accepted invalid routing configuration: %s", source)
		}
	}
}

func TestFileMiddlewareWrapsPageAndActions(t *testing.T) {
	app, _ := testApplication(t)
	source := fstest.MapFS{
		"private/page.html":  {Data: []byte(`<h1>private</h1><form action="{{.Actions.save}}" method="post"></form>`)},
		"private/route.json": {Data: []byte(`{"module":"test","middleware":["stamp","guard"]}`)},
	}
	routes, err := discoverFileRoutes(source)
	if err != nil {
		t.Fatal(err)
	}
	modules := map[string]pageModule{"test": {actions: map[string]http.HandlerFunc{
		"save": func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) },
	}}}
	middleware := map[string]routeMiddleware{
		"stamp": func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("X-Order", "stamp")
				next.ServeHTTP(w, r)
			})
		},
		"guard": func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if w.Header().Get("X-Order") != "stamp" || r.Header.Get("X-Test-Access") != "yes" {
					w.WriteHeader(403)
					return
				}
				next.ServeHTTP(w, r)
			})
		},
	}
	mux := http.NewServeMux()
	if err := app.registerFileRoutes(mux, routes, modules, middleware); err != nil {
		t.Fatal(err)
	}
	request(t, mux, "GET", "/private", "", nil, 403)
	request(t, mux, "POST", "/private/_/save", "", nil, 403)
	access := map[string]string{"X-Test-Access": "yes"}
	page := request(t, mux, "GET", "/private", "", access, 200)
	if !strings.Contains(page.Body.String(), "/private/_/save") || page.Header().Get("Cache-Control") != "no-store" ||
		page.Header().Get("X-Cache") != "" {
		t.Fatalf("middleware did not wrap an uncached page: %v", page.Header())
	}
	request(t, mux, "POST", "/private/_/save", "", access, 204)
	if err := app.registerFileRoutes(http.NewServeMux(), routes, modules, nil); err == nil {
		t.Fatal("missing middleware name did not fail route registration")
	}
}

func TestMiddlewareRoutesRejectSharedRenderPolicies(t *testing.T) {
	for _, config := range []string{
		`{"middleware":["guard"],"prerender":true}`,
		`{"middleware":["guard"],"cache":{"revalidate":60}}`,
	} {
		_, err := discoverFileRoutes(fstest.MapFS{
			"private/page.html":  {Data: []byte("<h1>private</h1>")},
			"private/route.json": {Data: []byte(config)},
		})
		if err == nil {
			t.Fatalf("accepted shared rendering on a middleware route: %s", config)
		}
	}
}
