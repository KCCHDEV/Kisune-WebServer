package core

import (
	"encoding/json"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func testQueue(t *testing.T) *JobQueue {
	t.Helper()
	db, err := openDatabase(filepath.Join(t.TempDir(), "jobs.sqlite"), 0, false)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return newJobQueue(db.writer)
}

func TestCronParseAndMatch(t *testing.T) {
	spec, err := ParseCron("0 3 * * *")
	if err != nil {
		t.Fatal(err)
	}
	at := time.Date(2026, 12, 25, 3, 0, 0, 0, time.Local)
	if !CronMatches(spec, at) {
		t.Fatal("03:00 should match")
	}
	if CronMatches(spec, at.Add(time.Minute)) {
		t.Fatal("03:01 should not match")
	}
	next := NextCron(spec, at)
	if next == nil || next.Hour() != 3 || next.Minute() != 0 || !next.After(at) {
		t.Fatalf("next = %v", next)
	}
	if _, err := ParseCron("bad"); err == nil {
		t.Fatal("invalid cron was accepted")
	}
}

func TestJobQueueRunsRetriesAndUniques(t *testing.T) {
	queue := testQueue(t)
	var ran atomic.Int32
	queue.Define("echo", func(payload json.RawMessage, job JobInfo) error {
		ran.Add(1)
		return nil
	}, DefineOptions{})
	id, err := queue.Enqueue("echo", map[string]string{"ok": "1"}, EnqueueOptions{UniqueKey: "once"})
	if err != nil || id == 0 {
		t.Fatalf("enqueue: %d %v", id, err)
	}
	dup, err := queue.Enqueue("echo", map[string]string{"ok": "1"}, EnqueueOptions{UniqueKey: "once"})
	if err != nil || dup != 0 {
		t.Fatalf("duplicate unique key = %d %v", dup, err)
	}
	n, err := queue.Tick()
	if err != nil || n != 1 || ran.Load() != 1 {
		t.Fatalf("tick = %d ran=%d err=%v", n, ran.Load(), err)
	}
	if stats := queue.Stats(); stats.Done != 1 {
		t.Fatalf("stats = %+v", stats)
	}

	var attempts atomic.Int32
	queue.Define("flaky", func(payload json.RawMessage, job JobInfo) error {
		if attempts.Add(1) < 2 {
			return errString("try again")
		}
		return nil
	}, DefineOptions{MaxAttempts: 3, Backoff: func(int) time.Duration { return 0 }})
	if _, err := queue.Enqueue("flaky", map[string]any{}, EnqueueOptions{}); err != nil {
		t.Fatal(err)
	}
	if _, err := queue.Tick(); err != nil {
		t.Fatal(err)
	}
	if _, err := queue.Tick(); err != nil {
		t.Fatal(err)
	}
	if attempts.Load() != 2 {
		t.Fatalf("attempts = %d", attempts.Load())
	}
}

func TestCronEnqueueOncePerMinute(t *testing.T) {
	queue := testQueue(t)
	queue.Define("nightly", func(json.RawMessage, JobInfo) error { return nil }, DefineOptions{})
	if err := queue.Cron("* * * * *", "nightly", nil, DefineOptions{}); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 25, 12, 0, 10, 0, time.Local)
	if n := queue.CheckCron(now); n != 1 {
		t.Fatalf("first cron = %d", n)
	}
	if n := queue.CheckCron(now.Add(10 * time.Second)); n != 0 {
		t.Fatalf("same minute cron = %d", n)
	}
}

type errString string

func (e errString) Error() string { return string(e) }
