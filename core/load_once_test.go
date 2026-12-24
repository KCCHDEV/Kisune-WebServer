package core

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/a-h/templ"
)

func TestLoadOnceRenderScope(t *testing.T) {
	calls := 0
	read := func(context.Context) (int, error) { calls++; return calls, nil }
	module := PageModule{Load: func(ctx context.Context, _ PageRequest) (any, error) {
		return LoadOnce(ctx, "item", read)
	}}
	route := routeTemplate{site: &site{}, component: TemplPage{Render: func(v PageView) templ.Component {
		return templ.ComponentFunc(func(ctx context.Context, _ io.Writer) error {
			value, err := LoadOnce(ctx, "item", read)
			if err != nil || value != v.Data {
				t.Fatalf("loader=%v render=%v err=%v", v.Data, value, err)
			}
			return nil
		})
	}}}
	for i := 1; i <= 2; i++ {
		if _, err := route.renderPage(t.Context(), PageView{}, module); err != nil || calls != i {
			t.Fatalf("render %d: calls=%d err=%v", i, calls, err)
		}
	}
}

func TestLoadOnceConcurrent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx := withReadScope(t.Context())
		release := make(chan struct{})
		var calls atomic.Int32
		read := func(context.Context) (int, error) { calls.Add(1); <-release; return 42, nil }
		for range 8 {
			go func() {
				value, err := LoadOnce(ctx, "item", read)
				if err != nil || value != 42 {
					t.Errorf("got %d, %v", value, err)
				}
			}()
		}
		synctest.Wait()
		child, cancel := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() { _, err := LoadOnce(child, "item", read); done <- err }()
		synctest.Wait()
		cancel()
		if err := <-done; err != context.Canceled {
			t.Errorf("waiter: %v", err)
		}
		close(release)
		synctest.Wait()
		if calls.Load() != 1 {
			t.Errorf("reads=%d", calls.Load())
		}
	})
}

func TestLoadOnceRetryAndKeys(t *testing.T) {
	ctx := withReadScope(t.Context())
	if _, err := LoadOnce(ctx, "x", func(context.Context) (int, error) { return 0, io.EOF }); err != io.EOF {
		t.Fatal(err)
	}
	func() {
		defer func() {
			if recover() != "failed" {
				t.Error("lost panic")
			}
		}()
		LoadOnce(ctx, "x", func(context.Context) (int, error) { panic("failed") })
	}()
	calls := 0
	read := func(context.Context) (int, error) { calls++; return calls, nil }
	for i, key := range []string{"x", "y"} {
		if v, err := LoadOnce(ctx, key, read); err != nil || v != i+1 {
			t.Fatalf("%s: %v %v", key, v, err)
		}
	}
	if v, err := LoadOnce(ctx, "x", func(context.Context) (string, error) { return "ok", nil }); err != nil || v != "ok" {
		t.Fatal(v, err)
	}
}

// Each parallel iteration models one loader invocation with one or three
// consumers of the same product. Timings include waiting for a SQLite reader.
func BenchmarkLoaderReads(b *testing.B) {
	db, err := openDatabase(filepath.Join(b.TempDir(), "reads.sqlite"), 4, true)
	if err != nil {
		b.Fatal(err)
	}
	defer db.Close()
	for _, reads := range []int{1, 3} {
		for _, mode := range []string{"direct", "shared", "cached"} {
			b.Run(fmt.Sprintf("%d/%s", reads, mode), func(b *testing.B) {
				var cache DataCache
				policy := DataPolicy{TTL: time.Minute, Tags: []string{"products"}}
				var queries atomic.Int64
				var mu sync.Mutex
				var samples []time.Duration
				b.ReportAllocs()
				b.ResetTimer()
				b.RunParallel(func(pb *testing.PB) {
					var local []time.Duration
					fetch := func(ctx context.Context) (product, error) {
						queries.Add(1)
						return scanProduct(db.reader.QueryRowContext(ctx, "SELECT id,name,category,price FROM products WHERE id=?", 42))
					}
					for pb.Next() {
						start := time.Now()
						ctx := context.Background()
						if mode == "shared" {
							ctx = withReadScope(ctx)
						}
						for range reads {
							var err error
							if mode == "shared" {
								_, err = LoadOnce(ctx, "product:42", fetch)
							} else if mode == "cached" {
								_, err = LoadCached(ctx, &cache, "product:42", policy, fetch)
							} else {
								_, err = fetch(ctx)
							}
							if err != nil {
								b.Error(err)
								return
							}
						}
						local = append(local, time.Since(start))
					}
					mu.Lock()
					samples = append(samples, local...)
					mu.Unlock()
				})
				b.StopTimer()
				if b.Failed() {
					return
				}
				slices.Sort(samples)
				// Fast hits can fall below the system timer's resolution.
				if p95 := samples[(len(samples)*95-1)/100]; p95 > 0 {
					b.ReportMetric(float64(p95.Nanoseconds())/1000, "us/p95")
				}
				b.ReportMetric(float64(queries.Load())/float64(b.N), "queries/op")
			})
		}
	}
}
