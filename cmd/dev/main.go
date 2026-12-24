// Command dev rebuilds Kitsune and reloads open browser tabs after a successful build.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"maps"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
)

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	host := flag.String("host", env("HOST", "127.0.0.1"), "address to listen on")
	port := flag.String("port", env("PORT", "3000"), "port to listen on; 0 selects a free port")
	poll := flag.Duration("poll", 150*time.Millisecond, "interval between source scans")
	flag.Parse()
	if flag.NArg() != 0 || *poll <= 0 {
		log.Fatal("usage: dev [-host HOST] [-port PORT] [-poll INTERVAL]")
	}
	if err := run(ctx, *host, *port, *poll); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, host, port string, poll time.Duration) error {
	if _, err := os.Stat("go.mod"); err != nil {
		return errors.New("run go run ./cmd/dev from the Kitsune project directory")
	}
	scratch, err := os.MkdirTemp("", "kitsune-dev-*")
	if err != nil {
		return err
	}
	defer os.Remove(scratch)
	public, err := os.OpenRoot("public")
	if err != nil {
		return err
	}
	defer public.Close()
	p := newPreview(public)
	listener, err := net.Listen("tcp", net.JoinHostPort(host, port))
	if err != nil {
		return err
	}
	defer listener.Close()

	mux := http.NewServeMux()
	p.routes(mux)
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	defer server.Close()
	serverDone := make(chan error, 1)
	go func() { serverDone <- server.Serve(listener) }()
	log.Printf("Kitsune dev listening on http://%s", listener.Addr())

	var running *worker
	defer func() {
		if running != nil {
			running.stop()
		}
	}()
	var last, pending, generated map[string]fileStamp
	var changedAt time.Time
	ticker := time.NewTicker(poll)
	defer ticker.Stop()
	buildNumber := 0
	forceBuild := false
	for {
		files, err := sourceSnapshot()
		if err != nil {
			log.Printf("watch files: %v", err)
		} else {
			if !maps.Equal(files, pending) {
				pending = files
				changedAt = time.Now()
			}
			if forceBuild || (!maps.Equal(files, last) && (last == nil || time.Since(changedAt) >= 125*time.Millisecond)) {
				forced := forceBuild
				forceBuild = false
				changes := changedFiles(last, files)
				last = files
				if !forced && running != nil && stylesOnly(changes, files) {
					p.stylesChanged(changes)
					log.Printf("CSS updated: %s", strings.Join(changes, ", "))
				} else {
					buildNumber++
					started := time.Now()
					p.buildStarted(buildNumber, changes)
					path := filepath.Join(scratch, fmt.Sprintf("kitsune-%d%s", buildNumber, executableSuffix()))
					revision := strconv.FormatInt(started.UnixNano(), 10)
					output := &buildLog{}
					templates := maps.Clone(files)
					maps.DeleteFunc(templates, func(name string, _ fileStamp) bool {
						return !strings.HasSuffix(name, ".templ") &&
							!(strings.HasSuffix(name, ".html") && (strings.HasPrefix(name, "src/pages/") || strings.HasPrefix(name, "templates/routes/"))) &&
							!strings.HasPrefix(name, "cmd/routes/") && !strings.HasPrefix(name, "internal/routegen/") &&
							!strings.HasPrefix(name, "internal/routetree/") && name != "go.mod" && name != "main.go"
					})
					if forced || !maps.Equal(templates, generated) {
						if err = generateViews(ctx, output); err == nil {
							generated = templates
						}
					}
					var next *worker
					if err == nil {
						next, err = buildAndStart(ctx, path, revision, output)
					}
					if err != nil {
						if ctx.Err() == nil {
							p.buildFailed(started, output.report(err))
							log.Printf("build failed: %v", err)
						}
					} else {
						previous := running
						running = next
						proxy := p.proxyTo(next.address)
						p.buildReady(proxy, revision, started)
						log.Printf("build %d ready in %s", buildNumber, time.Since(started).Round(time.Millisecond))
						if previous != nil {
							previous.stop()
						}
					}
				}
			}
		}
		select {
		case <-ctx.Done():
			return nil
		case err := <-serverDone:
			return err
		case <-p.rebuild:
			forceBuild = true
		case <-ticker.C:
		}
	}
}

func executableSuffix() string {
	if runtime.GOOS == "windows" {
		return ".exe"
	}
	return ""
}

type worker struct {
	cmd     *exec.Cmd
	address *url.URL
	stdin   io.WriteCloser
	done    chan struct{}
}

func generateViews(ctx context.Context, output *buildLog) error {
	goPath := filepath.Join(runtime.GOROOT(), "bin", "go"+executableSuffix())
	generate := exec.CommandContext(ctx, goPath, "generate", ".")
	generate.Stdout = io.MultiWriter(os.Stdout, output)
	generate.Stderr = io.MultiWriter(os.Stderr, output)
	return generate.Run()
}

func buildAndStart(ctx context.Context, path, revision string, output *buildLog) (*worker, error) {
	goPath := filepath.Join(runtime.GOROOT(), "bin", "go"+executableSuffix())
	build := exec.CommandContext(ctx, goPath, "build", "-o", path, ".")
	build.Stdout = io.MultiWriter(os.Stdout, output)
	build.Stderr = io.MultiWriter(os.Stderr, output)
	if err := build.Run(); err != nil {
		return nil, err
	}
	cmd := exec.Command(path)
	cmd.Env = append(os.Environ(), "HOST=127.0.0.1", "PORT=0", "NODE_ENV=development", "KITSUNE_DEV_RELOAD="+revision)
	cmd.Stderr = io.MultiWriter(os.Stderr, output)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		os.Remove(path)
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		stdin.Close()
		os.Remove(path)
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		stdin.Close()
		stdout.Close()
		os.Remove(path)
		return nil, err
	}
	w := &worker{cmd: cmd, stdin: stdin, done: make(chan struct{})}
	line := make(chan string, 1)
	readDone := make(chan struct{})
	go func() {
		defer close(readDone)
		reader := bufio.NewReader(stdout)
		address, _ := reader.ReadString('\n')
		line <- strings.TrimSpace(address)
		_, _ = io.Copy(os.Stdout, reader)
	}()
	go func() {
		// Wait after the startup reader consumes the address sent by Kitsune.
		<-readDone
		_ = cmd.Wait()
		_ = os.Remove(path)
		close(w.done)
	}()
	startup, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	select {
	case address := <-line:
		host, port, err := net.SplitHostPort(address)
		if err == nil && host == "127.0.0.1" && port != "0" {
			w.address = &url.URL{Scheme: "http", Host: address}
			output.stop()
			return w, nil
		}
		w.stop()
		return nil, errors.New("Kitsune exited before advertising its port")
	case <-startup.Done():
		w.stop()
		return nil, startup.Err()
	}
}

func (w *worker) stop() {
	_ = w.stdin.Close()
	timer := time.NewTimer(3 * time.Second)
	defer timer.Stop()
	select {
	case <-w.done:
	case <-timer.C:
		_ = w.cmd.Process.Kill()
		<-w.done
	}
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
