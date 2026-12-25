package core

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"
)

// JobHandler runs one queued job.
type JobHandler func(payload json.RawMessage, job JobInfo) error

// JobInfo identifies the job currently running.
type JobInfo struct {
	ID      int64
	Name    string
	Attempt int
}

// DefineOptions controls retries for a job name.
type DefineOptions struct {
	MaxAttempts int
	Concurrency int
	Backoff     func(attempt int) time.Duration
}

// EnqueueOptions controls when a job becomes runnable.
type EnqueueOptions struct {
	Delay       time.Duration
	MaxAttempts int
	UniqueKey   string
}

// JobRow is a stored queue entry.
type JobRow struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	Payload     string  `json:"payload"`
	Status      string  `json:"status"`
	RunAt       int64   `json:"run_at"`
	Attempts    int     `json:"attempts"`
	MaxAttempts int     `json:"max_attempts"`
	LastError   *string `json:"last_error"`
	CreatedAt   int64   `json:"created_at"`
	FinishedAt  *int64  `json:"finished_at"`
}

// JobStats counts jobs by status.
type JobStats struct {
	Pending int `json:"pending"`
	Running int `json:"running"`
	Done    int `json:"done"`
	Failed  int `json:"failed"`
	Total   int `json:"total"`
}

// CronInfo describes a registered schedule.
type CronInfo struct {
	Name string  `json:"name"`
	Expr string  `json:"expr"`
	Next *string `json:"next"`
}

type jobHandler struct {
	fn   JobHandler
	opts DefineOptions
}

type cronJob struct {
	spec CronSpec
	name string
	expr string
}

// CronSpec is a parsed 5-field cron expression.
type CronSpec struct {
	minute, hour, dom, month, dow map[int]struct{}
	domStar, dowStar              bool
}

// JobQueue is a SQLite-backed worker queue with cron enqueue.
type JobQueue struct {
	db          *sql.DB
	mu          sync.Mutex
	handlers    map[string]jobHandler
	crons       []cronJob
	running     map[string]int
	stopped     bool
	lastCronMin int64
	poll        time.Duration
	visibility  time.Duration
	stopCh      chan struct{}
	doneCh      chan struct{}
}

func newJobQueue(db *sql.DB) *JobQueue {
	return &JobQueue{
		db: db, handlers: make(map[string]jobHandler), running: make(map[string]int),
		stopped: true, poll: 500 * time.Millisecond, visibility: time.Minute,
	}
}

// Define registers a handler for a job name.
func (q *JobQueue) Define(name string, fn JobHandler, opts DefineOptions) *JobQueue {
	if opts.MaxAttempts < 1 {
		opts.MaxAttempts = 3
	}
	if opts.Concurrency < 1 {
		opts.Concurrency = 1
	}
	if opts.Backoff == nil {
		opts.Backoff = func(attempt int) time.Duration {
			return time.Duration(1<<attempt) * time.Second
		}
	}
	q.mu.Lock()
	q.handlers[name] = jobHandler{fn: fn, opts: opts}
	q.mu.Unlock()
	return q
}

