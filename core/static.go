package core

import (
	"io/fs"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
)

type staticAsset struct {
	content *httpContent
	version string
	url     string
	image   func() (imageInfo, error)
}

type staticCatalog map[string]func() staticAsset

func (catalog staticCatalog) get(name string) (staticAsset, bool) {
	if load := catalog[name]; load != nil {
		return load(), true
	}
	return staticAsset{}, false
}

// The catalog only contains embedded files, so request URLs cannot grow it.
func loadAssetCatalog(assets fs.FS) staticCatalog {
	catalog := make(staticCatalog)
	err := fs.WalkDir(assets, "public", func(filename string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		name := strings.TrimPrefix(filename, "public/")
		catalog[name] = sync.OnceValue(func() staticAsset {
			// The inventory comes from the embedded FS and cannot change.
			body, err := fs.ReadFile(assets, filename)
			if err != nil {
				panic(err)
			}
			return newStaticAsset(name, body)
		})
		return nil
	})
	if err != nil {
		panic(err)
	}
	return catalog
}

func newStaticAsset(name string, body []byte) staticAsset {
	content := newHTTPContent(name, body)
	version := content.identity.etag[1:17]
	asset := staticAsset{content: content, version: version, url: assetURLPath("/public/", name) + "?v=" + version}
	switch strings.ToLower(path.Ext(name)) {
	case ".jpeg", ".jpg", ".png", ".webp":
		asset.image = sync.OnceValues(func() (imageInfo, error) { return readImageInfo(body) })
	}
	return asset
}

func (site *site) assetURL(name string) string {
	if asset, ok := site.catalog().get(name); ok {
		return asset.url
	}
	return assetURLPath("/public/", name)
}

func assetURLPath(prefix, name string) string {
	u := &url.URL{Path: prefix + name}
	return strings.ReplaceAll(u.EscapedPath(), ",", "%2C")
}

func (site *site) staticFile(w http.ResponseWriter, r *http.Request) {
	asset, ok := site.catalog().get(r.PathValue("asset"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	serveVersionedAsset(w, r, asset.content, asset.version)
}

func serveVersionedAsset(w http.ResponseWriter, r *http.Request, content *httpContent, version string) {
	maxAge := "public, max-age=300"
	query := r.URL.RawQuery
	if query == "v="+version || (query != "" && r.URL.Query().Get("v") == version) {
		maxAge = "public, max-age=31536000, immutable"
	}
	w.Header().Set("Cache-Control", maxAge)
	content.serve(w, r)
}
