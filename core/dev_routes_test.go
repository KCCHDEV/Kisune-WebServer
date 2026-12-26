package core

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestDevRouteInspectorMatchesCurrentRoute(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /items/{id}", func(http.ResponseWriter, *http.Request) {
		t.Error("route inspector executed a page handler")
	})
	mux.HandleFunc("GET /items/catalog", func(http.ResponseWriter, *http.Request) {
		t.Error("route inspector executed a page handler")
	})
	rules, err := CompileRoutingRules([]byte(`{"rewrites":[{"source":"/shop","destination":"/items/catalog"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	routes := []routeTemplate{
		{pattern: "/items/{id}", name: "items/param_id.templ", source: "src/pages/items/param_id.templ", params: []string{"id"}},
		{pattern: "/items/catalog", name: "items/catalog.templ", source: "src/pages/items/catalog.templ",
			layouts: []routeLayout{{name: "items/layout.templ"}}},
	}
	if err := registerDevRoutes(mux, routes, nil, rules); err != nil {
		t.Fatal(err)
	}
	response := request(t, mux, "GET", "/_kitsune/dev/route.json?path=%2Fshop", "", nil, 200)
	var info devRoute
	if err := json.Unmarshal(response.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info.Source != "src/pages/items/catalog.templ" || info.Destination != "/items/catalog" ||
		len(info.Layouts) != 1 || info.Layouts[0] != "src/pages/items/layout.templ" {
		t.Fatalf("unexpected inspected route: %+v", info)
	}
	request(t, mux, "GET", "/_kitsune/dev/route.json?path=https%3A%2F%2Fexample.com", "", nil, 400)
}
