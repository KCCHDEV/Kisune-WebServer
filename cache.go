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
	"time"

	"github.com/andybalholm/brotli"
)

type cachedResponse struct {
	body    []byte
	etag    string
	expires time.Time
}

type responseCache struct {
	mu           sync.Mutex
	entries      map[string]cachedResponse
	hits, misses uint64
}

func (c *responseCache) get(key string, ttl time.Duration, render func() ([]byte, error)) (cachedResponse, bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if entry, ok := c.entries[key]; ok && time.Now().Before(entry.expires) {
		c.hits++
		return entry, true, nil
	}
	c.misses++
	body, err := render()
	if err != nil {
		return cachedResponse{}, false, err
	}
	entry := cachedResponse{body: body, etag: hashETag(body), expires: time.Now().Add(ttl)}
	c.entries[key] = entry
	return entry, false, nil
}

func (c *responseCache) clear() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := len(c.entries)
	clear(c.entries)
	return n
}

func (app *application) cacheStats(w http.ResponseWriter, r *http.Request) {
	app.cache.mu.Lock()
	stats := map[string]any{"size": len(app.cache.entries), "hits": app.cache.hits, "misses": app.cache.misses}
	app.cache.mu.Unlock()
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
	w.Header().Set("Cache-Control", fmt.Sprintf("public, max-age=%d", max(0, int(time.Until(entry.expires).Seconds()+0.5))))
	serveBytes(w, r, "page.html", entry.body, true, entry.etag)
}

func hashETag(body []byte) string {
	return fmt.Sprintf(`"%x"`, sha256.Sum256(body))
}

func serveBytes(w http.ResponseWriter, r *http.Request, name string, data []byte, compress bool, etag string) {
	contentType := mime.TypeByExtension(path.Ext(name))
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	w.Header().Set("Content-Type", contentType)
	if compress && len(data) >= 1024 && (strings.HasPrefix(contentType, "text/") || strings.Contains(contentType, "javascript")) {
		w.Header().Add("Vary", "Accept-Encoding")
		if r.Header.Get("Range") == "" {
			encoding := acceptedEncoding(r.Header.Get("Accept-Encoding"))
			var encoded bytes.Buffer
			var writer interface {
				Write([]byte) (int, error)
				Close() error
			}
			switch encoding {
			case "br":
				writer = brotli.NewWriterLevel(&encoded, 3)
			case "gzip":
				writer = gzip.NewWriter(&encoded)
			}
			if writer != nil {
				_, err := writer.Write(data)
				if closeErr := writer.Close(); err == nil && closeErr == nil {
					w.Header().Set("Content-Encoding", encoding)
					data = encoded.Bytes()
					etag = hashETag(data)
				}
			}
		}
	}
	w.Header().Set("ETag", etag)
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

func acceptedEncoding(header string) string {
	qualities := make(map[string]float64)
	for _, item := range strings.Split(header, ",") {
		name, param, _ := strings.Cut(item, ";")
		quality := 1.0
		if param = strings.TrimSpace(param); param != "" {
			value, ok := strings.CutPrefix(param, "q=")
			var err error
			quality, err = strconv.ParseFloat(value, 64)
			if !ok || err != nil || quality < 0 || quality > 1 {
				continue
			}
		}
		qualities[strings.ToLower(strings.TrimSpace(name))] = quality
	}
	best, bestQuality := "", 0.0
	for _, encoding := range []string{"br", "gzip"} {
		quality, ok := qualities[encoding]
		if !ok {
			quality = qualities["*"]
		}
		if quality > bestQuality {
			best, bestQuality = encoding, quality
		}
	}
	return best
}
