package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestStylesOnlyRequiresExistingPublicStylesheets(t *testing.T) {
	original := map[string]fileStamp{"public/style.css": {size: 1}}
	updated := map[string]fileStamp{"public/style.css": {size: 2}}
	if changes := changedFiles(original, updated); !slices.Equal(changes, []string{"public/style.css"}) || !stylesOnly(changes, updated) {
		t.Fatalf("CSS edit did not take the hot-update path: %v", changes)
	}
	if changes := changedFiles(updated, nil); stylesOnly(changes, nil) {
		t.Fatal("CSS removal should rebuild the asset inventory")
	}
	updated["main.go"] = fileStamp{size: 1}
	if changes := changedFiles(original, updated); stylesOnly(changes, updated) {
		t.Fatal("a combined Go and CSS edit should rebuild")
	}
}

func TestPreviewServesLiveCSSAndRestrictsDiagnostics(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "style.css"), []byte("body { color: red; }"), 0o600); err != nil {
		t.Fatal(err)
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()

	p := newPreview(root)
	p.buildReady(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "worker")
	}), "revision", time.Now())
	mux := http.NewServeMux()
	p.routes(mux)

	for _, check := range []struct {
		target, remote, host string
		status               int
	}{
		{"/_kitsune/dev/", "127.0.0.1:55555", "localhost:3000", 200},
		{"/_kitsune/dev/routes.json", "127.0.0.1:55555", "localhost:3000", 200},
		{"/_kitsune/dev/requests.json", "127.0.0.1:55555", "dev.example:3000", 404},
		{"/_kitsune/dev/routes.json", "192.0.2.1:55555", "localhost:3000", 404},
	} {
		r := httptest.NewRequest(http.MethodGet, check.target, nil)
		r.RemoteAddr, r.Host = check.remote, check.host
		response := httptest.NewRecorder()
		mux.ServeHTTP(response, r)
		if response.Code != check.status {
			t.Errorf("%s for %s/%s = %d, want %d", check.target, check.remote, check.host, response.Code, check.status)
		}
	}

	response := httptest.NewRecorder()
	mux.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/public/style.css?v=embedded", nil))
	if response.Body.String() != "body { color: red; }" || response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("dev CSS did not come from disk: %s %q", response.Header(), response.Body)
	}
}
