package core

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"html/template"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routetree"
	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
	"github.com/a-h/templ"
)

type routeTemplate struct {
	site        *site
	name        string
	source      string
	component   TemplPage
	pattern     string
	params      []string
	page        *template.Template
	layouts     []routeLayout
	config      routeConfig
	boundaries  routeBoundaries
	document    *template.Template
	loading     routeBoundary
	imageLookup routeview.ImageLookup
}

type routeBoundary struct {
	name      string
	page      *template.Template
	component TemplPage
	layouts   []routeLayout
}

type routeLayout struct {
	name      string
	legacy    *template.Template
	component TemplLayout
}

type routeBoundaries struct {
	notFound, failure []routeBoundary
}

type PageRequest = routeview.PageRequest
type PageView = routeview.View

type PageModule struct {
	Load    func(context.Context, PageRequest) (any, error)
	Actions map[string]http.HandlerFunc
}

type routeConfig struct {
	Module       string              `json:"module"`
	Cache        *routeCacheConfig   `json:"cache"`
	Prerender    bool                `json:"prerender"`
	StaticOnly   bool                `json:"staticOnly"`
	StaticParams []map[string]string `json:"staticParams"`
	Stream       bool                `json:"stream"`
	Middleware   []string            `json:"middleware"`
}

type routeCacheConfig struct {
	Revalidate int      `json:"revalidate"`
	Stale      int      `json:"stale"`
	Tags       []string `json:"tags"`
	Query      []string `json:"query"`
}

var ErrPageNotFound = errors.New("page not found")
var cacheTag = regexp.MustCompile(`^[a-zA-Z0-9_:-]{1,64}$`)

type pageTree struct {
	fs.FS
	root string
}

func (site *site) pageSources() ([]fs.FS, error) {
	var trees []fs.FS
	for _, dir := range []string{"src/pages", "templates/routes"} {
		if _, err := fs.Stat(site.project.Files, dir); errors.Is(err, fs.ErrNotExist) {
			continue
		} else if err != nil {
			return nil, err
		}
		tree, err := fs.Sub(site.project.Files, dir)
		if err != nil {
			return nil, err
		}
		trees = append(trees, pageTree{FS: tree, root: dir})
	}
	return trees, nil
}

func (site *site) discoverRouteTrees(trees []fs.FS, funcs template.FuncMap) ([]routeTemplate, error) {
	var all []routeTemplate
	for _, tree := range trees {
		routes, err := site.discoverRoutes(tree, funcs)
		if err != nil {
			return nil, err
		}
		all = append(all, routes...)
	}
	entries := make([]routetree.Entry, 0, len(all))
	for _, route := range all {
		entries = append(entries, routetree.Entry{Pattern: route.pattern, Source: route.source})
	}
	if err := routetree.Validate(entries); err != nil {
		return nil, err
	}
	return all, nil
}

