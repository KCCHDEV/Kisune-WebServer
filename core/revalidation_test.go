package core

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCacheRetainsStaleAfterFailedRefreshUntilDeadline(t *testing.T) {
	cache := newResponseCache()
	ctx := context.Background()
	key := "/products"
	policy := cachePolicy{fresh: time.Minute, stale: time.Minute}
	load := func(context.Context) ([]byte, error) { return []byte("products"), nil }
	_, _, err := cache.get(ctx, ctx, key, policy, load)
	if err != nil {
		t.Fatal(err)
	}
	slot := cache.slot(key, nil)
	slot.mu.Lock()
	slot.entry.expires = time.Now().Add(-time.Second)
	slot.mu.Unlock()
	unavailable := errors.New("database unavailable")
	fail := func(context.Context) ([]byte, error) { return nil, unavailable }
	_, status, err := cache.get(ctx, ctx, key, policy, fail)
	if status != "STALE" || err != nil {
		t.Fatalf("first stale response: %q, %v", status, err)
	}
	cache.close()
	_, status, err = cache.get(ctx, ctx, key, policy, fail)
	if status != "STALE" || err != nil || cache.refreshErrors.Load() != 1 {
		t.Fatalf("retained response after a refresh failure: %q, %v", status, err)
	}
	slot.mu.Lock()
	slot.entry.staleUntil = time.Now().Add(-time.Second)
	slot.mu.Unlock()
	entry, status, err := cache.get(ctx, ctx, key, policy, fail)
	if status != "MISS" || !errors.Is(err, unavailable) || entry.content != nil {
		t.Fatalf("expired stale response: %q, %v", status, err)
	}
}

