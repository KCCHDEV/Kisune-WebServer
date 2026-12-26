package core

import (
	"maps"
	"net/http"
	"net/url"
	"slices"
	"strings"
)

type devRoute struct {
	Path        string   `json:"path"`
	Source      string   `json:"source"`
	Module      string   `json:"module,omitempty"`
	Actions     []string `json:"actions,omitempty"`
	Layouts     []string `json:"layouts,omitempty"`
	Loading     string   `json:"loading,omitempty"`
	Params      []string `json:"params,omitempty"`
	StaticOnly  bool     `json:"staticOnly,omitempty"`
	Query       []string `json:"query,omitempty"`
	Destination string   `json:"destination,omitempty"`
	Rendering   string   `json:"rendering"`
}

func registerDevRoutes(mux *http.ServeMux, routes []routeTemplate, modules map[string]PageModule, rules RoutingRules) error {
	index := make([]devRoute, 0, len(routes))
	byPattern := make(map[string]devRoute, len(routes))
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
		prefix := strings.TrimSuffix(route.source, route.name)
		layouts := make([]string, 0, len(route.layouts))
		for _, layout := range route.layouts {
			layouts = append(layouts, prefix+layout.name)
		}
		info := devRoute{
			Query: query, Layouts: layouts, Params: route.params, StaticOnly: route.config.StaticOnly,
			Path: strings.TrimSuffix(route.pattern, "{$}"), Source: route.source,
			Module: route.config.Module, Actions: slices.Sorted(maps.Keys(modules[route.config.Module].Actions)),
			Rendering: rendering,
		}
		if route.loading.name != "" {
			info.Loading = prefix + route.loading.name
		}
		index = append(index, info)
		byPattern["GET "+route.pattern] = info
	}
	slices.SortStableFunc(index, func(a, b devRoute) int { return strings.Compare(a.Path, b.Path) })
	if err := registerFileRoute(mux, "GET /_kitsune/dev/routes.json", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, index)
	})); err != nil {
		return err
	}
	return registerFileRoute(mux, "GET /_kitsune/dev/route.json", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		raw := r.URL.Query().Get("path")
		target, err := url.ParseRequestURI(raw)
		if err != nil || len(raw) > 4096 || !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") ||
			target.IsAbs() || target.RawQuery != "" || target.ForceQuery || strings.Contains(raw, "#") {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "expected a URL pathname"})
			return
		}
		key := target.EscapedPath()
		if redirect, ok := rules.redirects[key]; ok {
			writeJSON(w, http.StatusOK, devRoute{Path: key, Rendering: "redirect", Destination: redirect.to.EscapedPath()})
			return
		}
		destination := ""
		if rewritten, ok := rules.rewrites[key]; ok {
			target = &rewritten
			destination = rewritten.EscapedPath()
		}
		_, pattern := mux.Handler(&http.Request{Method: http.MethodGet, URL: target, Host: r.Host})
		info, ok := byPattern[pattern]
		info.Destination = destination
		if !ok {
			info.Path = strings.TrimPrefix(pattern, "GET ")
		}
		writeJSON(w, http.StatusOK, info)
	}))
}
