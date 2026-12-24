package core

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"testing"
	"testing/synctest"
	"time"
)

func TestDataCacheTTL(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var c, other DataCache
		calls := 0
		read := func(context.Context) (int, error) { calls++; return calls, nil }
		p := DataPolicy{TTL: time.Second, Tags: []string{"items"}}
		check := func(cache *DataCache, want int) {
			t.Helper()
			if v, err := LoadCached(t.Context(), cache, "x", p, read); v != want || err != nil {
				t.Fatalf("got %d %v, want %d", v, err, want)
			}
		}
		check(&c, 1)
		check(&other, 2)
		time.Sleep(time.Second - time.Nanosecond)
		check(&c, 1)
		time.Sleep(time.Nanosecond)
		check(&c, 3)
		p.Tags[0] = "new"
		check(&c, 4)
		if c.invalidate("items") != 0 || c.invalidate("new") != 1 {
			t.Fatal("wrong tags")
		}
		p.TTL = 0
		check(&c, 5)
		check(&c, 6)
	})
}

func TestDataCacheConcurrentInvalidation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var c DataCache
		p := DataPolicy{TTL: time.Minute, Tags: []string{"items"}}
		release := make(chan struct{})
		read := func(ctx context.Context) (int, error) {
			return LoadCached(ctx, &c, "x", p, func(context.Context) (int, error) { <-release; return 1, nil })
		}
		for range 8 {
			go func() {
				if v, err := read(t.Context()); v != 1 || err != nil {
					t.Error(v, err)
				}
			}()
		}
		synctest.Wait()
		ctx, cancel := context.WithCancel(t.Context())
		done := make(chan error, 1)
		go func() { _, err := read(ctx); done <- err }()
		synctest.Wait()
		cancel()
		if err := <-done; err != context.Canceled {
			t.Fatal(err)
		}
		if c.misses != 1 || c.waits != 8 || c.invalidate("items") != 1 {
			t.Fatal(c.stats())
		}
		v, err := LoadCached(t.Context(), &c, "x", p, func(context.Context) (int, error) { return 2, nil })
		if v != 2 || err != nil {
			t.Fatal(v, err)
		}
		close(release)
		synctest.Wait()
		if v, err := read(t.Context()); v != 2 || err != nil {
			t.Fatal("old read replaced fresh result", v, err)
		}
	})
}

func TestDataCacheBoundAndRetry(t *testing.T) {
	var c DataCache
	p := DataPolicy{TTL: time.Minute}
	if _, err := LoadCached(t.Context(), &c, "0", p, func(context.Context) (int, error) { return 0, io.EOF }); err != io.EOF {
		t.Fatal(err)
	}
	func() {
		defer func() {
			if recover() != "failed" {
				t.Error("lost panic")
			}
		}()
		LoadCached(t.Context(), &c, "0", p, func(context.Context) (int, error) { panic("failed") })
	}()
	calls := 0
	get := func(i int) int {
		v, err := LoadCached(t.Context(), &c, fmt.Sprint(i), p, func(context.Context) (int, error) { calls++; return calls, nil })
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	for i := range maxDataEntries {
		get(i)
	}
	get(0)
	get(maxDataEntries)
	if get(0) != 1 || get(1) != maxDataEntries+2 || len(c.entries) != maxDataEntries {
		t.Fatal(c.stats())
	}
	if v, err := LoadCached(t.Context(), &c, "0", p, func(context.Context) (string, error) { return "ok", nil }); err != nil || v != "ok" {
		t.Fatal(v, err)
	}
}

func TestDataCacheHTTP(t *testing.T) {
	app, h := testApplication(t)
	headers := map[string]string{"X-API-Key": app.config.adminKey}
	stats := func(size, hits, misses int) {
		t.Helper()
		var response struct {
			Data struct{ Size, Hits, Misses int }
		}
		body := request(t, h, "GET", "/api/cache", "", nil, 200).Body.Bytes()
		if err := json.Unmarshal(body, &response); err != nil || response.Data.Size != size || response.Data.Hits != hits || response.Data.Misses != misses {
			t.Fatalf("unexpected stats %s", body)
		}
	}
	stream := func() { request(t, h, "GET", "/examples/stream", "", nil, 200) }
	stream()
	stream()
	stats(1, 1, 1)
	const admin = "/api/admin/cache/revalidate"
	request(t, h, "POST", admin, `{"tag":"products"}`, nil, 401)
	request(t, h, "POST", admin, `{"path":"/examples/stream"}`, headers, 200)
	stats(1, 1, 1)
	request(t, h, "GET", "/examples/products/1", "", nil, 200)
	request(t, h, "POST", admin, `{"tag":"products"}`, headers, 200)
	stats(0, 1, 1)
	if request(t, h, "GET", "/examples/products/1", "", nil, 200).Header().Get("X-Cache") != "MISS" {
		t.Fatal("HTML not invalidated")
	}
	stream()
	stats(1, 1, 2)
	request(t, h, "DELETE", "/api/admin/cache", "", headers, 200)
	stats(0, 1, 2)
}