func TestCacheServesStaleWhileOneRefreshRuns(t *testing.T) {
	cache := newResponseCache()
	ctx := context.Background()
	policy := cachePolicy{fresh: time.Minute, stale: time.Minute, tags: []string{"todos"}}
	key := "/docs/todos"
	initial, status, err := cache.get(ctx, ctx, key, policy, func(context.Context) ([]byte, error) {
		return []byte("first"), nil
	})
	if err != nil || status != "MISS" {
		t.Fatalf("initial render: %q %v", status, err)
	}
	slot := cache.slot(key, policy.tags)
	slot.mu.Lock()
	slot.entry.expires = time.Now().Add(-time.Second)
	slot.mu.Unlock()

	release, started := make(chan struct{}), make(chan struct{})
	var releaseOnce sync.Once
	unblock := func() { releaseOnce.Do(func() { close(release) }) }
	var refreshes atomic.Int32
	refresh := func(ctx context.Context) ([]byte, error) {
		if refreshes.Add(1) == 1 {
			close(started)
		}
		select {
		case <-release:
			return []byte("second"), nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	defer cache.close()
	defer unblock()

	req, cancel := context.WithCancel(ctx)
	stale, status, err := cache.get(req, ctx, key, policy, refresh)
	cancel()
	if status != "STALE" || err != nil || stale.content != initial.content {
		t.Fatalf("stale render: %q %v", status, err)
	}
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("background refresh did not start")
	}
	var callers sync.WaitGroup
	for range 12 {
		callers.Go(func() {
			entry, status, err := cache.get(ctx, ctx, key, policy, refresh)
			if status != "STALE" || err != nil || entry.content != initial.content {
				t.Errorf("concurrent stale render: %q %v", status, err)
			}
		})
	}
	callers.Wait()
	unblock()
	// No goroutine should refresh again while the refresh in progress completes.
	cache.close()
	entry, status, err := cache.get(ctx, ctx, key, policy, refresh)
	if status != "HIT" || err != nil || string(entry.content.identity.body) != "second" || refreshes.Load() != 1 {
		t.Fatalf("revalidated page: status=%q err=%v refreshes=%d", status, err, refreshes.Load())
	}
}

func TestResponseCacheCapacity(t *testing.T) {
	cache := newResponseCache()
	ctx := context.Background()
	for i := range maxCachedPages + 1 {
		_, _, err := cache.get(ctx, ctx, fmt.Sprintf("/products/%d", i), cachePolicy{fresh: time.Minute}, func(context.Context) ([]byte, error) {
			return []byte("product"), nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if len(cache.entries) != maxCachedPages || cache.entries["/products/0"] != nil {
		t.Fatal("cache exceeded capacity or did not evict the oldest route")
	}
}

func TestPageActionsAndOnDemandRevalidation(t *testing.T) {
	app, handler := testApplication(t)
	todos := "/docs/todos"
	product := "/examples/products/1"
	testKey := map[string]string{"X-API-Key": app.config.adminKey}
	admin := "/api/admin/cache/revalidate"

	page := request(t, handler, "GET", todos, "", nil, 200)
	tag := page.Header().Get("ETag")
	if !strings.Contains(page.Body.String(), `action="/docs/todos/_/add"`) || tag == "" || page.Header().Get("Cache-Control") != "no-cache" {
		t.Fatal("page module failed to register form actions and configure cache validation")
	}
	request(t, handler, "GET", todos, "", map[string]string{"If-None-Match": tag}, 304)
	form := map[string]string{"Content-Type": "application/x-www-form-urlencoded"}
	add := request(t, handler, "POST", todos+"/_/add", "text=fresh+note", form, 303)
	if add.Header().Get("Location") != todos {
		t.Fatal("unexpected post-action redirect")
	}
	fresh := request(t, handler, "GET", todos, "", map[string]string{"If-None-Match": tag}, 200)
	if fresh.Header().Get("X-Cache") != "MISS" || !strings.Contains(fresh.Body.String(), "fresh note") {
		t.Fatal("saving a todo did not invalidate and refresh the page")
	}
	var id int64
	if err := app.db.reader.QueryRow("SELECT id FROM todos WHERE text = 'fresh note'").Scan(&id); err != nil {
		t.Fatal(err)
	}
	request(t, handler, "POST", fmt.Sprintf("%s/_/remove?id=%d", todos, id), "", form, 303)
	removed := request(t, handler, "GET", todos, "", nil, 200)
	if removed.Header().Get("X-Cache") != "MISS" || strings.Contains(removed.Body.String(), "fresh note") {
		t.Fatal("removing a todo did not invalidate and refresh the page")
	}
	hxForm := map[string]string{"Content-Type": "application/x-www-form-urlencoded", "HX-Request": "true"}
	request(t, handler, "POST", todos+"/_/add", "text=++", hxForm, 422)

	request(t, handler, "GET", product, "", nil, 200)
	request(t, handler, "GET", "/examples/products/9999999", "", nil, 404)
	request(t, handler, "POST", admin, `{"tag":"products"}`, nil, 401)
	request(t, handler, "POST", admin, `{"tag":"products","path":"/docs/todos"}`, testKey, 422)
	request(t, handler, "POST", admin, `{"path":"/examples/products/1"}`, testKey, 200)
	freshProduct := request(t, handler, "GET", product, "", nil, 200)
	if freshProduct.Header().Get("X-Cache") != "MISS" {
		t.Fatal("explicit path revalidation did not invalidate the product page")
	}
	request(t, handler, "POST", admin, `{"tag":"products"}`, testKey, 200)
	if got := request(t, handler, "GET", product, "", nil, 200).Header().Get("X-Cache"); got != "MISS" {
		t.Fatalf("explicit tag revalidation returned %q", got)
	}
	if got := request(t, handler, "GET", todos, "", nil, 200).Header().Get("X-Cache"); got != "HIT" {
		t.Fatalf("invalidating one tag affected an unrelated route: %q", got)
	}
}

func TestQueryVariantsAndPathInvalidation(t *testing.T) {
	app, handler := testApplication(t)
	const catalog = "/examples/products/catalog"
	const admin = "/api/admin/cache/revalidate"
	headers := map[string]string{"X-API-Key": app.config.adminKey}
	audio := catalog + "?category=SSD"
	mouse := catalog + "?category=%E0%B9%80%E0%B8%A1%E0%B8%B2%E0%B8%AA%E0%B9%8C"
	first := request(t, handler, "GET", audio+"&utm_source=first", "", nil, 200)
	if first.Header().Get("X-Cache") != "MISS" || !strings.Contains(first.Body.String(), ">SSD ") {
		t.Fatalf("unexpected initial variant: %v", first.Header())
	}
	tag := first.Header().Get("ETag")
	hit := request(t, handler, "GET", catalog+"?utm_source=second&category=%53SD", "", map[string]string{"If-None-Match": tag}, 304)
	if hit.Header().Get("X-Cache") != "HIT" {
		t.Fatalf("equivalent queries missed cache: %v", hit.Header())
	}
	other := request(t, handler, "GET", mouse, "", nil, 200)
	if other.Header().Get("X-Cache") != "MISS" || other.Header().Get("ETag") == tag ||
		!strings.Contains(other.Body.String(), ">เมาส์ ") || strings.Contains(other.Body.String(), ">SSD ") {
		t.Fatal("different query values shared a cache entry")
	}
	bad := request(t, handler, "GET", catalog+"?category=%ZZ", "", nil, 400)
	if bad.Header().Get("X-Cache") != "" || bad.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("invalid query entered the response cache")
	}
	long := request(t, handler, "GET", catalog+"?category="+strings.Repeat("x", maxCacheKeyBytes), "", nil, 200)
	if long.Header().Get("X-Cache") != "" || long.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("oversized query entered the response cache")
	}
	product := request(t, handler, "GET", "/examples/products/1", "", nil, 200)
	cleared := request(t, handler, "POST", admin, `{"path":"/examples/products/catalog"}`, headers, 200)
	if !strings.Contains(cleared.Body.String(), `"removed":2`) {
		t.Fatalf("path did not invalidate both variants: %s", cleared.Body)
	}
	if hit := request(t, handler, "GET", "/examples/products/1", "", nil, 200); hit.Header().Get("X-Cache") != "HIT" || hit.Header().Get("ETag") != product.Header().Get("ETag") {
		t.Fatal("path invalidation removed an unrelated product")
	}
	for _, variant := range []string{audio, mouse} {
		if got := request(t, handler, "GET", variant, "", nil, 200).Header().Get("X-Cache"); got != "MISS" {
			t.Fatalf("path invalidation left variant %q behind: %q", variant, got)
		}
	}
	request(t, handler, "POST", admin, `{"tag":"products"}`, headers, 200)
	for _, variant := range []string{audio, mouse} {
		if got := request(t, handler, "GET", variant, "", nil, 200).Header().Get("X-Cache"); got != "MISS" {
			t.Fatalf("tag invalidation left variant %q behind: %q", variant, got)
		}
	}
}