func (site *site) discoverRoutes(source fs.FS, funcs template.FuncMap) ([]routeTemplate, error) {
	root := "src/pages"
	if tree, ok := source.(pageTree); ok {
		root = tree.root
	}
	var routes []routeTemplate
	var visit func(dir, uri string, params []string, layouts []routeLayout, boundaries routeBoundaries, loading routeBoundary) error
	visit = func(dir, uri string, params []string, layouts []routeLayout, boundaries routeBoundaries, loading routeBoundary) error {
		layout, err := site.readLayout(source, dir, funcs)
		if err != nil {
			return err
		}
		if layout.legacy != nil || layout.component != nil {
			layouts = append(slices.Clone(layouts), layout)
		}
		pending, err := site.readBoundary(source, dir, "loading", layouts, funcs)
		if err != nil {
			return err
		}
		if pending.name != "" {
			loading = pending
		}
		for _, file := range []struct {
			name string
			list *[]routeBoundary
		}{{"not-found", &boundaries.notFound}, {"error", &boundaries.failure}} {
			boundary, err := site.readBoundary(source, dir, file.name, layouts, funcs)
			if err != nil {
				return err
			}
			if boundary.name != "" {
				*file.list = append(slices.Clone(*file.list), boundary)
			}
		}
		addPage := func(name, configName, pattern string, parameters []string) error {
			filename := path.Join(dir, name)
			var tmpl *template.Template
			var component TemplPage
			if strings.HasSuffix(name, ".templ") {
				component = site.project.Pages[filename]
				if component.Render == nil {
					return fmt.Errorf("src/pages/%s: register its component in Project.Pages", filename)
				}
				var err error
				component.Metadata, err = site.resolveMetadata(component.Metadata)
				if err != nil {
					return fmt.Errorf("%s: %w", path.Join(root, filename), err)
				}
			} else {
				var err error
				tmpl, err = readRouteTemplate(source, filename, funcs)
				if err != nil || tmpl == nil {
					return err
				}
			}
			config, err := readRouteConfig(source, path.Join(dir, configName))
			if err != nil {
				return err
			}
			routes = append(routes, routeTemplate{
				site: site, imageLookup: site.responsiveImage, name: filename, source: path.Join(root, filename), component: component, pattern: routetree.Index(pattern), params: parameters, page: tmpl, layouts: layouts, config: config, boundaries: boundaries, loading: loading,
			})
			return nil
		}
		if err := addPage("page.html", "route.json", uri, params); err != nil {
			return err
		}
		entries, err := fs.ReadDir(source, dir)
		if err != nil {
			return err
		}
		for _, entry := range entries {
			name := entry.Name()
			if routetree.Hidden(name) {
				continue
			}
			if !entry.IsDir() {
				kind, segment := routetree.File(name)
				if kind != routetree.Page || name == "page.html" {
					continue
				}
				if segment == "" {
					if err := addPage(name, "route.json", uri, params); err != nil {
						return err
					}
					continue
				}
				pattern, param, err := routetree.Append(uri, segment, true)
				if err != nil {
					return fmt.Errorf("%s: %w", path.Join(root, dir, name), err)
				}
				childParams := params
				if param != "" {
					childParams = append(slices.Clone(params), param)
				}
				if err := addPage(name, strings.TrimSuffix(name, path.Ext(name))+".route.json", pattern, childParams); err != nil {
					return err
				}
				continue
			}
			pattern, param, err := routetree.Append(uri, name, false)
			if err != nil {
				return fmt.Errorf("%s: %w", path.Join(root, dir, name), err)
			}
			childParams := params
			if param != "" {
				childParams = append(slices.Clone(params), param)
			}
			if err := visit(path.Join(dir, name), pattern, childParams, layouts, boundaries, loading); err != nil {
				return err
			}
		}
		return nil
	}
	err := visit(".", "", nil, nil, routeBoundaries{}, routeBoundary{})
	return routes, err
}

