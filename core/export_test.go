package core

import (
	"bytes"
	"context"
	"errors"
	"image"
	"io"
	"io/fs"
	"net/http/httptest"
	"path"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/KCCHDEV/Kisune-WebServer/core/ui"
	"github.com/a-h/templ"
)

func TestExportedGuidesOmitLiveDemos(t *testing.T) {
	s := testSite()
	sources, err := s.pageSources()
	if err != nil {
		t.Fatal(err)
	}
	public, err := fs.Sub(s.project.Files, "public")
	if err != nil {
		t.Fatal(err)
	}
	files, _, err := s.buildStaticSite(t.Context(), sources, public, s.catalog)
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{"docs/index.html", "docs/guides/index.html", "docs/routing/index.html", "docs/loaders/index.html", "docs/layouts/index.html"} {
		page := string(files[file])
		if !strings.Contains(page, `href="/docs/guides"`) || !strings.Contains(page, s.assetURL("home.css")) {
			t.Errorf("%s is missing its shared guide layout", file)
		}
		for _, live := range []string{`href="/#`, `href="/docs/todos"`, `href="/openapi"`, `src="/public/home.js`} {
			if strings.Contains(page, live) {
				t.Errorf("%s depends on live site %q", file, live)
			}
		}
	}
}

func TestPrerenderedFileRoutes(t *testing.T) {
	app, handler := testApplication(t)
	headers := map[string]string{"Accept-Encoding": "gzip"}
	response := request(t, handler, "GET", "/docs/guides", "", headers, 200)
	if response.Header().Get("X-Cache") != "PRERENDERED" || response.Header().Get("ETag") == "" {
		t.Fatalf("first request did not use prerendered HTML: %v", response.Header())
	}
	headers["If-None-Match"] = response.Header().Get("ETag")
	request(t, handler, "GET", "/docs/guides", "", headers, 304)
	generated := request(t, handler, "GET", "/examples/routing/42", "", nil, 200)
	if generated.Header().Get("X-Cache") != "PRERENDERED" || !strings.Contains(generated.Body.String(), "<p>42</p>") {
		t.Fatalf("enumerated parameter was not prerendered: %q", generated.Body)
	}
	dynamic := request(t, handler, "GET", "/examples/routing/43", "", nil, 200)
	if dynamic.Header().Get("X-Cache") != "" || !strings.Contains(dynamic.Body.String(), "<p>43</p>") {
		t.Fatalf("unlisted parameter did not render dynamically: %q", dynamic.Body)
	}
	if app.cache.misses.Load() != 0 {
		t.Fatal("prerendered routes used the request-time response cache")
	}
}

func TestStaticExportIncludesResponsiveImages(t *testing.T) {
	input := fstest.MapFS{
		"example/[...slug]/page.html": {Data: []byte(`<h1>{{.Params.slug}}</h1>{{with image "img/photo.jpg" 320 640}}
<img src="{{.Src}}" srcset="{{.Srcset}}" width="{{.Width}}" height="{{.Height}}" alt="Example">
{{end}}`)},
		"example/[...slug]/route.json": {Data: []byte(`{"prerender":true,"staticParams":[{"slug":"features/images"}]}`)},
		"dynamic/page.html":            {Data: []byte("<h1>Dynamic</h1>")},
	}
	asset := makeImageAsset(t, 800, 400, "jpeg")
	catalog := func() staticCatalog {
		return staticCatalog{"img/photo.jpg": func() staticAsset { return asset }}
	}
	public := fstest.MapFS{
		"img/photo.jpg": {Data: asset.content.identity.body},
		"style.css":     {Data: []byte("body {}")},
	}
	files, count, err := testSite().buildStaticSite(t.Context(), []fs.FS{input}, public, catalog)
	if err != nil {
		t.Fatal(err)
	}
	if count != 1 || files["dynamic/index.html"] != nil || len(files["404.html"]) == 0 {
		t.Fatal("export included dynamic routes or skipped the static error document")
	}
	page := string(files["example/features/images/index.html"])
	if !strings.Contains(page, "<h1>features/images</h1>") ||
		!strings.Contains(string(files["index.html"]), `href="/example/features/images"`) ||
		strings.Contains(page, "/openapi") || strings.Contains(page, "/_kitsune/live-reload") {
		t.Fatalf("unexpected exported page: %s", page)
	}
	for _, width := range []struct {
		path   string
		pixels int
	}{{"320", 320}, {"640", 640}} {
		name := path.Join("_kitsune/image", imageVersion+"-"+asset.version, width.path, "img/photo.jpg.jpeg")
		config, format, err := image.DecodeConfig(bytes.NewReader(files[name]))
		if err != nil || format != "jpeg" || config.Width != width.pixels || !strings.Contains(page, "/"+name) {
			t.Fatalf("variant %s: config=%+v format=%q err=%v", name, config, format, err)
		}
	}
	if strings.Contains(page, "?w=") || !bytes.Equal(files["public/img/photo.jpg"], public["img/photo.jpg"].Data) {
		t.Fatal("exported image required a running optimizer or the source image was missing")
	}
}

