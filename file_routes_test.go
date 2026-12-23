package main

import (
	"html"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"
)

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
	body, err := routes[0].render(r.Context(), routes[0].data(r, pageModule{}, false), pageModule{})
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