func readRouteTemplate(source fs.FS, name string, funcs template.FuncMap) (*template.Template, error) {
	content, err := fs.ReadFile(source, name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return template.New(name).Funcs(funcs).Parse(string(content))
}

func (site *site) readLayout(source fs.FS, dir string, funcs template.FuncMap) (routeLayout, error) {
	filename := path.Join(dir, "layout.templ")
	if found, err := routeFileExists(source, filename); err != nil {
		return routeLayout{}, err
	} else if found {
		layout := site.project.Layouts[filename]
		if layout == nil {
			return routeLayout{}, fmt.Errorf("src/pages/%s: register its component in Project.Layouts", filename)
		}
		return routeLayout{name: filename, component: layout}, nil
	}
	layout, err := readRouteTemplate(source, path.Join(dir, "layout.html"), funcs)
	return routeLayout{name: path.Join(dir, "layout.html"), legacy: layout}, err
}

func (site *site) readBoundary(source fs.FS, dir, name string, layouts []routeLayout, funcs template.FuncMap) (routeBoundary, error) {
	filename := path.Join(dir, name+".templ")
	if found, err := routeFileExists(source, filename); err != nil {
		return routeBoundary{}, err
	} else if found {
		component := site.project.Pages[filename]
		if component.Render == nil {
			return routeBoundary{}, fmt.Errorf("src/pages/%s: register its component in Project.Pages", filename)
		}
		component.Metadata, err = site.resolveMetadata(component.Metadata)
		if err != nil {
			return routeBoundary{}, fmt.Errorf("src/pages/%s: %w", filename, err)
		}
		return routeBoundary{name: filename, component: component, layouts: layouts}, nil
	}
	filename = path.Join(dir, name+".html")
	view, err := readRouteTemplate(source, filename, funcs)
	if err != nil || view == nil {
		return routeBoundary{}, err
	}
	return routeBoundary{name: filename, page: view, layouts: layouts}, nil
}

func routeFileExists(source fs.FS, filename string) (bool, error) {
	info, err := fs.Stat(source, filename)
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	return err == nil && !info.IsDir(), err
}

func readRouteConfig(source fs.FS, name string) (routeConfig, error) {
	var config routeConfig
	data, err := fs.ReadFile(source, name)
	if errors.Is(err, fs.ErrNotExist) {
		return config, nil
	}
	if err != nil {
		return config, err
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&config); err != nil {
		return config, fmt.Errorf("%s: %w", name, err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return config, fmt.Errorf("%s: expected a single JSON value", name)
	}
	if config.Stream && (config.Module == "" || config.Cache != nil || config.Prerender) {
		return config, fmt.Errorf("%s: stream requires a module and cannot use cache or prerender", name)
	}
	if len(config.Middleware) > 0 && (config.Prerender || (config.Cache != nil && config.Cache.Revalidate > 0)) {
		return config, fmt.Errorf("%s: middleware routes must render per request", name)
	}
	c := config.Cache
	if c == nil {
		return config, nil
	}
	const maxSeconds = 86400
	if c.Revalidate < 0 || c.Revalidate > maxSeconds || c.Stale < 0 || c.Stale > maxSeconds {
		return config, fmt.Errorf("%s: cache revalidate and stale must be between 0 and %d seconds", name, maxSeconds)
	}
	if len(c.Tags) > 16 || (c.Revalidate == 0 && (c.Stale > 0 || len(c.Tags) > 0)) {
		return config, fmt.Errorf("%s: stale responses and up to 16 tags require a positive revalidate interval", name)
	}
	if len(c.Query) > 8 || (c.Revalidate == 0 && len(c.Query) > 0) {
		return config, fmt.Errorf("%s: up to 8 cache query keys require a positive revalidate interval", name)
	}
	for i, key := range c.Query {
		if len(key) > 64 || !routetree.Name.MatchString(key) || slices.Contains(c.Query[:i], key) {
			return config, fmt.Errorf("%s: invalid or duplicate cache query key %q", name, key)
		}
	}
	for _, tag := range c.Tags {
		if !cacheTag.MatchString(tag) {
			return config, fmt.Errorf("%s: invalid cache tag %q", name, tag)
		}
	}
	return config, nil
}

func (route routeTemplate) cachedQuery(r *http.Request) (url.Values, error) {
	if route.config.Cache == nil || len(route.config.Cache.Query) == 0 || r.URL.RawQuery == "" {
		return nil, nil
	}
	values, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return nil, err
	}
	selected := make(url.Values, len(route.config.Cache.Query))
	for _, name := range route.config.Cache.Query {
		if values.Has(name) {
			selected[name] = values[name]
		}
	}
	return selected, nil
}

func (route routeTemplate) policy() cachePolicy {
	if len(route.config.Middleware) > 0 {
		return cachePolicy{}
	}
	if c := route.config.Cache; c != nil {
		return cachePolicy{fresh: time.Duration(c.Revalidate) * time.Second, stale: time.Duration(c.Stale) * time.Second, tags: c.Tags, revalidate: true}
	}
	if route.config.Module == "" && len(route.params) == 0 {
		return cachePolicy{fresh: time.Minute}
	}
	return cachePolicy{}
}

func (route routeTemplate) data(r *http.Request, module PageModule, cacheable bool) PageView {
	data := PageView{Project: route.site.project.Name}
	if len(route.params) > 0 {
		data.Params = make(map[string]string, len(route.params))
	}
	for _, name := range route.params {
		data.Params[name] = r.PathValue(name)
	}
	if !cacheable {
		data.Query = r.URL.Query()
	}
	if len(module.Actions) > 0 {
		data.Actions = make(map[string]string, len(module.Actions))
		for name := range module.Actions {
			data.Actions[name] = actionPath(r.URL.EscapedPath(), name)
		}
	}
	return data
}

func actionPath(base, name string) string {
	return strings.TrimSuffix(base, "/") + "/_/" + name
}

func (route routeTemplate) render(ctx context.Context, data PageView, module PageModule) ([]byte, error) {
	p, err := route.renderPage(ctx, data, module)
	if err != nil {
		return nil, err
	}
	return route.site.renderPageBytes(ctx, route.viewTemplates(), p)
}

func (route routeTemplate) viewContext(ctx context.Context) context.Context {
	return routeview.WithImageLookup(ctx, route.imageLookup)
}

func (route routeTemplate) viewTemplates() *template.Template {
	if route.document != nil {
		return route.document
	}
	return route.site.views
}

func (route routeTemplate) renderPage(ctx context.Context, data PageView, module PageModule) (result page, err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("%s: render panic: %v", route.name, recovered)
		}
	}()
	if module.Load != nil {
		ctx = withReadScope(ctx)
		value, err := module.Load(ctx, data.PageRequest)
		if err != nil {
			return page{}, err
		}
		data.Data = value
	}
	data.Project = route.site.project.Name
	data.Status = http.StatusOK
	view := routeBoundary{name: route.name, page: route.page, component: route.component, layouts: route.layouts}
	return view.render(route.viewContext(ctx), route.site, data, "")
}

