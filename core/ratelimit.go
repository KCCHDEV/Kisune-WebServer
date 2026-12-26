package core

import (
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

var ratePattern = regexp.MustCompile(`^\s*(\d+)\s*/\s*(\d+)\s*(ms|s|m)?\s*$`)

type rateBucket struct {
	windowStart int64
	count       int
	prev        int
}

// Limiter is an approximate sliding-window counter keyed by client.
type Limiter struct {
	max      int
	windowMs int64
	mu       sync.Mutex
	buckets  map[string]*rateBucket
}

type rateHit struct {
	allowed      bool
	remaining    int
	retryAfterMs int64
}

// NewLimiter counts at most max hits per windowMs milliseconds.
func NewLimiter(max int, windowMs int64) *Limiter {
	return &Limiter{max: max, windowMs: windowMs, buckets: make(map[string]*rateBucket)}
}

func parseRate(spec string) (rateSpec, bool) {
	match := ratePattern.FindStringSubmatch(spec)
	if match == nil {
		return rateSpec{}, false
	}
	max, err := strconv.Atoi(match[1])
	if err != nil || max < 1 {
		return rateSpec{}, false
	}
	window, err := strconv.Atoi(match[2])
	if err != nil || window < 1 {
		return rateSpec{}, false
	}
	unit := int64(1000)
	switch match[3] {
	case "ms":
		unit = 1
	case "m":
		unit = 60_000
	}
	return rateSpec{max: max, windowMs: int64(window) * unit}, true
}

func (l *Limiter) hit(key string, now int64) rateHit {
	l.mu.Lock()
	defer l.mu.Unlock()
	bucket := l.buckets[key]
	if bucket == nil {
		bucket = &rateBucket{windowStart: now}
		l.buckets[key] = bucket
	}
	elapsed := now - bucket.windowStart
	if elapsed >= l.windowMs {
		if elapsed >= l.windowMs*2 {
			bucket.prev = 0
		} else {
			bucket.prev = bucket.count
		}
		bucket.count = 0
		bucket.windowStart += (elapsed / l.windowMs) * l.windowMs
	}
	weight := 1 - float64(now-bucket.windowStart)/float64(l.windowMs)
	used := float64(bucket.prev)*weight + float64(bucket.count)
	if used+1 > float64(l.max) {
		need := used + 1 - float64(l.max)
		retry := l.windowMs - (now - bucket.windowStart)
		if bucket.prev > 0 {
			retry = int64(need / float64(bucket.prev) * float64(l.windowMs))
			if retry > l.windowMs {
				retry = l.windowMs
			}
		}
		if retry < 1000 {
			retry = 1000
		}
		return rateHit{retryAfterMs: retry}
	}
	bucket.count++
	remaining := l.max - int(used) - 1
	if remaining < 0 {
		remaining = 0
	}
	return rateHit{allowed: true, remaining: remaining}
}

func (l *Limiter) sweep(now int64) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	removed := 0
	for key, bucket := range l.buckets {
		if now-bucket.windowStart >= l.windowMs*2 {
			delete(l.buckets, key)
			removed++
		}
	}
	return removed
}

func skipRateLimit(path string) bool {
	switch {
	case strings.HasPrefix(path, "/public/"),
		strings.HasPrefix(path, "/api/bench/"),
		strings.HasPrefix(path, "/_kitsune/"),
		path == "/healthz", path == "/readyz", path == "/metrics":
		return true
	default:
		return false
	}
}

func (app *application) limitRequest(w http.ResponseWriter, r *http.Request) bool {
	if app.limiter == nil || skipRateLimit(r.URL.Path) {
		return false
	}
	hit := app.limiter.hit(app.clientIP(r), time.Now().UnixMilli())
	if hit.allowed {
		return false
	}
	retry := int((hit.retryAfterMs + 999) / 1000)
	w.Header().Set("Retry-After", strconv.Itoa(retry))
	w.Header().Set("RateLimit-Limit", strconv.Itoa(app.limiter.max))
	w.Header().Set("RateLimit-Remaining", "0")
	w.Header().Set("RateLimit-Reset", strconv.Itoa(retry))
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, 429, map[string]any{"error": "ส่งคำขอถี่เกินไป", "retryAfterSeconds": retry})
		return true
	}
	app.writeError(w, r, 429, "ส่งคำขอถี่เกินไป")
	return true
}
