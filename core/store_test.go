package core

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"
)

func TestSQLiteReadSnapshotDuringWrite(t *testing.T) {
	db, err := openDatabase(filepath.Join(t.TempDir(), "snapshot.sqlite"), 4, true)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var before int
	const priceQuery = "SELECT price FROM products WHERE id = 42"
	if err := db.reader.QueryRowContext(ctx, priceQuery).Scan(&before); err != nil {
		t.Fatal(err)
	}
	tx, err := db.writer.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "UPDATE products SET price = price + 1 WHERE id = 42"); err != nil {
		t.Fatal(err)
	}
	var during int
	if err := db.reader.QueryRowContext(ctx, priceQuery).Scan(&during); err != nil || during != before {
		t.Fatalf("read during write: got %d, want %d, err %v", during, before, err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	var after int
	if err := db.reader.QueryRowContext(ctx, priceQuery).Scan(&after); err != nil || after != before+1 {
		t.Fatalf("read after commit: got %d, want %d, err %v", after, before+1, err)
	}
}

func TestSQLiteSettingsApplyToEveryReader(t *testing.T) {
	db, err := openDatabase(filepath.Join(t.TempDir(), "settings.sqlite"), 4, true)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var held []*sql.Conn
	defer func() {
		for _, conn := range held {
			_ = conn.Close()
		}
	}()
	for range 4 {
		conn, err := db.reader.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		held = append(held, conn)
		for pragma, expected := range map[string]int{"query_only": 1, "foreign_keys": 1, "busy_timeout": 5000} {
			var value int
			if err := conn.QueryRowContext(ctx, "PRAGMA "+pragma).Scan(&value); err != nil || value != expected {
				t.Fatalf("PRAGMA %s: got %d, want %d, err %v", pragma, value, expected, err)
			}
		}
	}
	if _, err := held[0].ExecContext(ctx, "DELETE FROM products WHERE id = 42"); err == nil {
		t.Fatal("reader accepted a write")
	}
}

func TestSQLiteMemoryKeepsSingleHandle(t *testing.T) {
	for _, name := range []string{":memory:", "file:kitsune-memory?mode=memory&cache=shared"} {
		db, err := openDatabase(name, 4, true)
		if err != nil {
			t.Fatal(err)
		}
		if db.reader != db.writer {
			db.Close()
			t.Fatalf("%s should use one shared handle", name)
		}
		var count int
		err = db.reader.QueryRow("SELECT count(*) FROM products").Scan(&count)
		db.Close()
		if err != nil || count != productCount {
			t.Fatalf("%s: found %d products, err %v", name, count, err)
		}
	}
}
