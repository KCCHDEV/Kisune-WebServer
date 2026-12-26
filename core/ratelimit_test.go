package core

import (
	"testing"
	"time"
)

func TestParseRate(t *testing.T) {
	spec, ok := parseRate("120/60")
	if !ok || spec.max != 120 || spec.windowMs != 60_000 {
		t.Fatalf("120/60 = %+v, %v", spec, ok)
	}
	spec, ok = parseRate("10/500ms")
	if !ok || spec.max != 10 || spec.windowMs != 500 {
		t.Fatalf("10/500ms = %+v, %v", spec, ok)
	}
	if _, ok := parseRate("nope"); ok {
		t.Fatal("invalid spec was accepted")
	}
}

func TestLimiterSlidingWindow(t *testing.T) {
	limiter := NewLimiter(2, 1000)
	now := int64(1_000_000)
	if hit := limiter.hit("ip", now); !hit.allowed {
		t.Fatal("first hit should pass")
	}
	if hit := limiter.hit("ip", now+10); !hit.allowed {
		t.Fatal("second hit should pass")
	}
	if hit := limiter.hit("ip", now+20); hit.allowed {
		t.Fatal("third hit should be limited")
	}
	if hit := limiter.hit("other", now+20); !hit.allowed {
		t.Fatal("a different key should have its own budget")
	}
	if removed := limiter.sweep(now + 3000); removed == 0 {
		t.Fatal("idle keys were not swept")
	}
}

func TestRateLimitHTTP(t *testing.T) {
	app, handler := testApplication(t)
	app.limiter = NewLimiter(2, int64(time.Minute/time.Millisecond))
	request(t, handler, "GET", "/api/hello", "", nil, 200)
	request(t, handler, "GET", "/api/hello", "", nil, 200)
	limited := request(t, handler, "GET", "/api/hello", "", nil, 429)
	if limited.Header().Get("Retry-After") == "" {
		t.Fatal("missing Retry-After")
	}
	request(t, handler, "GET", "/healthz", "", nil, 200)
	request(t, handler, "GET", "/public/kit.js", "", nil, 200)
}
