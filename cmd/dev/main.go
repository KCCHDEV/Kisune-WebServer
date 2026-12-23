// Command dev rebuilds Kitsune and reloads open browser tabs after a successful build.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"maps"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

func main() {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if err := run(ctx); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	if _, err := os.Stat("go.mod"); err != nil {
		return errors.New("run go run ./cmd/dev from the Kitsune project directory")
	}
	scratch, err := os.MkdirTemp("", "kitsune-dev-*")
	if err != nil {
		return err
	}
	defer os.Remove(scratch)
	p := &preview{changed: make(chan struct{})}
	host := env("HOST", "127.0.0.1")
	port := env("PORT", "3000")
	listener, err := net.Listen("tcp", net.JoinHostPort(host, port))
	if err != nil {
		return err
	}
	defer listener.Close()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /_kitsune/live-reload.js", liveReloadScript)
	mux.HandleFunc("GET /_kitsune/live-reload", p.events)
	mux.HandleFunc("/", p.serve)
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
	var last, generated map[string]fileStamp
	ticker := time.NewTicker(350 * time.Millisecond)
	defer ticker.Stop()
	buildNumber := 0
	for {
		files, err := sourceSnapshot()
		switch {
		case err != nil:
			log.Printf("watch files: %v", err)
		case !maps.Equal(files, last):
			last = files
			buildNumber++
			path := filepath.Join(scratch, fmt.Sprintf("kitsune-%d%s", buildNumber, executableSuffix()))
			revision := strconv.FormatInt(time.Now().UnixNano(), 10)
			templates := maps.Clone(files)
			maps.DeleteFunc(templates, func(name string, _ fileStamp) bool {
				return !strings.HasSuffix(name, ".templ") && name != "go.mod" && name != "main.go"
			})
			if !maps.Equal(templates, generated) {
				if err = generateViews(ctx); err == nil {
					generated = templates
				}
			}
			var next *worker
			if err == nil {
				next, err = buildAndStart(ctx, path, revision)
			}
			if err != nil {
				if ctx.Err() == nil {
					log.Printf("build failed: %v", err)
				}
			} else {
				previous := running
				running = next
				proxy := httputil.NewSingleHostReverseProxy(next.address)
				p.replace(proxy, revision)
				log.Printf("build %d ready", buildNumber)
				if previous != nil {
					previous.stop()
				}
			}
		}
		select {
		case <-ctx.Done():
			return nil
		case err := <-serverDone:
			return err
		case <-ticker.C:
		}
	}
}

type fileStamp struct {
	modified time.Time
	size     int64
}

func sourceSnapshot() (map[string]fileStamp, error) {
	files := make(map[string]fileStamp)
	err := filepath.WalkDir(".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			if path != "." && (strings.HasPrefix(entry.Name(), ".") || entry.Name() == "dist" || entry.Name() == "node_modules") {
				return filepath.SkipDir
			}
			return nil
		}
		name := filepath.ToSlash(path)
		if strings.HasSuffix(name, "_templ.go") {
			return nil
		}
		if strings.HasSuffix(name, "_test.go") {
			return nil
		}
		isGo := strings.HasSuffix(name, ".go")
		isView := strings.HasPrefix(name, "src/pages/") || strings.HasPrefix(name, "src/components/") || strings.HasPrefix(name, "templates/") || strings.HasPrefix(name, "core/views/")
		if !isGo && !isView && name != "go.mod" && name != "go.sum" && !strings.HasPrefix(name, "public/") {
			return nil
		}
		info, err := entry.Info()
		if err == nil {
			files[name] = fileStamp{info.ModTime(), info.Size()}
		}
		return err
	})
	return files, err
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

func generateViews(ctx context.Context) error {
	goPath := filepath.Join(runtime.GOROOT(), "bin", "go"+executableSuffix())
	generate := exec.CommandContext(ctx, goPath, "generate", ".")
	generate.Stdout, generate.Stderr = os.Stdout, os.Stderr
	return generate.Run()
}

func buildAndStart(ctx context.Context, path, revision string) (*worker, error) {
	goPath := filepath.Join(runtime.GOROOT(), "bin", "go"+executableSuffix())
	build := exec.CommandContext(ctx, goPath, "build", "-o", path, ".")
	build.Stdout, build.Stderr = os.Stdout, os.Stderr
	if err := build.Run(); err != nil {
		return nil, err
	}
	cmd := exec.Command(path)
	cmd.Env = append(os.Environ(), "HOST=127.0.0.1", "PORT=0", "NODE_ENV=development", "KITSUNE_DEV_RELOAD="+revision)
	cmd.Stderr = os.Stderr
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
		address, _ := bufio.NewReader(stdout).ReadString('\n')
		line <- strings.TrimSpace(address)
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

type preview struct {
	mu       sync.RWMutex
	proxy    http.Handler
	revision string
	changed  chan struct{}
}

func (p *preview) replace(proxy http.Handler, revision string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.proxy = proxy
	p.revision = revision
	close(p.changed)
	p.changed = make(chan struct{})
}

func (p *preview) serve(w http.ResponseWriter, r *http.Request) {
	p.mu.RLock()
	proxy := p.proxy
	p.mu.RUnlock()
	if proxy == nil {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		fmt.Fprint(w, `<!doctype html><title>Kitsune Dev</title><p>Kitsune is building. Check the terminal for build output.</p><script src="/_kitsune/live-reload.js" defer></script>`)
		return
	}
	proxy.ServeHTTP(w, r)
}

func (p *preview) events(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusOK)
		return
	}
	controller := http.NewResponseController(w)
	heartbeat := time.NewTicker(15 * time.Second)
	defer heartbeat.Stop()
	for {
		p.mu.RLock()
		revision, changed := p.revision, p.changed
		p.mu.RUnlock()
		_ = controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if _, err := fmt.Fprintf(w, "data: %s\n\n", revision); err != nil || controller.Flush() != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-changed:
		case <-heartbeat.C:
		}
	}
}

func liveReloadScript(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	fmt.Fprint(w, `const revision = document.currentScript.dataset.revision || ''
const events = new EventSource('/_kitsune/live-reload')
events.onmessage = ({data}) => {
  if (revision !== data) {
    events.close()
    location.reload()
  }
}`)
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
