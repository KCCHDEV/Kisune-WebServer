package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"errors"
	"net/http"
	"net/mail"
	"net/url"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type validationIssue struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

func validationError(w http.ResponseWriter, r *http.Request, issues []validationIssue) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, 422, map[string]any{"error": "ข้อมูลไม่ถูกต้อง", "issues": issues})
		return
	}
	renderFragment(w, 422, "issues", issues)
}

func validEmail(email string) bool {
	address, err := mail.ParseAddress(email)
	return err == nil && address.Address == email && address.Name == "" && len(email) <= 254
}

func (app *application) apiRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/hello", func(w http.ResponseWriter, r *http.Request) {
		name := "ชาวโลก"
		if r.URL.Query().Has("name") {
			name = r.URL.Query().Get("name")
		}
		writeJSON(w, 200, map[string]string{"message": "สวัสดี " + name + " ", "time": time.Now().UTC().Format("2006-01-02T15:04:05.000Z")})
	})
	if exampleFeatures {
		mux.HandleFunc("GET /api/users", app.listUsers)
		mux.HandleFunc("POST /api/users", app.createUser)
		mux.HandleFunc("GET /api/users/{id}", app.findUser)
		mux.HandleFunc("DELETE /api/users/{id}", app.removeUser)
		mux.HandleFunc("GET /api/me", app.currentSession)
		mux.HandleFunc("POST /api/me", app.createSession)
		mux.HandleFunc("DELETE /api/me", app.deleteSession)
	}
	mux.HandleFunc("GET /api/cache", app.cacheStats)
	mux.HandleFunc("DELETE /api/admin/cache", app.requireAdmin(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true, "removed": app.cache.clear()})
	}))
	mux.HandleFunc("POST /api/admin/cache/revalidate", app.requireAdmin(app.revalidateCache))
	mux.HandleFunc("GET /api/admin/stats", app.requireAdmin(app.adminStats))
	mux.HandleFunc("GET /api/admin/system", app.requireAdmin(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, app.serverInfo())
	}))
}

func (app *application) revalidateCache(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Path string `json:"path"`
		Tag  string `json:"tag"`
	}
	if err := decodeBody(r, &input); err != nil {
		bodyError(w, r, err)
		return
	}
	if (input.Path == "") == (input.Tag == "") {
		validationError(w, r, []validationIssue{{"path/tag", "ระบุ path หรือ tag เพียงอย่างเดียว"}})
		return
	}
	var removed int
	if input.Path != "" {
		path, err := url.ParseRequestURI(input.Path)
		if err != nil || len(input.Path) > maxCacheKeyBytes || path.IsAbs() || path.ForceQuery || path.RawQuery != "" ||
			!strings.HasPrefix(input.Path, "/") || strings.HasPrefix(input.Path, "//") || strings.Contains(input.Path, "#") {
			validationError(w, r, []validationIssue{{"path", "ระบุเฉพาะพาธของหน้า เช่น /docs/todos"}})
			return
		}
		removed = app.cache.revalidatePath(path.EscapedPath())
	} else {
		if !cacheTag.MatchString(input.Tag) {
			validationError(w, r, []validationIssue{{"tag", "รูปแบบแท็กไม่ถูกต้อง"}})
			return
		}
		removed = app.cache.revalidateTag(input.Tag)
	}
	writeJSON(w, 200, map[string]any{"ok": true, "removed": removed})
}

const userFields = "id, name, email, created_at"

func (app *application) listUsers(w http.ResponseWriter, r *http.Request) {
	list, err := queryList(r.Context(), app.db.reader, scanUser, "SELECT "+userFields+" FROM users ORDER BY id DESC")
	if err != nil {
		internalError(w, r, err)
		return
	}
	if r.URL.Path == "/users" {
		renderPage(w, 200, page{Title: "ผู้ใช้", View: "users", Data: list})
		return
	}
	writeJSON(w, 200, list)
}

