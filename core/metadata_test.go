package core

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/a-h/templ"
)

func TestPageMetadataInSSRAndExport(t *testing.T) {
	s, err := newSite(Project{
		Name: "Shop", SiteURL: "https://example.com",
		Files: fstest.MapFS{
			"src/pages/product.templ":      {},
			"src/pages/product.route.json": {Data: []byte(`{"prerender":true}`)},
			"public/style.css":             {},
		},
		Pages: map[string]TemplPage{
			"product.templ": {
				Title: "Products", Description: "The public catalog",
				Metadata: Metadata{
					Canonical: "/product", Robots: "index, follow",
					OpenGraph: &OpenGraph{Image: "/public/cover.png", ImageAlt: `Cover & "logo"`, SiteName: "Shop"},
				},
				Render: func(PageView) templ.Component { return templ.Raw("<h1>Catalog</h1>") },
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
	check := func(body []byte) {
		t.Helper()
		head, _, _ := bytes.Cut(body, []byte("</head>"))
		for _, want := range []string{
			`rel="canonical" href="https://example.com/product"`,
			`name="robots" content="index, follow"`,
			`property="og:title" content="Products · Shop"`,
			`property="og:description" content="The public catalog"`,
			`property="og:type" content="website"`,
			`property="og:url" content="https://example.com/product"`,
			`property="og:image" content="https://example.com/public/cover.png"`,
			`property="og:image:alt" content="Cover &amp; &#34;logo&#34;"`,
			`property="og:site_name" content="Shop"`,
		} {
			if !bytes.Contains(head, []byte(want)) {
				t.Errorf("head is missing %q: %s", want, head)
			}
		}
	}
	check(request(t, handler, "GET", "/product?utm_source=example", "", nil, 200).Body.Bytes())
	sources, err := s.pageSources()
	if err != nil {
		t.Fatal(err)
	}
	public, err := fs.Sub(s.project.Files, "public")
	if err != nil {
		t.Fatal(err)
	}
	files, count, err := s.buildStaticSite(t.Context(), sources, public, s.catalog)
	if err != nil || count != 1 {
		t.Fatalf("export count = %d, error = %v", count, err)
	}
	check(files["product/index.html"])
}

func TestStreamMetadataUsesStaticHeadAndLoaderUpdates(t *testing.T) {
	release := make(chan struct{})
	unblock := sync.OnceFunc(func() { close(release) })
	s, err := newSite(Project{
		Name: "Shop", SiteURL: "https://example.com",
		Files: fstest.MapFS{
			"src/pages/items/param_id.templ":      {},
			"src/pages/items/param_id.route.json": {Data: []byte(`{"module":"item","stream":true}`)},
			"src/pages/items/loading.templ":       {},
			"public/style.css":                    {},
		},
		Pages: map[string]TemplPage{
			"items/loading.templ": {Render: func(PageView) templ.Component { return templ.Raw("<p>Waiting</p>") }},
			"items/param_id.templ": {
				Title:    "Item",
				Metadata: Metadata{Canonical: "/items", Robots: "noindex", OpenGraph: &OpenGraph{Title: "Catalog"}},
				MetadataFor: func(view PageView) Metadata {
					return Metadata{Canonical: "/items/" + view.Params["id"], OpenGraph: &OpenGraph{Title: view.Data.(string)}}
				},
				Render: func(PageView) templ.Component { return templ.Raw("<h1>Loaded</h1>") },
			},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	app := newApplication(t.Context(), s, nil, configuration{})
	defer app.close()
	app.modules = map[string]PageModule{"item": {Load: func(ctx context.Context, _ PageRequest) (any, error) {
		select {
		case <-release:
			return "SKU 42", nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}}}
	handler, err := app.handler()
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	defer server.Close()
	defer unblock()
	server.Client().Timeout = 4 * time.Second
	response, err := server.Client().Get(server.URL + "/items/42")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	reader := bufio.NewReader(response.Body)
	prefix, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(prefix, `rel="canonical" href="https://example.com/items"`) ||
		!strings.Contains(prefix, `name="robots" content="noindex"`) ||
		!strings.Contains(prefix, `property="og:title" content="Catalog"`) || strings.Contains(prefix, "SKU 42") {
		t.Fatalf("unexpected initial HTML: %v: %s", err, prefix)
	}
	unblock()
	final, err := io.ReadAll(reader)
	if err != nil || response.Trailer.Get(streamStatusHeader) != "200" {
		t.Fatalf("unexpected stream completion: %v %v", err, response.Trailer)
	}
	assertFinal := func(html string) {
		t.Helper()
		for _, want := range []string{
			`rel="canonical" href="https://example.com/items/42"`, `name="robots" content="noindex"`,
			`property="og:title" content="SKU 42"`, `property="og:url" content="https://example.com/items/42"`,
		} {
			if !strings.Contains(html, want) {
				t.Errorf("final metadata missing %q: %s", want, html)
			}
		}
	}
	if !bytes.Contains(final, []byte("<template data-kitsune-stream-head>")) {
		t.Fatal("stream did not include a metadata update")
	}
	assertFinal(string(final))
	buffered := request(t, handler, http.MethodGet, "/items/42", "", map[string]string{"HX-Request": "true"}, 200)
	assertFinal(strings.SplitN(buffered.Body.String(), "</head>", 2)[0])
}

func TestMetadataURLRejectsUnsupportedURLs(t *testing.T) {
	for _, raw := range []string{"javascript:alert(1)", "//elsewhere.test/a", "/path#part", "https://name@example.com/", `/\elsewhere.test`} {
		if _, err := metadataURL(raw, nil); err == nil {
			t.Errorf("accepted metadata URL %q", raw)
		}
	}
}
