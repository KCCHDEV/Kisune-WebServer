package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"fmt"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/andybalholm/brotli"
)

type cachedResponse struct {
	content *httpContent
	expires time.Time
}

type cacheSlot struct {
	mu    sync.Mutex
	entry cachedResponse
}

type responseCache struct {
	mu           sync.RWMutex
	entries      map[string]*cacheSlot
	hits, misses atomic.Uint64
}

func (c *responseCache) slot(key string) *cacheSlot {
	c.mu.RLock()
	slot := c.entries[key]
	c.mu.RUnlock()
	if slot != nil {
		return slot
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.entries[key] == nil {
		c.entries[key] = &cacheSlot{}
	}
	return c.entries[key]
}

func (c *responseCache) get(key string, ttl time.Duration, render func() ([]byte, error)) (cachedResponse, bool, error) {
	slot := c.slot(key)
	slot.mu.Lock()
	defer slot.mu.Unlock()
	if time.Now().Before(slot.entry.expires) {
		c.hits.Add(1)
		return slot.entry, true, nil
	}
	c.misses.Add(1)
	body, err := render()
	if err != nil {
		return cachedResponse{}, false, err
	}
	slot.entry = cachedResponse{content: newHTTPContent("page.html", body), expires: time.Now().Add(ttl)}
	return slot.entry, false, nil
}

func (c *responseCache) clear() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := len(c.entries)
	clear(c.entries)
	return n
}

func (app *application) cacheStats(w http.ResponseWriter, r *http.Request) {
	app.cache.mu.RLock()
	size := len(app.cache.entries)
	app.cache.mu.RUnlock()
	stats := map[string]any{"size": size, "hits": app.cache.hits.Load(), "misses": app.cache.misses.Load()}
	writeJSON(w, 200, stats)
}

func (app *application) cachedHTML(w http.ResponseWriter, r *http.Request, ttl time.Duration, render func() ([]byte, error)) {
	entry, hit, err := app.cache.get(r.URL.Path, ttl, render)
	if err != nil {
		internalError(w, r, err)
		return
	}
	status := "MISS"
	if hit {
		status = "HIT"
	}
	w.Header().Set("X-Cache", status)
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(max(0, int(time.Until(entry.expires).Seconds()))))
	entry.content.serve(w, r)
}

func hashETag(body []byte) string {
	return fmt.Sprintf(`"%x"`, sha256.Sum256(body))
}

type representation struct {
	body     []byte
	etag     string
	encoding string
}

type httpContent struct {
	name, contentType string
	identity          representation
	br, gzip          func() representation
}

func newHTTPContent(name string, data []byte) *httpContent {
	contentType := mime.TypeByExtension(path.Ext(name))
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	content := &httpContent{
		name: name, contentType: contentType,
		identity: representation{body: data, etag: hashETag(data)},
	}
	if len(data) >= 1024 && (strings.HasPrefix(contentType, "text/") || strings.Contains(contentType, "javascript") ||
		contentType == "image/svg+xml" || strings.Contains(contentType, "application/json")) {
		content.br = sync.OnceValue(func() representation { return compressRepresentation(content.identity, "br") })
		content.gzip = sync.OnceValue(func() representation { return compressRepresentation(content.identity, "gzip") })
	}
	return content
}

func compressRepresentation(original representation, encoding string) representation {
	var buffer bytes.Buffer
	var writer interface {
		Write([]byte) (int, error)
		Close() error
	}
	if encoding == "br" {
		writer = brotli.NewWriterLevel(&buffer, 3)
	} else {
		writer = gzip.NewWriter(&buffer)
	}
	_, err := writer.Write(original.body)
	if closeErr := writer.Close(); err != nil || closeErr != nil || buffer.Len() >= len(original.body) {
		return original
	}
	data := buffer.Bytes()
	return representation{body: data, etag: hashETag(data), encoding: encoding}
}

func (content *httpContent) serve(w http.ResponseWriter, r *http.Request) {
	value := content.identity
	w.Header().Set("Content-Type", content.contentType)
	if content.br != nil {
		w.Header().Add("Vary", "Accept-Encoding")
		if r.Header.Get("Range") == "" {
			switch acceptedEncoding(r.Header.Get("Accept-Encoding")) {
			case "br":
				value = content.br()
			case "gzip":
				value = content.gzip()
			}
		}
	}
	if value.encoding != "" {
		w.Header().Set("Content-Encoding", value.encoding)
		w.Header().Set("Content-Length", strconv.Itoa(len(value.body)))
	}
	w.Header().Set("ETag", value.etag)
	http.ServeContent(w, r, content.name, time.Time{}, bytes.NewReader(value.body))
}

func acceptedEncoding(header string) string {
	var br, gzip, wildcard float64
	br, gzip = -1, -1
	for header != "" {
		item, rest, _ := strings.Cut(header, ",")
		header = rest
		name, param, _ := strings.Cut(item, ";")
		quality := 1.0
		if param = strings.TrimSpace(param); param != "" {
			value, ok := strings.CutPrefix(param, "q=")
			var err error
			quality, err = strconv.ParseFloat(value, 64)
			if !ok || err != nil || !(quality >= 0 && quality <= 1) {
				continue
			}
		}
		name = strings.TrimSpace(name)
		switch {
		case strings.EqualFold(name, "br"):
			br = quality
		case strings.EqualFold(name, "gzip"):
			gzip = quality
		case name == "*":
			wildcard = quality
		}
	}
	if br < 0 {
		br = wildcard
	}
	if gzip < 0 {
		gzip = wildcard
	}
	if gzip > br {
		return "gzip"
	}
	if br > 0 {
		return "br"
	}
	return ""
}