// Enqueue stores a job. A duplicate unique key returns 0.
func (q *JobQueue) Enqueue(name string, payload any, opts EnqueueOptions) (int64, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return 0, err
	}
	max := opts.MaxAttempts
	if max < 1 {
		q.mu.Lock()
		if handler, ok := q.handlers[name]; ok {
			max = handler.opts.MaxAttempts
		}
		q.mu.Unlock()
		if max < 1 {
			max = 3
		}
	}
	now := time.Now().UnixMilli()
	var unique any
	if opts.UniqueKey != "" {
		unique = opts.UniqueKey
	}
	result, err := q.db.Exec(
		`INSERT OR IGNORE INTO jobs (name, payload, run_at, max_attempts, unique_key, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		name, string(body), now+opts.Delay.Milliseconds(), max, unique, now,
	)
	if err != nil {
		return 0, err
	}
	changed, err := result.RowsAffected()
	if err != nil || changed == 0 {
		return 0, err
	}
	return result.LastInsertId()
}

// Cron registers a 5-field schedule that enqueues name once per matching minute.
func (q *JobQueue) Cron(expr, name string, fn JobHandler, opts DefineOptions) error {
	spec, err := ParseCron(expr)
	if err != nil {
		return err
	}
	q.mu.Lock()
	q.crons = append(q.crons, cronJob{spec: spec, name: name, expr: expr})
	q.mu.Unlock()
	if fn != nil {
		q.Define(name, fn, opts)
	}
	return nil
}

// Tick recovers stuck jobs and runs every ready job that fits concurrency.
func (q *JobQueue) Tick() (int, error) {
	stuck := time.Now().Add(-q.visibility).UnixMilli()
	if _, err := q.db.Exec(`UPDATE jobs SET status = 'pending', locked_at = NULL WHERE status = 'running' AND locked_at < ?`, stuck); err != nil {
		return 0, err
	}
	started := 0
	var pending []JobRow
	attempted := map[int64]struct{}{}
	for {
		job, err := q.claim(attempted)
		if err != nil {
			return started, err
		}
		if job == nil {
			break
		}
		attempted[job.ID] = struct{}{}
		pending = append(pending, *job)
		started++
	}
	var wg sync.WaitGroup
	for _, job := range pending {
		wg.Add(1)
		go func(job JobRow) {
			defer wg.Done()
			q.execute(job)
		}(job)
	}
	wg.Wait()
	return started, nil
}

func (q *JobQueue) claim(skip map[int64]struct{}) (*JobRow, error) {
	q.mu.Lock()
	free := make([]string, 0, len(q.handlers))
	for name, handler := range q.handlers {
		if q.running[name] < handler.opts.Concurrency {
			free = append(free, name)
		}
	}
	q.mu.Unlock()
	if len(free) == 0 {
		return nil, nil
	}
	placeholders := strings.Repeat("?,", len(free))
	args := make([]any, 0, 1+len(free)+len(skip))
	args = append(args, time.Now().UnixMilli())
	for _, name := range free {
		args = append(args, name)
	}
	query := `SELECT id, name, payload, status, run_at, attempts, max_attempts, last_error, created_at, finished_at
		FROM jobs WHERE status = 'pending' AND run_at <= ? AND name IN (` + placeholders[:len(placeholders)-1] + `)`
	if len(skip) > 0 {
		query += ` AND id NOT IN (`
		i := 0
		for id := range skip {
			if i > 0 {
				query += `,`
			}
			query += `?`
			args = append(args, id)
			i++
		}
		query += `)`
	}
	query += ` ORDER BY run_at, id LIMIT 1`
	row := q.db.QueryRow(query, args...)
	job, err := scanJob(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	now := time.Now().UnixMilli()
	result, err := q.db.Exec(`UPDATE jobs SET status = 'running', attempts = attempts + 1, locked_at = ? WHERE id = ? AND status = 'pending'`, now, job.ID)
	if err != nil {
		return nil, err
	}
	changed, err := result.RowsAffected()
	if err != nil || changed == 0 {
		return nil, err
	}
	job.Attempts++
	job.Status = "running"
	q.mu.Lock()
	q.running[job.Name]++
	q.mu.Unlock()
	return &job, nil
}

func (q *JobQueue) execute(job JobRow) {
	q.mu.Lock()
	handler, ok := q.handlers[job.Name]
	q.mu.Unlock()
	defer func() {
		q.mu.Lock()
		q.running[job.Name]--
		q.mu.Unlock()
	}()
	if !ok {
		return
	}
	err := handler.fn(json.RawMessage(job.Payload), JobInfo{ID: job.ID, Name: job.Name, Attempt: job.Attempts})
	now := time.Now().UnixMilli()
	if err == nil {
		_, _ = q.db.Exec(`UPDATE jobs SET status = 'done', finished_at = ?, last_error = NULL WHERE id = ?`, now, job.ID)
		return
	}
	if job.Attempts >= job.MaxAttempts {
		_, _ = q.db.Exec(`UPDATE jobs SET status = 'failed', finished_at = ?, last_error = ? WHERE id = ?`, now, err.Error(), job.ID)
		return
	}
	next := now + handler.opts.Backoff(job.Attempts).Milliseconds()
	_, _ = q.db.Exec(`UPDATE jobs SET status = 'pending', run_at = ?, last_error = ?, locked_at = NULL WHERE id = ?`, next, err.Error(), job.ID)
}

// Start polls the queue and checks cron until Stop.
func (q *JobQueue) Start() {
	q.mu.Lock()
	if !q.stopped {
		q.mu.Unlock()
		return
	}
	q.stopped = false
	q.stopCh = make(chan struct{})
	q.doneCh = make(chan struct{})
	q.mu.Unlock()
	go q.loop()
}

func (q *JobQueue) loop() {
	defer close(q.doneCh)
	ticker := time.NewTicker(q.poll)
	cronTicker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	defer cronTicker.Stop()
	for {
		select {
		case <-q.stopCh:
			return
		case <-ticker.C:
			if _, err := q.Tick(); err != nil {
				log.Printf("jobs tick: %v", err)
			}
		case now := <-cronTicker.C:
			q.CheckCron(now)
		}
	}
}

// CheckCron enqueues matching schedules once per minute.
func (q *JobQueue) CheckCron(now time.Time) int {
	minute := now.Unix() / 60
	q.mu.Lock()
	if minute == q.lastCronMin {
		q.mu.Unlock()
		return 0
	}
	q.lastCronMin = minute
	crons := append([]cronJob(nil), q.crons...)
	q.mu.Unlock()
	enqueued := 0
	for _, cron := range crons {
		if !CronMatches(cron.spec, now) {
			continue
		}
		id, err := q.Enqueue(cron.name, map[string]any{}, EnqueueOptions{UniqueKey: fmt.Sprintf("cron:%s@%d", cron.name, minute)})
		if err == nil && id != 0 {
			enqueued++
		}
	}
	return enqueued
}

// Stop ends polling and waits for in-flight jobs.
func (q *JobQueue) Stop(timeout time.Duration) {
	q.mu.Lock()
	if q.stopped {
		q.mu.Unlock()
		return
	}
	q.stopped = true
	close(q.stopCh)
	done := q.doneCh
	q.mu.Unlock()
	deadline := time.Now().Add(timeout)
	if done != nil {
		timer := time.NewTimer(time.Until(deadline))
		select {
		case <-done:
			timer.Stop()
		case <-timer.C:
		}
	}
	for time.Now().Before(deadline) {
		q.mu.Lock()
		busy := false
		for _, n := range q.running {
			if n > 0 {
				busy = true
				break
			}
		}
		q.mu.Unlock()
		if !busy {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// Stats counts jobs by status.
func (q *JobQueue) Stats() JobStats {
	rows, err := q.db.Query(`SELECT status, COUNT(*) FROM jobs GROUP BY status`)
	if err != nil {
		return JobStats{}
	}
	defer rows.Close()
	var stats JobStats
	for rows.Next() {
		var status string
		var n int
		if err := rows.Scan(&status, &n); err != nil {
			return stats
		}
		switch status {
		case "pending":
			stats.Pending = n
		case "running":
			stats.Running = n
		case "done":
			stats.Done = n
		case "failed":
			stats.Failed = n
		}
		stats.Total += n
	}
	return stats
}

// List returns recent jobs, optionally filtered by status.
func (q *JobQueue) List(status string, limit int) []JobRow {
	if limit < 1 {
		limit = 50
	}
	var (
		rows *sql.Rows
		err  error
	)
	if status != "" {
		rows, err = q.db.Query(`SELECT id, name, payload, status, run_at, attempts, max_attempts, last_error, created_at, finished_at FROM jobs WHERE status = ? ORDER BY id DESC LIMIT ?`, status, limit)
	} else {
		rows, err = q.db.Query(`SELECT id, name, payload, status, run_at, attempts, max_attempts, last_error, created_at, finished_at FROM jobs ORDER BY id DESC LIMIT ?`, limit)
	}
	if err != nil {
		return []JobRow{}
	}
	defer rows.Close()
	list := []JobRow{}
	for rows.Next() {
		job, err := scanJob(rows)
		if err != nil {
			return list
		}
		list = append(list, job)
	}
	return list
}

// Prune deletes finished jobs older than age.
func (q *JobQueue) Prune(age time.Duration) (int64, error) {
	result, err := q.db.Exec(`DELETE FROM jobs WHERE status IN ('done','failed') AND finished_at < ?`, time.Now().Add(-age).UnixMilli())
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

// CronList returns registered schedules and their next run.
func (q *JobQueue) CronList() []CronInfo {
	q.mu.Lock()
	crons := append([]cronJob(nil), q.crons...)
	q.mu.Unlock()
	now := time.Now()
	list := make([]CronInfo, 0, len(crons))
	for _, cron := range crons {
		info := CronInfo{Name: cron.name, Expr: cron.expr}
		if next := NextCron(cron.spec, now); next != nil {
			stamp := next.Format(time.RFC3339)
			info.Next = &stamp
		}
		list = append(list, info)
	}
	return list
}

func scanJob(row scanner) (JobRow, error) {
	var job JobRow
	err := row.Scan(&job.ID, &job.Name, &job.Payload, &job.Status, &job.RunAt, &job.Attempts, &job.MaxAttempts, &job.LastError, &job.CreatedAt, &job.FinishedAt)
	return job, err
}

// ParseCron parses a 5-field expression: minute hour day month weekday.
func ParseCron(expr string) (CronSpec, error) {
	fields := strings.Fields(expr)
	if len(fields) != 5 {
		return CronSpec{}, fmt.Errorf("cron ต้องมี 5 ฟิลด์ ได้ %q", expr)
	}
	minute, err := parseCronField(fields[0], 0, 59)
	if err != nil {
		return CronSpec{}, err
	}
	hour, err := parseCronField(fields[1], 0, 23)
	if err != nil {
		return CronSpec{}, err
	}
	dom, err := parseCronField(fields[2], 1, 31)
	if err != nil {
		return CronSpec{}, err
	}
	month, err := parseCronField(fields[3], 1, 12)
	if err != nil {
		return CronSpec{}, err
	}
	dow, err := parseCronField(fields[4], 0, 7)
	if err != nil {
		return CronSpec{}, err
	}
	if _, sunday := dow[7]; sunday {
		dow[0] = struct{}{}
		delete(dow, 7)
	}
	return CronSpec{minute: minute, hour: hour, dom: dom, month: month, dow: dow, domStar: fields[2] == "*", dowStar: fields[4] == "*"}, nil
}

func parseCronField(src string, min, max int) (map[int]struct{}, error) {
	out := map[int]struct{}{}
	for _, part := range strings.Split(src, ",") {
		rangeText, stepText, hasStep := strings.Cut(part, "/")
		step := 1
		if hasStep {
			n, err := strconv.Atoi(stepText)
			if err != nil || n < 1 {
				return nil, fmt.Errorf("cron: step ไม่ถูกต้อง %q", part)
			}
			step = n
		}
		lo, hi := min, max
		if rangeText != "*" {
			start, end, ranged := strings.Cut(rangeText, "-")
			n, err := strconv.Atoi(start)
			if err != nil {
				return nil, fmt.Errorf("cron: ค่าอยู่นอกช่วง %d-%d %q", min, max, part)
			}
			lo = n
			if ranged {
				n, err = strconv.Atoi(end)
				if err != nil {
					return nil, fmt.Errorf("cron: ค่าอยู่นอกช่วง %d-%d %q", min, max, part)
				}
				hi = n
			} else if hasStep {
				hi = max
			} else {
				hi = lo
			}
		}
		if lo < min || hi > max || lo > hi {
			return nil, fmt.Errorf("cron: ค่าอยู่นอกช่วง %d-%d %q", min, max, part)
		}
		for v := lo; v <= hi; v += step {
			out[v] = struct{}{}
		}
	}
	return out, nil
}

// CronMatches reports whether local time matches the spec.
func CronMatches(spec CronSpec, t time.Time) bool {
	if _, ok := spec.minute[t.Minute()]; !ok {
		return false
	}
	if _, ok := spec.hour[t.Hour()]; !ok {
		return false
	}
	if _, ok := spec.month[int(t.Month())]; !ok {
		return false
	}
	_, domOk := spec.dom[t.Day()]
	_, dowOk := spec.dow[int(t.Weekday())]
	if spec.domStar || spec.dowStar {
		return domOk && dowOk
	}
	return domOk || dowOk
}

// NextCron finds the next matching minute within 366 days.
func NextCron(spec CronSpec, from time.Time) *time.Time {
	t := from.Truncate(time.Minute).Add(time.Minute)
	for i := 0; i < 366*24*60; i++ {
		if CronMatches(spec, t) {
			next := t
			return &next
		}
		t = t.Add(time.Minute)
	}
	return nil
}
