package core

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"time"

	"modernc.org/sqlite"

	"github.com/KCCHDEV/Kisune-WebServer/internal/exampledata"
)

type user struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Email   string `json:"email"`
	Created string `json:"created_at"`
}

type product = exampledata.Product

const productCount = 10000

type database struct {
	reader, writer *sql.DB
}

func (db *database) Close() error {
	if db.reader == db.writer {
		return db.writer.Close()
	}
	return errors.Join(db.reader.Close(), db.writer.Close())
}

type sqliteConnector struct {
	file      string
	queryOnly bool
}

var sqliteDriver = &sqlite.Driver{}

func (c sqliteConnector) Driver() driver.Driver { return sqliteDriver }

func (c sqliteConnector) Connect(ctx context.Context) (driver.Conn, error) {
	conn, err := c.Driver().Open(c.file)
	if err != nil {
		return nil, err
	}
	pragmas := "PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;"
	if c.queryOnly {
		pragmas += " PRAGMA query_only = ON;"
	}
	if _, err := conn.(driver.ExecerContext).ExecContext(ctx, pragmas, nil); err != nil {
		conn.Close()
		return nil, err
	}
	return conn, nil
}

func openDatabase(file string, readers int, seedExamples bool) (*database, error) {
	writer := sql.OpenDB(sqliteConnector{file: file})
	writer.SetMaxOpenConns(1)
	writer.SetMaxIdleConns(1)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var journal string
	if err := writer.QueryRowContext(ctx, "PRAGMA journal_mode = WAL").Scan(&journal); err != nil {
		writer.Close()
		return nil, fmt.Errorf("configure SQLite journal: %w", err)
	}
	if err := initializeDatabase(ctx, writer, seedExamples); err != nil {
		writer.Close()
		return nil, fmt.Errorf("initialize SQLite: %w", err)
	}
	// An in-memory or temporary database is local to its connection.
	if journal != "wal" || readers == 0 {
		return &database{reader: writer, writer: writer}, nil
	}
	reader := sql.OpenDB(sqliteConnector{file: file, queryOnly: true})
	reader.SetMaxOpenConns(readers)
	reader.SetMaxIdleConns(readers)
	if err := reader.PingContext(ctx); err != nil {
		reader.Close()
		writer.Close()
		return nil, fmt.Errorf("initialize SQLite readers: %w", err)
	}
	return &database{reader: reader, writer: writer}, nil
}

func initializeDatabase(ctx context.Context, db *sql.DB, seedExamples bool) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS users (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			email TEXT NOT NULL UNIQUE,
			created_at TEXT NOT NULL DEFAULT (datetime('now'))
		);
		CREATE TABLE IF NOT EXISTS products (
			id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS go_sessions (
			token TEXT PRIMARY KEY, name TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS go_sessions_expiry ON go_sessions (expires);
		CREATE TABLE IF NOT EXISTS todos (
			id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS kitsune_migrations (name TEXT PRIMARY KEY);
		CREATE TABLE IF NOT EXISTS jobs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			payload TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'pending',
			run_at INTEGER NOT NULL,
			attempts INTEGER NOT NULL DEFAULT 0,
			max_attempts INTEGER NOT NULL DEFAULT 3,
			last_error TEXT,
			unique_key TEXT UNIQUE,
			locked_at INTEGER,
			created_at INTEGER NOT NULL,
			finished_at INTEGER
		);
		CREATE INDEX IF NOT EXISTS jobs_ready ON jobs (status, run_at);
		DELETE FROM go_sessions WHERE expires <= unixepoch();
	`); err != nil {
		return err
	}
	if !seedExamples {
		return tx.Commit()
	}
	result, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO kitsune_migrations VALUES ('go-initial-seed')")
	if err != nil {
		return err
	}
	needed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if needed == 1 {
		if err := seedDatabase(ctx, tx); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func seedDatabase(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO users (name, email)
		SELECT 'สมชาย ใจดี', 'somchai@example.com' WHERE NOT EXISTS (SELECT 1 FROM users);
		INSERT INTO users (name, email)
		SELECT 'Kitsune', 'kitsune@example.com' WHERE changes() = 1;
		INSERT INTO todos (text) VALUES ('ลองเพิ่มรายการ');
	`); err != nil {
		return err
	}
	var products int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM products").Scan(&products); err != nil {
		return err
	}
	if products > 0 {
		return nil
	}
	categories := []string{"คีย์บอร์ด", "เมาส์", "จอ", "หูฟัง", "ลำโพง", "SSD", "การ์ดจอ", "เก้าอี้", "โต๊ะ", "ไมโครโฟน"}
	models := []string{"Pro", "Max", "Mini", "Ultra", "Lite", "RGB", "Wireless", "X", "S", "Plus"}
	insert, err := tx.PrepareContext(ctx, "INSERT INTO products VALUES (?, ?, ?, ?)")
	if err != nil {
		return err
	}
	defer insert.Close()
	for id := 1; id <= productCount; id++ {
		category := categories[id%len(categories)]
		name := fmt.Sprintf("%s %s %d", category, models[id/len(categories)%len(models)], 1000+id%900)
		if _, err := insert.ExecContext(ctx, id, name, category, 990+id*7919%49000); err != nil {
			return err
		}
	}
	return nil
}

type scanner interface {
	Scan(...any) error
}

func scanUser(row scanner) (user, error) {
	var u user
	err := row.Scan(&u.ID, &u.Name, &u.Email, &u.Created)
	return u, err
}

func scanProduct(row scanner) (product, error) {
	var p product
	err := row.Scan(&p.ID, &p.Name, &p.Category, &p.Price)
	return p, err
}

func queryList[T any](ctx context.Context, db *sql.DB, scan func(scanner) (T, error), query string, args ...any) ([]T, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := make([]T, 0)
	for rows.Next() {
		item, err := scan(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, item)
	}
	return list, rows.Err()
}
