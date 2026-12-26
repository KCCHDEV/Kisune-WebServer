package core

import (
	"html"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestFlatPagesAndLegacyRouteTrees(t *testing.T) {
	primary := fstest.MapFS{
		"index.html":              {Data: []byte("<h1>Home</h1>")},
		"users/[id].html":         {Data: []byte("<h1>{{.Params.id}}</h1>")},
		"users/[id].route.json":   {Data: []byte(`{"module":"users"}`)},
		"docs/[...slug].html":     {Data: []byte("<h1>{{.Params.slug}}</h1>")},
		"(shop)/cart.html":        {Data: []byte("<h1>Cart</h1>")},
		"cart/checkout/page.html": {Data: []byte("<h1>Checkout</h1>")},
		"_shared/hidden.html":     {Data: []byte("private")},
		"_helper.html":            {Data: []byte("private")},
	}
	legacy := fstest.MapFS{"legacy/page.html": {Data: []byte("<h1>Legacy</h1>")}}
	routes, err := testSite().discoverRouteTrees([]fs.FS{primary, legacy}, testSite().templateFunctions)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"/{$}": true, "/users/{id}": true, "/docs/{slug...}": true, "/cart": true, "/cart/checkout": true, "/legacy": true}
	for _, route := range routes {
		if !want[route.pattern] {
			t.Errorf("unexpected route %s", route.pattern)
		}
		delete(want, route.pattern)
		if route.pattern == "/users/{id}" && route.config.Module != "users" {
			t.Fatal("flat page did not load its sidecar route config")
		}
	}
	if len(want) != 0 {
		t.Fatalf("missing routes: %v", want)
	}
}

func TestProductErrorBoundaries(t *testing.T) {
	app, handler := testApplication(t)
	missing := request(t, handler, "GET", "/examples/products/9999999", "", nil, 404)
	if !strings.Contains(missing.Body.String(), "<h1>ไม่พบสินค้า</h1>") ||
		missing.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("missing product did not use its error template: %s", missing.Body)
	}
	app.db.reader.Close()
	broken := request(t, handler, "GET", "/examples/products/1", "", nil, 500)
	if !strings.Contains(broken.Body.String(), "<h1>โหลดสินค้าไม่สำเร็จ</h1>") ||
		strings.Contains(broken.Body.String(), "database is closed") ||
		broken.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("loader failure did not use its error template: %s", broken.Body)
	}
}

func TestRouteBoundaryFallsBackToAncestor(t *testing.T) {
	source := fstest.MapFS{
		"catalog/layout.html":      {Data: []byte("<section>{{.Content}}</section>")},
		"catalog/error.html":       {Data: []byte("<h1>Catalog error {{.Status}}</h1>")},
		"catalog/[id]/layout.html": {Data: []byte("<article>{{.Content}}</article>")},
		"catalog/[id]/error.html":  {Data: []byte("<p>{{.Data.Invalid.Method}}</p>")},
		"catalog/[id]/page.html":   {Data: []byte("<h1>{{.Params.id}}</h1>")},
	}
	routes, err := discoverFileRoutes(source)
	if err != nil || len(routes) != 1 {
		t.Fatalf("route discovery: %v, %v", routes, err)
	}
	r := httptest.NewRequest("GET", "/catalog/9", nil)
	w := httptest.NewRecorder()
	routes[0].writeError(w, r, PageView{Data: "not a struct"}, fs.ErrPermission)
	if w.Code != 500 || !strings.Contains(w.Body.String(), "<section><h1>Catalog error 500</h1></section>") ||
		strings.Contains(w.Body.String(), "<article>") {
		t.Fatalf("unexpected boundary response: %d: %s", w.Code, w.Body)
	}
}

func TestFileRoutes(t *testing.T) {
	_, handler := testApplication(t)
	guide := request(t, handler, "GET", "/docs/guides", "", nil, 200)
	if !strings.Contains(guide.Body.String(), "<title>คู่มือ · "+html.EscapeString(projectName)+"</title>") ||
		!strings.Contains(guide.Body.String(), `aria-label="คู่มือ Kitsune"`) {
		t.Fatal("page is missing its metadata or directory layout")
	}
	wildcard := request(t, handler, "GET", "/examples/routing/files/docs/start", "", nil, 200)
	if !strings.Contains(wildcard.Body.String(), "<p>docs/start</p>") {
		t.Fatal("catch-all parameter was not passed to the page")
	}
	dynamic := request(t, handler, "GET", "/examples/routing/%3Cscript%3E", "", nil, 200)
	if !strings.Contains(dynamic.Body.String(), "<p>&lt;script&gt;</p>") || dynamic.Header().Get("X-Cache") != "" {
		t.Fatal("parameterized page was not escaped or was cached")
	}
	request(t, handler, "GET", "/(docs)/docs/guides", "", nil, 404)
}

func TestFileRouteNestedLayouts(t *testing.T) {
	source := fstest.MapFS{
		"layout.html":                     {Data: []byte("<section>{{.Content}}</section>")},
		"(group)/coffee/layout.html":      {Data: []byte("<article>{{.Content}}</article>")},
		"(group)/coffee/[name]/page.html": {Data: []byte(`{{define "title"}}{{.Params.name}}{{end}}<p>{{.Params.name}}</p>`)},
	}
	routes, err := discoverFileRoutes(source)
	if err != nil || len(routes) != 1 || routes[0].pattern != "/coffee/{name}" {
		t.Fatalf("unexpected routes: %v, %v", routes, err)
	}
	r, _ := http.NewRequest("GET", "/coffee/latte", nil)
	r.SetPathValue("name", "latte & cream")
	body, err := routes[0].render(r.Context(), routes[0].data(r, PageModule{}, false), PageModule{})
	if err != nil {
		t.Fatal(err)
	}
	output := string(body)
	if !strings.Contains(output, "<title>latte &amp; cream · "+html.EscapeString(projectName)+"</title>") ||
		!strings.Contains(output, "<section><article><p>latte &amp; cream</p></article></section>") {
		t.Fatalf("unexpected layout or title: %s", output)
	}
	if _, err := discoverFileRoutes(fstest.MapFS{"[...path]/child/page.html": {Data: []byte("invalid")}}); err == nil {
		t.Fatal("non-terminal catch-all pattern was accepted")
	}
}
