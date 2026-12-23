package main

import (
	"bytes"
	"errors"
	"fmt"
	"html"
	"html/template"
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"
)

type routeTemplate struct {
	pattern string
	params  []string
	page    *template.Template
	layouts []*template.Template
}

type routeData struct {
	Params  map[string]string
	Content template.HTML
}

var parameter = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z_0-9]*$`)
var routeFolder = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

func discoverFileRoutes(source fs.FS) ([]routeTemplate, error) {
	var routes []routeTemplate
	var visit func(dir, uri string, params []string, layouts []*template.Template) error
	visit = func(dir, uri string, params []string, layouts []*template.Template) error {
		layout, err := readRouteTemplate(source, path.Join(dir, "layout.html"))
		if err != nil {
			return err
		}
		if layout != nil {
			layouts = append(append([]*template.Template(nil), layouts...), layout)
		}
		tmpl, err := readRouteTemplate(source, path.Join(dir, "page.html"))
		if err != nil {
			return err
		}
		if tmpl != nil {
			pattern := uri
			if pattern == "" {
				pattern = "/{$}"
			}
			routes = append(routes, routeTemplate{pattern: pattern, params: params, page: tmpl, layouts: layouts})
		}
		entries, err := fs.ReadDir(source, dir)
		if err != nil {
			return err
		}
		for _, entry := range entries {
			name := entry.Name()
			if !entry.IsDir() || strings.HasPrefix(name, "_") || strings.HasPrefix(name, ".") {
				continue
			}
			segment, param, err := routeSegment(name)
			if err != nil {
				return fmt.Errorf("%s: %w", path.Join(dir, name), err)
			}
			if segment != "" && strings.HasSuffix(uri, "...}") {
				return fmt.Errorf("%s: a catch-all route must be the last URL segment", path.Join(dir, name))
			}
			childParams := params
			if param != "" {
				childParams = append(append([]string(nil), params...), param)
			}
			if err := visit(path.Join(dir, name), uri+segment, childParams, layouts); err != nil {
				return err
			}
		}
		return nil
	}
	err := visit(".", "", nil, nil)
	return routes, err
}

func routeSegment(name string) (segment, param string, err error) {
	if strings.HasPrefix(name, "(") && strings.HasSuffix(name, ")") && routeFolder.MatchString(name[1:len(name)-1]) {
		return "", "", nil
	}
	if strings.HasPrefix(name, "[") && strings.HasSuffix(name, "]") {
		param, catchAll := strings.CutPrefix(name[1:len(name)-1], "...")
		if parameter.MatchString(param) {
			suffix := ""
			if catchAll {
				suffix = "..."
			}
			return "/{" + param + suffix + "}", param, nil
		}
	}
	if routeFolder.MatchString(name) {
		return "/" + name, "", nil
	}
	return "", "", errors.New("use a URL segment, (group), [param], or [...param]")
}

func readRouteTemplate(source fs.FS, name string) (*template.Template, error) {
	content, err := fs.ReadFile(source, name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return template.New(name).Funcs(template.FuncMap{"asset": assetURL}).Parse(string(content))
}

func (route routeTemplate) render(r *http.Request) ([]byte, error) {
	data := routeData{Params: make(map[string]string, len(route.params))}
	for _, name := range route.params {
		data.Params[name] = r.PathValue(name)
	}
	var body bytes.Buffer
	if err := route.page.Execute(&body, data); err != nil {
		return nil, err
	}
	content := template.HTML(body.String()) // Output of an executed HTML template.
	for i := len(route.layouts) - 1; i >= 0; i-- {
		body.Reset()
		data.Content = content
		if err := route.layouts[i].Execute(&body, data); err != nil {
			return nil, err
		}
		content = template.HTML(body.String())
	}
	p := page{View: "file-page", Data: content}
	for _, field := range []struct {
		name   string
		target *string
	}{{"title", &p.Title}, {"description", &p.Description}} {
		if route.page.Lookup(field.name) == nil {
			continue
		}
		body.Reset()
		if err := route.page.ExecuteTemplate(&body, field.name, data); err != nil {
			return nil, err
		}
		*field.target = strings.TrimSpace(html.UnescapeString(body.String()))
	}
	return pageBytes(p)
}

func (app *application) fileRoutes(mux *http.ServeMux) error {
	source, err := fs.Sub(assets, "templates/routes")
	if err != nil {
		return err
	}
	routes, err := discoverFileRoutes(source)
	if err != nil {
		return err
	}
	for _, route := range routes {
		handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if len(route.params) == 0 {
				app.cachedHTML(w, r, time.Minute, func() ([]byte, error) { return route.render(r) })
				return
			}
			body, err := route.render(r)
			writeHTML(w, http.StatusOK, body, err)
		})
		if err := registerFileRoute(mux, "GET "+route.pattern, handler); err != nil {
			return fmt.Errorf("%s: %w", route.page.Name(), err)
		}
	}
	return nil
}

func registerFileRoute(mux *http.ServeMux, pattern string, handler http.Handler) (err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("%v", recovered)
		}
	}()
	mux.Handle(pattern, handler)
	return nil
}