func (view routeBoundary) render(ctx context.Context, site *site, data PageView, title string) (result page, err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("%s: render panic: %v", view.name, recovered)
		}
	}()
	if view.component.Render != nil {
		if view.component.TitleFor != nil {
			title = view.component.TitleFor(data)
		} else if view.component.Title != "" {
			title = view.component.Title
		}
		metadata := view.component.Metadata
		if generate := view.component.MetadataFor; generate != nil {
			overrides, err := site.resolveMetadata(generate(data))
			if err != nil {
				return page{}, fmt.Errorf("%s: %w", view.name, err)
			}
			metadata = mergeMetadata(metadata, overrides)
		}
		var body bytes.Buffer
		if err := view.component.Render(data).Render(ctx, &body); err != nil {
			return page{}, err
		}
		p, err := wrapRoutePage(ctx, &body, view.layouts, &data, title)
		p.Description = view.component.Description
		p.Metadata = metadata
		p.Wide = view.component.Wide
		return p, err
	}
	tmpl := view.page
	var body bytes.Buffer
	if err := tmpl.Execute(&body, data); err != nil {
		return page{}, err
	}
	p, err := wrapRoutePage(ctx, &body, view.layouts, &data, title)
	if err != nil {
		return page{}, err
	}
	for _, field := range []struct {
		name   string
		target *string
	}{{"title", &p.Title}, {"description", &p.Description}} {
		if tmpl.Lookup(field.name) == nil {
			continue
		}
		body.Reset()
		if err := tmpl.ExecuteTemplate(&body, field.name, data); err != nil {
			return page{}, err
		}
		*field.target = strings.TrimSpace(html.UnescapeString(body.String()))
	}
	return p, nil
}

func wrapRoutePage(ctx context.Context, body *bytes.Buffer, layouts []routeLayout, data *PageView, title string) (page, error) {
	content := template.HTML(body.String()) // Output of an executed HTML template.
	for i := len(layouts) - 1; i >= 0; i-- {
		body.Reset()
		data.Content = content
		layout := layouts[i]
		var err error
		if layout.component != nil {
			err = layout.component(*data, templ.Raw(content)).Render(ctx, body)
		} else {
			err = layout.legacy.Execute(body, *data)
		}
		if err != nil {
			return page{}, err
		}
		content = template.HTML(body.String())
	}
	p := page{View: "file-page", Data: content, Title: title, Export: data.Export}
	return p, nil
}