func TestRejectInvalidPrerenderConfiguration(t *testing.T) {
	for _, config := range []string{
		`{"staticParams":[{"id":"42"}]}`,
		`{"staticOnly":true}`,
		`{"prerender":true,"module":"test","staticParams":[{"id":"42"}]}`,
		`{"prerender":true,"cache":{"revalidate":5},"staticParams":[{"id":"42"}]}`,
		`{"prerender":true,"staticParams":[{"id":"../other"}]}`,
		`{"prerender":true,"staticParams":[{"id":"42"},{"id":"42"}]}`,
	} {
		routes, err := discoverFileRoutes(fstest.MapFS{
			"[id]/page.html":  {Data: []byte("<p>{{.Params.id}}</p>")},
			"[id]/route.json": {Data: []byte(config)},
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := routes[0].staticPaths(t.Context()); err == nil {
			t.Errorf("accepted invalid static configuration %s", config)
		}
	}
}

func BenchmarkPrerender(b *testing.B) {
	source := fstest.MapFS{
		"docs/layout.html":     {Data: []byte("<article>{{.Content}}</article>")},
		"docs/[id]/page.html":  {Data: []byte(`{{define "title"}}Static docs{{end}}<h1>{{.Params.id}}</h1>`)},
		"docs/[id]/route.json": {Data: []byte(`{"prerender":true,"staticParams":[{"id":"42"}]}`)},
	}
	routes, err := discoverFileRoutes(source)
	if err != nil {
		b.Fatal(err)
	}
	route := routes[0]
	paths, err := route.staticPaths(b.Context())
	if err != nil {
		b.Fatal(err)
	}
	responses, err := route.prerender(context.Background(), paths)
	if err != nil {
		b.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/docs/42", nil)
	req.SetPathValue("id", "42")
	b.Run("RenderHTTP", func(b *testing.B) {
		for b.Loop() {
			body, err := route.render(req.Context(), route.data(req, PageModule{}, false), PageModule{})
			if err != nil {
				b.Fatal(err)
			}
			newHTTPContent("page.html", body).serve(httptest.NewRecorder(), req)
		}
	})
	b.Run("PrerenderedHTTP", func(b *testing.B) {
		for b.Loop() {
			responses[req.URL.EscapedPath()].serve(httptest.NewRecorder(), req)
		}
	})
}

// A page and its layout must use the live optimizer when served and the
// exported assets when rendered with the static exporter.
func TestTemplImageInRuntimeAndExport(t *testing.T) {
	const name = "images/shop.jpg"
	asset := makeImageAsset(t, 800, 400, "jpeg")
	s, err := newSite(Project{
		Name: "Image test",
		Files: fstest.MapFS{
			"src/pages/index.templ":  {},
			"src/pages/layout.templ": {},
			"src/pages/route.json":   {Data: []byte(`{"prerender":true}`)},
			"public/" + name:         {Data: asset.content.identity.body},
		},
		Pages: map[string]TemplPage{
			"index.templ": {Render: func(PageView) templ.Component {
				return ui.Image(ui.ImageOptions{
					Src: name, Alt: `Shop & "counter"`, Sizes: "50vw", Widths: []int{320, 640},
				})
			}},
		},
		Layouts: map[string]TemplLayout{
			"layout.templ": func(_ PageView, content templ.Component) templ.Component {
				return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
					hero := ui.Image(ui.ImageOptions{Src: name, Widths: []int{640}, Priority: true})
					if err := hero.Render(ctx, w); err != nil {
						return err
					}
					return content.Render(ctx, w)
				})
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	app := newApplication(t.Context(), s, nil, configuration{})
	defer app.close()
	handler, err := app.handler()
	if err != nil {
		t.Fatal(err)
	}
	page := request(t, handler, "GET", "/", "", nil, 200).Body.String()
	for _, want := range []string{
		`sizes="100vw"`, `alt=""`, `loading="eager"`, `fetchpriority="high"`,
		`sizes="50vw"`, `alt="Shop &amp; &#34;counter&#34;"`, `loading="lazy"`,
		`width="800"`, `height="400"`, `?w=320&amp;v=`, " 320w", " 640w",
	} {
		if !strings.Contains(page, want) {
			t.Errorf("image page missing %q: %s", want, page)
		}
	}
	optimized := request(t, handler, "GET", imageURL(name, 320, asset.version), "", nil, 200)
	cfg, format, err := image.DecodeConfig(bytes.NewReader(optimized.Body.Bytes()))
	if err != nil || format != "jpeg" || cfg.Width != 320 || cfg.Height != 160 {
		t.Fatalf("served variant width = %d, height = %d, format = %q, err = %v", cfg.Width, cfg.Height, format, err)
	}

	trees, err := s.pageSources()
	if err != nil {
		t.Fatal(err)
	}
	public, err := fs.Sub(s.project.Files, "public")
	if err != nil {
		t.Fatal(err)
	}
	files, count, err := s.buildStaticSite(t.Context(), trees, public, s.catalog)
	if err != nil || count != 1 {
		t.Fatalf("exported %d pages: %v", count, err)
	}
	exported := string(files["index.html"])
	for _, width := range []struct {
		path   string
		pixels int
	}{{"320", 320}, {"640", 640}} {
		file := path.Join("_kitsune/image", imageVersion+"-"+asset.version, width.path, name+".jpeg")
		cfg, _, err := image.DecodeConfig(bytes.NewReader(files[file]))
		if err != nil || cfg.Width != width.pixels || !strings.Contains(exported, "/"+file) {
			t.Fatalf("exported variant %s missing or incorrect: %v", file, err)
		}
	}
	if strings.Contains(exported, "?w=") {
		t.Fatalf("exported page still depends on the live optimizer: %s", exported)
	}
}

func TestGeneratedStaticPathsServeAndExport(t *testing.T) {
	calls := 0
	s, err := newSite(Project{
		Name: "Generated docs",
		Files: fstest.MapFS{
			"src/pages/docs/param_id.templ":      {},
			"src/pages/docs/param_id.route.json": {Data: []byte(`{"prerender":true,"staticOnly":true}`)},
			"public/style.css":                   {},
		},
		Pages: map[string]TemplPage{
			"docs/param_id.templ": {
				GenerateStaticParams: func(ctx context.Context) ([]map[string]string, error) {
					calls++
					return []map[string]string{{"id": "42"}, {"id": "manual page"}}, ctx.Err()
				},
				Render: func(view PageView) templ.Component {
					return templ.Raw("generated " + templ.EscapeString(view.Params["id"]))
				},
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	app := newApplication(t.Context(), s, nil, configuration{})
	defer app.close()
	handler, err := app.handler()
	if err != nil {
		t.Fatal(err)
	}
	for _, url := range []string{"/docs/42", "/docs/%34%32", "/docs/manual%20page"} {
		response := request(t, handler, "GET", url, "", nil, 200)
		if response.Header().Get("X-Cache") != "PRERENDERED" {
			t.Fatalf("%s was not generated: %v", url, response.Header())
		}
	}
	request(t, handler, "GET", "/docs/other", "", nil, 404)
	if calls != 1 {
		t.Fatalf("generator ran %d times while serving requests, want 1", calls)
	}
	sources, err := s.pageSources()
	if err != nil {
		t.Fatal(err)
	}
	public, err := fs.Sub(s.project.Files, "public")
	if err != nil {
		t.Fatal(err)
	}
	files, count, err := s.buildStaticSite(t.Context(), sources, public, s.catalog)
	if err != nil || count != 2 {
		t.Fatalf("exported %d pages: %v", count, err)
	}
	if !strings.Contains(string(files["docs/manual page/index.html"]), "generated manual page") ||
		!strings.Contains(string(files["index.html"]), `href="/docs/manual%20page"`) || calls != 2 {
		t.Fatal("export did not generate and link the same static paths")
	}
}

func TestRejectInvalidGeneratedStaticParams(t *testing.T) {
	failure := errors.New("source unavailable")
	for _, c := range []struct {
		name   string
		params []map[string]string
		err    error
		want   string
	}{
		{name: "failed source", err: failure, want: "source unavailable"},
		{name: "empty set", want: "staticParams entries"},
		{name: "invalid segment", params: []map[string]string{{"id": ".."}}, want: "invalid segment"},
		{name: "duplicate", params: []map[string]string{{"id": "42"}, {"id": "42"}}, want: "duplicate"},
	} {
		t.Run(c.name, func(t *testing.T) {
			route := routeTemplate{
				name: "param_id.templ", pattern: "/docs/{id}", params: []string{"id"},
				config: routeConfig{Prerender: true},
				component: TemplPage{
					GenerateStaticParams: func(context.Context) ([]map[string]string, error) {
						return c.params, c.err
					},
				},
			}
			_, err := route.staticPaths(t.Context())
			if err == nil || !strings.Contains(err.Error(), c.want) || (c.err != nil && !errors.Is(err, c.err)) {
				t.Fatalf("expected error %q, got %v", c.want, err)
			}
		})
	}
}
