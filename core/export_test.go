package core

import (
	"bytes"
	"context"
	"image"
	"io/fs"
	"net/http/httptest"
	"path"
	"strings"
	"testing"
	"testing/fstest"
)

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
		if _, err := routes[0].staticPaths(); err == nil {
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
	paths, err := route.staticPaths()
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
