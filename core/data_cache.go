package core

import (
	"container/list"
	"context"
	"fmt"
	"reflect"
	"slices"
	"sync"
	"time"
)

// DataPolicy controls the lifetime of a public read. A zero TTL disables caching.
type DataPolicy struct {
	TTL  time.Duration
	Tags []string
}

const maxDataEntries = 256

// DataCache belongs to one application. Its zero value is ready to use.
type DataCache struct {
	mu                             sync.Mutex
	entries                        map[readKey]*dataEntry
	order                          list.List
	hits, misses, waits, evictions uint64
}

type dataEntry struct {
	policy  DataPolicy
	expires time.Time // zero while the read is in flight
	order   *list.Element
	result  any
}

// LoadCached shares a public, immutable result across requests. Use the same
// key only for equivalent reads. A callback must not wait on its own key.
func LoadCached[T any](ctx context.Context, cache *DataCache, key string, policy DataPolicy, read func(context.Context) (T, error)) (T, error) {
	var zero T
	if err := ctx.Err(); err != nil {
		return zero, err
	}
	if policy.TTL == 0 {
		return read(ctx)
	}
	if cache == nil || key == "" || len(key) > maxCacheKeyBytes || policy.TTL < 0 || len(policy.Tags) > 16 {
		return zero, fmt.Errorf("LoadCached: invalid cache, key or policy")
	}
	for _, tag := range policy.Tags {
		if !cacheTag.MatchString(tag) {
			return zero, fmt.Errorf("LoadCached: invalid tag %q", tag)
		}
	}
	id := readKey{key, reflect.TypeFor[T]()}
	cache.mu.Lock()
	if prev := cache.entries[id]; prev != nil {
		if prev.policy.TTL == policy.TTL && slices.Equal(prev.policy.Tags, policy.Tags) && (prev.expires.IsZero() || time.Now().Before(prev.expires)) {
			result := prev.result.(*pendingRead[T])
			if !prev.expires.IsZero() {
				cache.hits++
				cache.order.MoveToBack(prev.order)
				cache.mu.Unlock()
				return result.value, nil
			}
			cache.waits++
			cache.mu.Unlock()
			select {
			case <-ctx.Done():
				return zero, ctx.Err()
			case <-result.done:
				return result.value, result.err
			}
		}
		cache.remove(id)
	}
	cache.misses++
	if cache.entries == nil {
		cache.entries = make(map[readKey]*dataEntry)
	}
	if len(cache.entries) >= maxDataEntries {
		oldest := cache.order.Front()
		if oldest == nil {
			// All slots are in flight. Do not block unrelated keys or grow the map.
			cache.mu.Unlock()
			return read(ctx)
		}
		cache.remove(oldest.Value.(readKey))
		cache.evictions++
	}
	result := &pendingRead[T]{done: make(chan struct{})}
	policy.Tags = slices.Clone(policy.Tags)
	entry := &dataEntry{policy: policy, result: result}
	cache.entries[id] = entry
	cache.mu.Unlock()

	defer func() {
		failure := recover()
		if failure != nil {
			result.err = fmt.Errorf("LoadCached: read panicked")
		}
		cache.mu.Lock()
		// Invalidation can detach this entry while its database query runs.
		if cache.entries[id] == entry {
			if result.err != nil {
				cache.remove(id)
			} else {
				entry.expires = time.Now().Add(policy.TTL)
				entry.order = cache.order.PushBack(id)
			}
		}
		close(result.done)
		cache.mu.Unlock()
		if failure != nil {
			panic(failure)
		}
	}()
	result.value, result.err = read(ctx)
	if result.err == nil {
		result.err = ctx.Err()
	}
	return result.value, result.err
}

func (c *DataCache) remove(id readKey) {
	if node := c.entries[id].order; node != nil {
		c.order.Remove(node)
	}
	delete(c.entries, id)
}

// An empty tag clears the entire cache.
func (c *DataCache) invalidate(tag string) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	before := len(c.entries)
	for id, entry := range c.entries {
		if tag == "" || slices.Contains(entry.policy.Tags, tag) {
			c.remove(id)
		}
	}
	return before - len(c.entries)
}

func (c *DataCache) stats() map[string]any {
	c.mu.Lock()
	defer c.mu.Unlock()
	return map[string]any{"size": len(c.entries), "hits": c.hits, "misses": c.misses, "waits": c.waits, "evictions": c.evictions}
}

func (app *application) revalidateTag(tag string) int {
	if tag == "" {
		return 0
	}
	return app.dataCache.invalidate(tag) + app.cache.revalidateTag(tag)
}
