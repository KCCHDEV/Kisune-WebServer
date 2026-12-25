package core

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (app *application) wrapHTTP(mux *http.ServeMux, csrf *http.CrossOriginProtection, rules RoutingRules) http.Handler {
	hasRules := !rules.Empty()
	protected := csrf.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hasRules {
			r = rules.Apply(w, r)
			if r == nil {
				return
			}
		}
		w.(*responseWriter).request = r
		mux.ServeHTTP(w, r)
	}))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		response := &responseWriter{ResponseWriter: w, site: app.site}
		if app.config.serverTiming {
			response.started = time.Now()
		}
		if app.config.metrics {
			app.requests.Add(1)
		}
		app.inflight.Add(1)
		defer app.inflight.Add(-1)
		id := requestID(r)
		w.Header().Set("X-Request-Id", id)
		if app.config.logRequests {
			defer func() { log.Printf("%s %s %s", r.Method, r.URL.Path, id) }()
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		if app.draining.Load() && r.URL.Path != "/healthz" && r.URL.Path != "/readyz" {
			app.writeError(response, r, 503, "Service Unavailable")
			return
		}
		if r.Body != nil && r.Body != http.NoBody {
			r.Body = http.MaxBytesReader(w, r.Body, app.config.maxBody)
		}
		if app.applyCORS(response, r) {
			return
		}
		if app.limitRequest(response, r) {
			return
		}
		protected.ServeHTTP(response, r)
	})
}

func requestID(r *http.Request) string {
	if id := strings.TrimSpace(r.Header.Get("X-Request-Id")); id != "" && len(id) <= 128 {
		return id
	}
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(raw[:])
}

func (app *application) clientIP(r *http.Request) string {
	if app.config.trustProxy {
		if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
			ip, _, _ := strings.Cut(forwarded, ",")
			if ip = strings.TrimSpace(ip); ip != "" {
				return ip
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

type responseWriter struct {
	http.ResponseWriter
	site     *site
	request  *http.Request
	started  time.Time
	wrote    bool
	replaced bool
}

func (w *responseWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *responseWriter) WriteHeader(status int) {
	if !w.wrote && status == http.StatusNotFound && w.request != nil && w.request.Pattern == "" {
		// ServeMux supplies an empty pattern for its own 404. Preserve the
		// application's error page while keeping one lookup on matched routes.
		r := w.request
		w.request = nil
		w.site.writeError(w, r, status, "Not Found")
		w.replaced = true
		return
	}
	if !w.wrote && !w.started.IsZero() {
		var timing [40]byte
		value := append(timing[:0], "app;dur="...)
		value = strconv.AppendFloat(value, float64(time.Since(w.started))/float64(time.Millisecond), 'f', 3, 64)
		w.Header().Set("Server-Timing", string(value))
	}
	w.wrote = true
	w.ResponseWriter.WriteHeader(status)
}

func (w *responseWriter) Write(data []byte) (int, error) {
	if w.replaced {
		return len(data), nil
	}
	if !w.wrote {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(data)
}

func (w *responseWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	return http.NewResponseController(w.ResponseWriter).Hijack()
}

func (app *application) applyCORS(w http.ResponseWriter, r *http.Request) bool {
	if !strings.HasPrefix(r.URL.Path, "/api/") || len(app.config.corsOrigins) == 0 {
		return false
	}
	w.Header().Add("Vary", "Origin")
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	for _, allowed := range app.config.corsOrigins {
		if allowed != "*" && allowed != origin {
			continue
		}
		w.Header().Set("Access-Control-Allow-Origin", allowed)
		if allowed != "*" && app.config.corsCredentials {
			w.Header().Set("Access-Control-Allow-Credentials", "true")
		}
		if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(204)
			return true
		}
		break
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON: %v", err)
	}
}

func (site *site) writeError(w http.ResponseWriter, r *http.Request, status int, message string) {
	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, status, map[string]string{"error": message})
		return
	}
	site.renderPage(w, status, page{Title: http.StatusText(status), View: "error", Data: message})
}

func (site *site) internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	site.writeError(w, r, 500, "Internal Server Error")
}

func (site *site) bodyError(w http.ResponseWriter, r *http.Request, err error) {
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		site.writeError(w, r, 413, "Request body too large")
		return
	}
	site.writeError(w, r, 400, "อ่านข้อมูลที่ส่งมาไม่ได้")
}

func decodeBody(r *http.Request, value any) error {
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(value); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		if err != nil {
			return err
		}
		return errors.New("expected one JSON value")
	}
	return nil
}
