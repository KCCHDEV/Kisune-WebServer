package core

import (
	"maps"
	"net/http"
	"slices"
	"strings"
)

type devRoute struct {
	Path      string   `json:"path"`
	Source    string   `json:"source"`
	Module    string   `json:"module,omitempty"`
	Actions   []string `json:"actions,omitempty"`
	Query     []string `json:"query,omitempty"`
	Rendering string   `json:"rendering"`
}

func registerDevRoutes(mux *http.ServeMux, routes []routeTemplate, modules map[string]PageModule) error {
	index := make([]devRoute, 0, len(routes))
	for _, route := range routes {
		rendering := "request"
		switch {
		case route.config.Stream:
			rendering = "stream"
		case route.config.Prerender:
			rendering = "prerender"
		case route.policy().revalidate && route.policy().fresh > 0:
			rendering = "revalidate"
		case route.policy().fresh > 0:
			rendering = "cached"
		}
		var query []string
		if route.config.Cache != nil {
			query = route.config.Cache.Query
		}
		index = append(index, devRoute{
			Query: query,
			Path:  strings.TrimSuffix(route.pattern, "{$}"), Source: route.name,
			Module: route.config.Module, Actions: slices.Sorted(maps.Keys(modules[route.config.Module].Actions)),
			Rendering: rendering,
		})
	}
	slices.SortStableFunc(index, func(a, b devRoute) int { return strings.Compare(a.Path, b.Path) })
	return registerFileRoute(mux, "GET /_kitsune/dev/routes.json", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, index)
	}))
}
