package core

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"
)

// Run serves a project or exports its prerendered routes.
func Run(ctx context.Context, args []string, project Project) error {
	site, err := newSite(project)
	if err != nil {
		return err
	}
	if len(args) > 0 {
		if len(args) != 2 || args[0] != "export" {
			return errors.New("usage: kitsune [export <new-directory>]")
		}
		return site.exportSite(ctx, args[1])
	}
	return site.run(ctx)
}

func (site *site) run(ctx context.Context) error {
	config, err := loadConfig()
	if err != nil {
		return err
	}
	db, err := openDatabase(config.dbFile, config.dbReaders, site.project.Examples)
	if err != nil {
		return err
	}
	defer db.Close()

	ctx, stop := context.WithCancel(ctx)
	defer stop()
	app := newApplication(ctx, site, db, config)
	defer app.close()
	handler, err := app.handler()
	if err != nil {
		return err
	}

	server := &http.Server{
		Addr:              net.JoinHostPort(config.host, config.port),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	listener, err := net.Listen("tcp", server.Addr)
	if err != nil {
		return err
	}
	log.Printf("Kitsune listening on %s", listener.Addr())
	if site.liveReloadRevision != "" {
		fmt.Println(listener.Addr())
		go func() {
			_, _ = io.Copy(io.Discard, os.Stdin)
			stop()
		}()
	}
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		app.draining.Store(true)
		stop()
		shutdown, cancel := context.WithTimeout(context.Background(), config.shutdownTimeout)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			server.Close()
			return err
		}
		if err := <-done; !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func positiveInt(name string, fallback, max int) (int, error) {
	value, err := strconv.Atoi(env(name, strconv.Itoa(fallback)))
	if err != nil || value < 1 || value > max {
		return 0, errors.New(name + " is out of range")
	}
	return value, nil
}