func (route routeTemplate) writeError(w http.ResponseWriter, r *http.Request, data PageView, cause error) {
	if r.Context().Err() != nil {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	p, status, ok := route.errorPage(r, data, cause)
	if ok {
		body, err := route.site.renderPageBytes(r.Context(), route.viewTemplates(), p)
		writeHTML(w, status, body, err)
		return
	}
	route.site.writePageError(w, r, cause)
}

func (route routeTemplate) errorPage(r *http.Request, data PageView, cause error) (page, int, bool) {
	status, boundaries := http.StatusInternalServerError, route.boundaries.failure
	if errors.Is(cause, ErrPageNotFound) {
		status, boundaries = http.StatusNotFound, route.boundaries.notFound
	}
	data.Status = status
	for i := len(boundaries) - 1; i >= 0; i-- {
		boundary := boundaries[i]
		p, err := boundary.render(route.viewContext(r.Context()), route.site, data, http.StatusText(status))
		if err != nil {
			log.Printf("%s %s: error rendering %s: %v", r.Method, r.URL.Path, boundary.name, err)
			continue
		}
		if status >= 500 {
			log.Printf("%s %s: %v", r.Method, r.URL.Path, cause)
		}
		return p, status, true
	}
	return page{}, status, false
}

func (app *application) fileRoutes(mux *http.ServeMux, rules RoutingRules) error {
	trees, err := app.pageSources()
	if err != nil {
		return err
	}
	routes, err := app.discoverRouteTrees(trees, app.templateFunctions)
	if err != nil {
		return err
	}
	modules := app.pageModules()
	if err := app.registerFileRoutes(mux, routes, modules, app.routeMiddleware()); err != nil {
		return err
	}
	if app.liveReloadRevision == "" {
		return nil
	}
	return registerDevRoutes(mux, routes, modules, rules)
}

func (app *application) registerFileRoutes(mux *http.ServeMux, routes []routeTemplate, modules map[string]PageModule, middleware map[string]Middleware) error {
	count := 0
	for _, route := range routes {
		chain, err := resolveRouteMiddleware(route.config.Middleware, middleware)
		if err != nil {
			return fmt.Errorf("%s: %w", route.name, err)
		}
		module, ok := modules[route.config.Module]
		if !ok && route.config.Module != "" {
			return fmt.Errorf("%s: unknown page module %q", route.name, route.config.Module)
		}
		if route.config.Stream && (module.Load == nil || route.loading.name == "") {
			return fmt.Errorf("%s: stream requires a loader and an inherited loading.templ or loading.html", route.name)
		}
		paths, err := route.staticPaths(app.ctx)
		if err != nil {
			return err
		}
		count += len(paths)
		if count > maxPrerenderPages {
			return fmt.Errorf("prerender: maximum is %d pages", maxPrerenderPages)
		}
		prerendered, err := route.prerender(app.ctx, paths)
		if err != nil {
			return err
		}
		policy := route.policy()
		cacheable := policy.fresh > 0
		handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			r = r.WithContext(withRequest(r.Context(), r))
			if len(prerendered) != 0 {
				key := r.URL.EscapedPath()
				if r.URL.RawPath != "" {
					if len(route.params) == 0 {
						key = (&url.URL{Path: r.URL.Path}).EscapedPath()
					} else if path, err := route.resolveStaticPath(route.data(r, module, true).Params); err == nil {
						key = (&url.URL{Path: path}).EscapedPath()
					}
				}
				if content := prerendered[key]; content != nil {
					w.Header().Set("Cache-Control", "public, max-age=60")
					w.Header().Set("X-Cache", "PRERENDERED")
					content.serve(w, r)
					return
				}
				if route.config.StaticOnly {
					route.writeError(w, r, route.data(r, module, false), ErrPageNotFound)
					return
				}
			}
			data := route.data(r, module, cacheable)
			if route.config.Stream && r.Method == http.MethodGet && r.Header.Get("HX-Request") != "true" && supportsFlush(w) {
				route.serveStream(app.ctx, w, r, data, module)
				return
			}
			if cacheable {
				query, err := route.cachedQuery(r)
				if err != nil {
					w.Header().Set("Cache-Control", "no-store")
					route.site.writeError(w, r, http.StatusBadRequest, "Invalid query string")
					return
				}
				data.Query = query
				key := r.URL.EscapedPath()
				if len(query) > 0 {
					key += "?" + query.Encode()
				}
				if err := app.serveCachedHTML(w, r, key, policy, func(ctx context.Context) ([]byte, error) {
					return route.render(ctx, data, module)
				}); err != nil {
					route.writeError(w, r, data, err)
				}
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			body, err := route.render(r.Context(), data, module)
			if err != nil {
				route.writeError(w, r, data, err)
				return
			}
			writeHTML(w, http.StatusOK, body, nil)
		})
		if err := registerFileHandler(mux, "GET "+route.pattern, handler, chain); err != nil {
			return fmt.Errorf("%s: %w", route.name, err)
		}
		for name, action := range module.Actions {
			if !routetree.Name.MatchString(name) || strings.HasSuffix(route.pattern, "...}") {
				return fmt.Errorf("%s: cannot register action %q for %s", route.name, name, route.pattern)
			}
			if err := registerFileHandler(mux, "POST "+actionPath(strings.TrimSuffix(route.pattern, "{$}"), name), action, chain); err != nil {
				return fmt.Errorf("%s: %w", route.name, err)
			}
		}
	}
	return nil
}

func registerFileHandler(mux *http.ServeMux, pattern string, handler http.Handler, chain []Middleware) error {
	for i := len(chain) - 1; i >= 0; i-- {
		handler = chain[i](handler)
		if handler == nil {
			return fmt.Errorf("middleware returned no handler for %s", pattern)
		}
	}
	if len(chain) > 0 {
		next := handler
		handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			next.ServeHTTP(w, r)
		})
	}
	return registerFileRoute(mux, pattern, handler)
}

type Middleware func(http.Handler) http.Handler

func (app *application) routeMiddleware() map[string]Middleware {
	middleware := make(map[string]Middleware, len(app.project.Middleware)+1)
	for name, wrap := range app.project.Middleware {
		middleware[name] = wrap
	}
	if _, exists := middleware["login"]; !exists {
		middleware["login"] = app.sessions.RequireLogin
	}
	return middleware
}

func resolveRouteMiddleware(names []string, registered map[string]Middleware) ([]Middleware, error) {
	var chain []Middleware
	for _, name := range names {
		wrap := registered[name]
		if wrap == nil {
			return nil, fmt.Errorf("unknown route middleware %q", name)
		}
		chain = append(chain, wrap)
	}
	return chain, nil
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
