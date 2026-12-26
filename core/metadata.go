package core

import (
	"fmt"
	"net/url"
	"strings"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
)

// Metadata supplies optional document head tags for a compiled page.
type Metadata = routeview.Metadata

// OpenGraph supplies metadata for link previews.
type OpenGraph = routeview.OpenGraph

func parseSiteURL(raw string) (*url.URL, error) {
	if raw == "" {
		return nil, nil
	}
	u, err := url.Parse(raw)
	if err != nil || !absoluteWebURL(u) || (u.Path != "" && u.Path != "/") ||
		u.RawQuery != "" || u.ForceQuery || strings.Contains(raw, "#") {
		return nil, fmt.Errorf("SiteURL must be an HTTP(S) origin")
	}
	return u, nil
}

func absoluteWebURL(u *url.URL) bool {
	return u != nil && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" && u.User == nil
}

func metadataURL(raw string, base *url.URL) (string, error) {
	if raw == "" {
		return "", nil
	}
	u, err := url.Parse(raw)
	if err != nil || strings.Contains(raw, "#") || strings.Contains(raw, "\\") {
		return "", fmt.Errorf("expected an HTTP(S) URL or root-relative path without a fragment")
	}
	if absoluteWebURL(u) {
		return u.String(), nil
	}
	if !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") || u.Host != "" || u.IsAbs() {
		return "", fmt.Errorf("expected an HTTP(S) URL or root-relative path")
	}
	if base != nil {
		return base.ResolveReference(u).String(), nil
	}
	return u.String(), nil
}

func (site *site) resolveMetadata(m Metadata) (Metadata, error) {
	var err error
	if m.Canonical, err = metadataURL(m.Canonical, site.siteURL); err != nil {
		return Metadata{}, fmt.Errorf("canonical: %w", err)
	}
	if m.OpenGraph != nil {
		graph := *m.OpenGraph
		if graph.URL, err = metadataURL(graph.URL, site.siteURL); err != nil {
			return Metadata{}, fmt.Errorf("Open Graph URL: %w", err)
		}
		if graph.Image, err = metadataURL(graph.Image, site.siteURL); err != nil {
			return Metadata{}, fmt.Errorf("Open Graph image: %w", err)
		}
		m.OpenGraph = &graph
	}
	return m, nil
}

func mergeMetadata(base, overrides Metadata) Metadata {
	if overrides.Canonical != "" {
		base.Canonical = overrides.Canonical
	}
	if overrides.Robots != "" {
		base.Robots = overrides.Robots
	}
	if overrides.OpenGraph != nil {
		base.OpenGraph = overrides.OpenGraph
	}
	return base
}

func openGraphFor(p page) OpenGraph {
	graph := *p.Metadata.OpenGraph
	if graph.Title == "" {
		graph.Title = documentTitle(p)
	}
	if graph.Description == "" {
		graph.Description = p.Description
	}
	if graph.URL == "" {
		graph.URL = p.Metadata.Canonical
	}
	if graph.Type == "" {
		graph.Type = "website"
	}
	return graph
}
