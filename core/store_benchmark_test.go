package core

import (
	"context"
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

func BenchmarkSQLite(b *testing.B) {
	for _, readers := range []int{0, 4} {
		b.Run(fmt.Sprintf("Readers%d", readers), func(b *testing.B) { benchmarkSQLite(b, readers) })
	}
}

func benchmarkSQLite(b *testing.B, readers int) {
	db, err := openDatabase(filepath.Join(b.TempDir(), "benchmark.sqlite"), readers, true)
	if err != nil {
		b.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	b.Run("ParallelProductRead", func(b *testing.B) {
		b.ReportAllocs()
		b.RunParallel(func(pb *testing.PB) {
			for pb.Next() {
				_, err := scanProduct(db.reader.QueryRowContext(ctx, "SELECT id,name,category,price FROM products WHERE id=?", 42))
				if err != nil {
					b.Error(err)
					return
				}
			}
		})
	})
	b.Run("ReadDuringWrite", func(b *testing.B) {
		var readTime time.Duration
		for b.Loop() {
			tx, err := db.writer.BeginTx(ctx, nil)
			if err != nil {
				b.Fatal(err)
			}
			if _, err := tx.ExecContext(ctx, "UPDATE products SET price=price+1 WHERE id=42"); err != nil {
				_ = tx.Rollback()
				b.Fatal(err)
			}
			// Model a write that remains open for 5 ms after changing the row.
			rolledBack := make(chan struct{})
			timer := time.AfterFunc(5*time.Millisecond, func() {
				_ = tx.Rollback()
				close(rolledBack)
			})
			start := time.Now()
			_, err = scanProduct(db.reader.QueryRowContext(ctx, "SELECT id,name,category,price FROM products WHERE id=?", 42))
			readTime += time.Since(start)
			if timer.Stop() {
				_ = tx.Rollback()
			} else {
				<-rolledBack
			}
			if err != nil {
				b.Fatal(err)
			}
		}
		b.ReportMetric(float64(readTime.Nanoseconds())/float64(b.N), "ns/read")
	})
}