func (app *application) createUser(w http.ResponseWriter, r *http.Request) {
	var input struct{ Name, Email string }
	pageRequest := r.URL.Path == "/users"
	if pageRequest {
		if err := r.ParseForm(); err != nil {
			bodyError(w, r, err)
			return
		}
		input.Name, input.Email = r.PostForm.Get("name"), r.PostForm.Get("email")
	} else if err := decodeBody(r, &input); err != nil {
		bodyError(w, r, err)
		return
	}
	input.Name, input.Email = strings.TrimSpace(input.Name), strings.TrimSpace(input.Email)
	var issues []validationIssue
	if input.Name == "" {
		issues = append(issues, validationIssue{"name", "กรุณาระบุชื่อ"})
	}
	if !validEmail(input.Email) {
		issues = append(issues, validationIssue{"email", "รูปแบบอีเมลไม่ถูกต้อง"})
	}
	if len(issues) != 0 {
		if pageRequest {
			retargetFormError(w)
		}
		validationError(w, r, issues)
		return
	}
	u, err := scanUser(app.db.writer.QueryRowContext(r.Context(),
		"INSERT INTO users (name,email) VALUES (?,?) RETURNING "+userFields, input.Name, input.Email))
	if err != nil {
		var sqliteErr *sqlite.Error
		if errors.As(err, &sqliteErr) && sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
			if pageRequest {
				retargetFormError(w)
				renderFragment(w, 422, "notice", "อีเมลนี้มีอยู่แล้ว")
			} else {
				writeError(w, r, 409, "อีเมลนี้มีอยู่แล้ว")
			}
			return
		}
		internalError(w, r, err)
		return
	}
	if pageRequest {
		if isPartial(r) {
			renderFragment(w, 201, "user-row", u)
		} else {
			redirect(w, r, "/users")
		}
		return
	}
	writeJSON(w, 201, u)
}

func retargetFormError(w http.ResponseWriter) {
	w.Header().Set("HX-Retarget", "#form-error")
	w.Header().Set("HX-Reswap", "innerHTML")
}

func pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		validationError(w, r, []validationIssue{{"id", "รหัสต้องเป็นจำนวนเต็มบวก"}})
		return 0, false
	}
	return id, true
}

func (app *application) findUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	u, err := scanUser(app.db.reader.QueryRowContext(r.Context(), "SELECT "+userFields+" FROM users WHERE id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, r, 404, "ไม่พบผู้ใช้")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/users/") {
		renderPage(w, 200, page{Title: u.Name, View: "user", Data: u})
		return
	}
	writeJSON(w, 200, u)
}

func (app *application) removeUser(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	result, err := app.db.writer.ExecContext(r.Context(), "DELETE FROM users WHERE id = ?", id)
	if err != nil {
		internalError(w, r, err)
		return
	}
	n, err := result.RowsAffected()
	if err != nil {
		internalError(w, r, err)
		return
	}
	if n == 0 {
		writeError(w, r, 404, "ไม่พบผู้ใช้")
		return
	}
	if strings.HasPrefix(r.URL.Path, "/users/") {
		w.WriteHeader(http.StatusOK)
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (app *application) adminStats(w http.ResponseWriter, r *http.Request) {
	var count int
	if err := app.db.reader.QueryRowContext(r.Context(), "SELECT count(*) FROM users").Scan(&count); err != nil {
		internalError(w, r, err)
		return
	}
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	writeJSON(w, 200, map[string]any{"users": count, "uptime": app.uptime(), "memoryMB": mem.Sys / (1024 * 1024)})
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
		internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user": name})
}

func (app *application) createSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var input struct{ Name string }
	if err := decodeBody(r, &input); err != nil {
		bodyError(w, r, err)
		return
	}
	name := strings.TrimSpace(input.Name)
	if name == "" || utf8.RuneCountInString(name) > 30 {
		validationError(w, r, []validationIssue{{"name", "ชื่อต้องยาว 1–30 ตัวอักษร"}})
		return
	}
	if err := app.rotateSession(w, r, "sid", name); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]string{"user": name})
}

func (app *application) deleteSession(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if err := app.rotateSession(w, r, "sid", ""); err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"user": nil})
}
