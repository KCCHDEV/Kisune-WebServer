package core

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"unicode"
)

const maxPrerenderPages = 256

type staticPath struct {
	path    string
	escaped string
	params  map[string]string
}

func (route routeTemplate) staticPaths(ctx context.Context) ([]staticPath, error) {
	fail := func(message string) ([]staticPath, error) {
		return nil, fmt.Errorf("%s: %s", route.name, message)
	}
	config := route.config
	if !config.Prerender {
		if len(config.StaticParams) != 0 || route.component.GenerateStaticParams != nil {
			return fail("staticParams and GenerateStaticParams require prerender")
		}
		if config.StaticOnly {
			return fail("staticOnly requires prerender")
		}
		return nil, nil
	}
	if config.Module != "" || config.Cache != nil {
		return fail("prerendered routes cannot use a module or a cache policy")
	}
	if len(route.params) == 0 {
		if len(config.StaticParams) != 0 || route.component.GenerateStaticParams != nil || config.StaticOnly {
			return fail("staticParams, GenerateStaticParams and staticOnly require a parameterized path")
		}
		path := strings.TrimSuffix(route.pattern, "{$}")
		return []staticPath{{path: path, escaped: path}}, nil
	}
	paramsList := config.StaticParams
	if generate := route.component.GenerateStaticParams; generate != nil {
		if config.StaticParams != nil {
			return fail("choose staticParams or GenerateStaticParams")
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		generated, err := generate(ctx)
		if err != nil {
			return nil, fmt.Errorf("%s: generate static params: %w", route.name, err)
		}
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		paramsList = generated
	}
	if len(paramsList) == 0 || len(paramsList) > maxPrerenderPages {
		return fail("a parameterized route requires 1–256 staticParams entries")
	}
	seen := make(map[string]bool)
	paths := make([]staticPath, 0, len(paramsList))
	for _, params := range paramsList {
		path, err := route.resolveStaticPath(params)
		if err != nil {
			return fail(err.Error())
		}
		if seen[path] {
			return fail("duplicate prerendered path " + path)
		}
		seen[path] = true
		paths = append(paths, staticPath{
			path: path, escaped: (&url.URL{Path: path}).EscapedPath(), params: params,
		})
	}
	return paths, nil
}

func (route routeTemplate) resolveStaticPath(params map[string]string) (string, error) {
	if len(params) != len(route.params) {
		return "", errors.New("staticParams must provide exactly the route's parameters")
	}
	parts := strings.Split(route.pattern, "/")
	for i, part := range parts {
		if !strings.HasPrefix(part, "{") {
			continue
		}
		param, wildcard := strings.CutSuffix(part[1:len(part)-1], "...")
		value, ok := params[param]
		if !ok || (!wildcard && strings.Contains(value, "/")) {
			return "", fmt.Errorf("invalid static parameter %q", param)
		}
		for _, segment := range strings.Split(value, "/") {
			if segment == "" || segment == "." || segment == ".." ||
				strings.ContainsAny(segment, "\\%?#:<>*\"|") || strings.TrimSpace(segment) != segment ||
				strings.IndexFunc(segment, unicode.IsControl) >= 0 {
				return "", fmt.Errorf("invalid segment in static parameter %q", param)
			}
		}
		parts[i] = value
	}
	return strings.Join(parts, "/"), nil
}

func (route routeTemplate) prerender(ctx context.Context, paths []staticPath) (map[string]*httpContent, error) {
	if len(paths) == 0 {
		return nil, nil
	}
	content := make(map[string]*httpContent, len(paths))
	for _, path := range paths {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		data := PageView{PageRequest: PageRequest{Params: path.params}}
		body, err := route.render(ctx, data, PageModule{})
		if err != nil {
			return nil, fmt.Errorf("prerender %s: %w", path.escaped, err)
		}
		if len(body) > maxCachedPageBytes {
			return nil, fmt.Errorf("prerender %s exceeds %d bytes", path.escaped, maxCachedPageBytes)
		}
		content[path.escaped] = newHTTPContent("page.html", body)
	}
	return content, nil
}
