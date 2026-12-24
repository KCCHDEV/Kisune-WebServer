package core

import (
	"bytes"
	"compress/gzip"
	"container/list"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"log"
	"mime"
	"net/http"
	"path"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/andybalholm/brotli"
)

type cachedResponse struct {
	content    *httpContent
	expires    time.Time
	staleUntil time.Time
}

type cachePolicy struct {
	fresh, stale time.Duration
	tags         []string
	revalidate   bool
	contentName  string
}

type cacheRender func(context.Context) ([]byte, error)

type cacheFlight struct {
	done  chan struct{}
	entry cachedResponse
	err   error
}

type cacheSlot struct {
	mu      sync.Mutex
	entry   cachedResponse
	flight  *cacheFlight
	retryAt time.Time
	tags    []string
	order   *list.Element
}

type responseCache struct {
	mu                                     sync.RWMutex
	entries                                map[string]*cacheSlot
	order                                  list.List
	hits, misses, staleHits, refreshErrors atomic.Uint64
	background                             chan struct{}
	workers                                sync.WaitGroup
	closing                                bool
	maxEntries                             int
	maxEntryBytes                          int
}

const maxCachedPages = 256
const maxCachedPageBytes = 512 << 10
const maxCacheKeyBytes = 2048
const pageRenderTimeout = 5 * time.Second

func newResponseCache() *responseCache {
	return newBoundedResponseCache(maxCachedPages, maxCachedPageBytes)
}

func newBoundedResponseCache(maxEntries, maxEntryBytes int) *responseCache {
	return &responseCache{
		entries: make(map[string]*cacheSlot), background: make(chan struct{}, 4),
		maxEntries: maxEntries, maxEntryBytes: maxEntryBytes,
	}
}

func (c *responseCache) slot(key string, tags []string) *cacheSlot {
	c.mu.RLock()
	slot := c.entries[key]
	c.mu.RUnlock()
	if slot != nil {
		return slot
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if slot = c.entries[key]; slot != nil {
		return slot
	}
	if len(c.entries) >= c.maxEntries {
		c.remove(c.order.Front().Value.(string))
	}
	slot = &cacheSlot{tags: tags, order: c.order.PushBack(key)}
	c.entries[key] = slot
	return slot
}

func (c *responseCache) get(ctx, refreshCtx context.Context, key string, policy cachePolicy, render cacheRender) (cachedResponse, string, error) {
	slot := c.slot(key, policy.tags)
	now := time.Now()
	slot.mu.Lock()
	entry := slot.entry
	if now.Before(entry.expires) {
		slot.mu.Unlock()
		c.hits.Add(1)
		return entry, "HIT", nil
	}
	if now.Before(entry.staleUntil) {
		if slot.flight == nil && !now.Before(slot.retryAt) {
			flight := &cacheFlight{done: make(chan struct{})}
			if c.startRefresh(refreshCtx, key, slot, flight, policy, render) {
				slot.flight = flight
			}
		}
		slot.mu.Unlock()
		c.staleHits.Add(1)
		return entry, "STALE", nil
	}
	if flight := slot.flight; flight != nil {
		slot.mu.Unlock()
		select {
		case <-flight.done:
			if flight.err == nil {
				c.hits.Add(1)
			}
			return flight.entry, "HIT", flight.err
		case <-ctx.Done():
			return cachedResponse{}, "", ctx.Err()
		}
	}
	flight := &cacheFlight{done: make(chan struct{})}
	slot.flight = flight
	slot.mu.Unlock()
	c.misses.Add(1)
	renderCtx, cancel := context.WithTimeout(refreshCtx, pageRenderTimeout)
	defer cancel()
	c.fill(renderCtx, key, slot, flight, policy, render)
	return flight.entry, "MISS", flight.err
}

func (c *responseCache) fill(ctx context.Context, key string, slot *cacheSlot, flight *cacheFlight, policy cachePolicy, render cacheRender) {
	// Keep waiters unblocked even if a user-provided loader panics.
	defer func() {
		if recovered := recover(); recovered != nil {
			flight.err = fmt.Errorf("response generator panic: %v", recovered)
		}
		slot.mu.Lock()
		if flight.err == nil && flight.entry.content != nil && len(flight.entry.content.identity.body) <= c.maxEntryBytes {
			slot.entry = flight.entry
			slot.retryAt = time.Time{}
		} else {
			slot.retryAt = time.Now().Add(time.Second)
			if slot.entry.content == nil {
				c.mu.Lock()
				if c.entries[key] == slot {
					c.remove(key)
				}
				c.mu.Unlock()
			}
		}
		slot.flight = nil
		close(flight.done)
		slot.mu.Unlock()
	}()
	body, err := render(ctx)
	flight.err = err
	if err == nil {
		expires := time.Now().Add(policy.fresh)
		name := policy.contentName
		if name == "" {
			name = "page.html"
		}
		flight.entry = cachedResponse{
			content: newHTTPContent(name, body), expires: expires, staleUntil: expires.Add(policy.stale),
		}
	}
}

func (c *responseCache) startRefresh(ctx context.Context, key string, slot *cacheSlot, flight *cacheFlight, policy cachePolicy, render cacheRender) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closing || ctx.Err() != nil {
		return false
	}
	select {
	case c.background <- struct{}{}:
	default:
		return false
	}
	c.workers.Add(1)
	go func() {
		defer c.workers.Done()
		defer func() { <-c.background }()
		ctx, cancel := context.WithTimeout(ctx, pageRenderTimeout)
		defer cancel()
		c.fill(ctx, key, slot, flight, policy, render)
		if flight.err != nil && !errors.Is(ctx.Err(), context.Canceled) {
			c.refreshErrors.Add(1)
			log.Printf("refresh page %s: %v", key, flight.err)
		}
	}()
	return true
}

