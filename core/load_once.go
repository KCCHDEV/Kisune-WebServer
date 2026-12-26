package core

import (
	"context"
	"reflect"
	"sync"
)

type readScopeKey struct{}
type readScope struct {
	mu      sync.Mutex
	entries map[readKey]any
}
type readKey struct {
	name   string
	result reflect.Type
}
type pendingRead[T any] struct {
	done       chan struct{}
	value      T
	err        error
	panicValue any
}

func withReadScope(ctx context.Context) context.Context {
	return context.WithValue(ctx, readScopeKey{}, &readScope{})
}

// LoadOnce shares a successful read within one page render. Include all
// inputs in key and treat the returned value as immutable. Concurrent callers
// share failures too, but later calls can retry. Outside a loader's render
// context, LoadOnce calls read directly. Do not recursively load the same key.
func LoadOnce[T any](ctx context.Context, key string, read func(context.Context) (T, error)) (T, error) {
	var zero T
	if err := ctx.Err(); err != nil {
		return zero, err
	}
	scope, _ := ctx.Value(readScopeKey{}).(*readScope)
	if scope == nil {
		return read(ctx)
	}
	id := readKey{key, reflect.TypeFor[T]()}
	scope.mu.Lock()
	if existing, ok := scope.entries[id]; ok {
		scope.mu.Unlock()
		entry := existing.(*pendingRead[T])
		select {
		case <-ctx.Done():
			return zero, ctx.Err()
		case <-entry.done:
			if entry.panicValue != nil {
				panic(entry.panicValue)
			}
			return entry.value, entry.err
		}
	}
	if scope.entries == nil {
		scope.entries = make(map[readKey]any)
	}
	entry := &pendingRead[T]{done: make(chan struct{})}
	scope.entries[id] = entry
	scope.mu.Unlock()

	defer func() {
		entry.panicValue = recover()
		if entry.err != nil || entry.panicValue != nil {
			scope.mu.Lock()
			delete(scope.entries, id)
			scope.mu.Unlock()
		}
		close(entry.done)
		if entry.panicValue != nil {
			panic(entry.panicValue)
		}
	}()
	entry.value, entry.err = read(ctx)
	return entry.value, entry.err
}
