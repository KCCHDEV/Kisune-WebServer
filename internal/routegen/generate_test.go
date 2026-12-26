package routegen

import (
	"bytes"
	"strings"
	"testing"
	"testing/fstest"
)

func TestGeneratePagesAndLayoutsFromFiles(t *testing.T) {
	files := fstest.MapFS{
		"src/pages/index.templ": {Data: []byte("package pages\n\ntempl Home() {<h1>Home</h1>}\n")},
		"src/pages/shop/param_id.templ": {Data: []byte(`package shop

import "example.com/shop/internal/routeview"

templ Product(view routeview.View) {
	<p>{ view.Params["id"] }</p>
}
templ helper() { <span/> }
`)},
		"src/pages/shop/layout.templ":   {Data: []byte("package shop\n\ntempl Shell(content templ.Component) {<main>\n@content\n</main>}\n")},
		"src/pages/shop/error.templ":    {Data: []byte("package shop\n\ntempl Error() {<p>Error</p>}\n")},
		"src/pages/_private/skip.templ": {Data: []byte("ignored")},
		"src/pages/custom.templ":        {Data: []byte("// kitsune:manual\npackage pages\n\ntempl Custom(value string) {<p>{ value }</p>}\n")},
	}
	first, err := Generate(files, "example.com/shop")
	if err != nil {
		t.Fatal(err)
	}
	second, err := Generate(files, "example.com/shop")
	if err != nil || !bytes.Equal(first, second) {
		t.Fatal("route output is not deterministic")
	}
	for _, want := range []string{`"index.templ"`, `"shop/param_id.templ"`, `"shop/layout.templ"`, `"shop/error.templ"`, "Product(view)", "Shell(content)"} {
		if !bytes.Contains(first, []byte(want)) {
			t.Errorf("registry missing %q: %s", want, first)
		}
	}
	for _, skipped := range []string{"_private", "custom.templ", "helper()"} {
		if bytes.Contains(first, []byte(skipped)) {
			t.Errorf("registry included %q", skipped)
		}
	}
	delete(files, "src/pages/shop/param_id.templ")
	delete(files, "src/pages/shop/layout.templ")
	updated, err := Generate(files, "example.com/shop")
	if err != nil || bytes.Contains(updated, []byte("shop/param_id.templ")) || bytes.Contains(updated, []byte("shop/layout.templ")) {
		t.Fatalf("removed files still registered: %s (%v)", updated, err)
	}
}

func TestDuplicateRoutesIdentifyBothSourceFiles(t *testing.T) {
	for _, pair := range [][2]string{
		{"src/pages/about.templ", "src/pages/about/index.templ"},
		{"src/pages/shop/param_id.templ", "src/pages/shop/param_slug.templ"},
		{"src/pages/help.templ", "templates/routes/(docs)/help/page.html"},
	} {
		files := fstest.MapFS{
			pair[0]: {Data: []byte("package pages\n\ntempl First() {<p>First</p>}\n")},
			pair[1]: {Data: []byte("package pages\n\ntempl Second() {<p>Second</p>}\n")},
		}
		_, err := Generate(files, "example.com/app")
		if err == nil || !strings.Contains(err.Error(), "URL conflict") ||
			!strings.Contains(err.Error(), pair[0]) || !strings.Contains(err.Error(), pair[1]) {
			t.Errorf("expected both source files, got %v", err)
		}
	}
}
