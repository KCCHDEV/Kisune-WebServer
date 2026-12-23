package main

import (
	"io/fs"
	"net/http"
	"strings"
	"sync"
)

type staticAsset struct {
	content *httpContent
	version string
}

// The catalog only contains embedded files, so request URLs cannot grow it.
var assetCatalog = sync.OnceValue(func() map[string]staticAsset {
	catalog := make(map[string]staticAsset)
	err := fs.WalkDir(assets, "public", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		body, err := assets.ReadFile(path)
		if err != nil {
			return err
		}
		name := strings.TrimPrefix(path, "public/")
		content := newHTTPContent(name, body)
		catalog[name] = staticAsset{content: content, version: content.identity.etag[1:17]}
		return nil
	})
	if err != nil {
		panic(err)
	}
	return catalog
})

func assetURL(name string) string {
	if asset, ok := assetCatalog()[name]; ok {
		return "/public/" + name + "?v=" + asset.version
	}
	return "/public/" + name
}

func staticFile(w http.ResponseWriter, r *http.Request) {
	asset, ok := assetCatalog()[r.PathValue("asset")]
	if !ok {
		http.NotFound(w, r)
		return
	}
	maxAge := "public, max-age=300"
	if r.URL.Query().Get("v") == asset.version {
		maxAge = "public, max-age=31536000, immutable"
	}
	w.Header().Set("Cache-Control", maxAge)
	asset.content.serve(w, r)
}