func (c *responseCache) close() {
	c.mu.Lock()
	c.closing = true
	c.mu.Unlock()
	c.workers.Wait()
}

func (c *responseCache) remove(key string) bool {
	slot, ok := c.entries[key]
	if ok {
		delete(c.entries, key)
		c.order.Remove(slot.order)
	}
	return ok
}

func (c *responseCache) revalidatePath(key string) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	removed := 0
	// The response cache is bounded, so path invalidation can scan its variants.
	prefix := key + "?"
	for entry := range c.entries {
		if (entry == key || strings.HasPrefix(entry, prefix)) && c.remove(entry) {
			removed++
		}
	}
	return removed
}

func (c *responseCache) revalidateTag(tag string) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	var removed int
	for key, slot := range c.entries {
		if slices.Contains(slot.tags, tag) && c.remove(key) {
			removed++
		}
	}
	return removed
}

func (c *responseCache) clear() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	n := len(c.entries)
	clear(c.entries)
	c.order.Init()
	return n
}

func (app *application) cacheStats(w http.ResponseWriter, r *http.Request) {
	app.cache.mu.RLock()
	size := len(app.cache.entries)
	app.cache.mu.RUnlock()
	stats := map[string]any{
		"data": app.dataCache.stats(),
		"size": size, "hits": app.cache.hits.Load(), "misses": app.cache.misses.Load(),
		"stale": app.cache.staleHits.Load(), "refreshErrors": app.cache.refreshErrors.Load(),
	}
	writeJSON(w, 200, stats)
}

func (app *application) cachedHTML(w http.ResponseWriter, r *http.Request, policy cachePolicy, render cacheRender) {
	if err := app.serveCachedHTML(w, r, r.URL.EscapedPath(), policy, render); err != nil {
		app.writePageError(w, r, err)
	}
}

func (app *application) serveCachedHTML(w http.ResponseWriter, r *http.Request, key string, policy cachePolicy, render cacheRender) error {
	if len(key) > maxCacheKeyBytes {
		w.Header().Set("Cache-Control", "no-store")
		ctx, cancel := context.WithTimeout(r.Context(), pageRenderTimeout)
		defer cancel()
		body, err := render(ctx)
		if err != nil {
			return err
		}
		writeHTML(w, http.StatusOK, body, nil)
		return nil
	}
	entry, status, err := app.cache.get(r.Context(), app.ctx, key, policy, render)
	if err != nil {
		return err
	}
	w.Header().Set("X-Cache", status)
	if policy.revalidate {
		w.Header().Set("Cache-Control", "no-cache")
	} else {
		w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(max(0, int(time.Until(entry.expires).Seconds()))))
	}
	entry.content.serve(w, r)
	return nil
}

func (site *site) writePageError(w http.ResponseWriter, r *http.Request, err error) {
	w.Header().Set("Cache-Control", "no-store")
	if errors.Is(err, ErrPageNotFound) {
		site.writeError(w, r, http.StatusNotFound, "ไม่พบหน้า")
		return
	}
	if r.Context().Err() == nil {
		site.internalError(w, r, err)
	}
}

func hashETag(body []byte) string {
	return fmt.Sprintf(`"%x"`, sha256.Sum256(body))
}

type representation struct {
	body     []byte
	etag     string
	length   string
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
		identity: representation{body: data, etag: hashETag(data), length: strconv.Itoa(len(data))},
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
	return representation{body: data, etag: hashETag(data), length: strconv.Itoa(len(data)), encoding: encoding}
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
		w.Header().Set("Content-Length", value.length)
	}
	w.Header().Set("ETag", value.etag)
	// The full-body path can write the prepared bytes directly. ServeContent
	// still handles ranges and request preconditions.
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && r.Header.Get("Range") == "" &&
		r.Header.Get("If-Match") == "" && r.Header.Get("If-Unmodified-Since") == "" &&
		r.Header.Get("If-None-Match") == "" && r.Header.Get("If-Modified-Since") == "" {
		if w.Header().Get("Content-Encoding") == "" {
			w.Header().Set("Content-Length", value.length)
		}
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet && len(value.body) > 0 {
			_, _ = w.Write(value.body)
		}
		return
	}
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
	if gzip > 0 && gzip > br {
		return "gzip"
	}
	if br > 0 {
		return "br"
	}
	return ""
}
