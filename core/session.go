package core

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
)

type requestKey struct{}

// Sessions is the signed cookie store shared by pages, actions, and /api/me.
type Sessions struct {
	app *application
}

// Request returns the HTTP request stored on a loader or render context.
func Request(ctx context.Context) *http.Request {
	r, _ := ctx.Value(requestKey{}).(*http.Request)
	return r
}

func withRequest(ctx context.Context, r *http.Request) context.Context {
	return context.WithValue(ctx, requestKey{}, r)
}

// User returns the signed-in name from the sid cookie.
func (s Sessions) User(r *http.Request) (string, bool, error) {
	if s.app == nil || r == nil {
		return "", false, nil
	}
	name, err := s.app.sessionName(r, "sid")
	if err != nil || name == nil {
		return "", false, err
	}
	text, _ := name.(string)
	return text, text != "", nil
}

// Login rotates the sid session to name.
func (s Sessions) Login(w http.ResponseWriter, r *http.Request, name string) error {
	if s.app == nil {
		return errors.New("sessions are unavailable")
	}
	return s.app.rotateSession(w, r, "sid", name)
}

// Logout clears the sid session.
func (s Sessions) Logout(w http.ResponseWriter, r *http.Request) error {
	if s.app == nil {
		return errors.New("sessions are unavailable")
	}
	return s.app.rotateSession(w, r, "sid", "")
}

// RequireLogin rejects requests that have no sid session.
func (s Sessions) RequireLogin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok, err := s.User(r)
		if err != nil {
			if s.app != nil {
				s.app.internalError(w, r, err)
				return
			}
			http.Error(w, "Internal Server Error", 500)
			return
		}
		if !ok || user == "" {
			if s.app != nil {
				s.app.writeError(w, r, 401, "ต้องเข้าสู่ระบบ")
				return
			}
			http.Error(w, "Unauthorized", 401)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func sessionDigest(token string) string {
	sum := sha256.Sum256([]byte(token))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func (app *application) sessionName(r *http.Request, purpose string) (any, error) {
	cookie, err := r.Cookie(purpose)
	if errors.Is(err, http.ErrNoCookie) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var name string
	err = app.db.reader.QueryRowContext(r.Context(),
		"SELECT name FROM go_sessions WHERE token = ? AND purpose = ? AND expires > unixepoch()",
		sessionDigest(cookie.Value), purpose).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return name, err
}

func (app *application) rotateSession(w http.ResponseWriter, r *http.Request, purpose, name string) error {
	tx, err := app.db.writer.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if old, err := r.Cookie(purpose); err == nil {
		if _, err := tx.ExecContext(r.Context(), "DELETE FROM go_sessions WHERE token = ? AND purpose = ?", sessionDigest(old.Value), purpose); err != nil {
			return err
		}
	}
	cookie := &http.Cookie{
		Name: purpose, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode,
		Secure: app.config.production || r.TLS != nil, MaxAge: -1,
	}
	if name != "" {
		var random [32]byte
		if _, err := rand.Read(random[:]); err != nil {
			return err
		}
		cookie.Value = base64.RawURLEncoding.EncodeToString(random[:])
		cookie.MaxAge = int(app.config.sessionTTL / time.Second)
		if _, err := tx.ExecContext(r.Context(), "DELETE FROM go_sessions WHERE expires <= unixepoch()"); err != nil {
			return err
		}
		if _, err := tx.ExecContext(r.Context(),
			"INSERT INTO go_sessions (token, name, purpose, expires) VALUES (?,?,?,?)",
			sessionDigest(cookie.Value), name, purpose, time.Now().Add(app.config.sessionTTL).Unix()); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	http.SetCookie(w, cookie)
	return nil
}

func (app *application) currentSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	name, err := app.sessionName(r, "sid")
	if err != nil {
		app.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user": name})
}

func (app *application) createSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var input struct{ Name string }
	if err := decodeBody(r, &input); err != nil {
		app.bodyError(w, r, err)
		return
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || utf8.RuneCountInString(name) > 30 {
		app.validationError(w, r, []validationIssue{{"name", "ชื่อต้องยาว 1–30 ตัวอักษร"}})
		return
	}
	if err := app.rotateSession(w, r, "sid", name); err != nil {
		app.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"user": name})
}

func (app *application) deleteSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if err := app.rotateSession(w, r, "sid", ""); err != nil {
		app.internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user": nil})
}
