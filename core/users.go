package core

import (
	"database/sql"
	"errors"
	"net/http"
	"runtime"
	"strconv"
	"strings"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

const userFields = "id, name, email, created_at"

func (app *application) listUsers(w http.ResponseWriter, r *http.Request) {
	list, err := queryList(r.Context(), app.db.reader, scanUser, "SELECT "+userFields+" FROM users ORDER BY id DESC")
	if err != nil {
		app.internalError(w, r, err)
		return
	}
	if r.URL.Path == "/users" {
		app.renderPage(w, 200, page{Title: "ผู้ใช้", View: "users", Data: list})
		return
	}
	writeJSON(w, 200, list)
}

func (app *application) createUser(w http.ResponseWriter, r *http.Request) {
	var input struct{ Name, Email string }
	pageRequest := r.URL.Path == "/users"
	if pageRequest {
		if err := r.ParseForm(); err != nil {
			app.bodyError(w, r, err)
			return
		}
		input.Name, input.Email = r.PostForm.Get("name"), r.PostForm.Get("email")
	} else if err := decodeBody(r, &input); err != nil {
		app.bodyError(w, r, err)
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
		app.validationError(w, r, issues)
		return
	}
	u, err := scanUser(app.db.writer.QueryRowContext(r.Context(),
		"INSERT INTO users (name,email) VALUES (?,?) RETURNING "+userFields, input.Name, input.Email))
	if err != nil {
		var sqliteErr *sqlite.Error
		if errors.As(err, &sqliteErr) && sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE {
			if pageRequest {
				retargetFormError(w)
				app.renderFragment(w, 422, "notice", "อีเมลนี้มีอยู่แล้ว")
			} else {
				app.writeError(w, r, 409, "อีเมลนี้มีอยู่แล้ว")
			}
			return
		}
		app.internalError(w, r, err)
		return
	}
	if pageRequest {
		if isPartial(r) {
			app.renderFragment(w, 201, "user-row", u)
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

func (site *site) pathID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		site.validationError(w, r, []validationIssue{{"id", "รหัสต้องเป็นจำนวนเต็มบวก"}})
		return 0, false
	}
	return id, true
}

func (app *application) findUser(w http.ResponseWriter, r *http.Request) {
	id, ok := app.pathID(w, r)
	if !ok {
		return
	}
	u, err := scanUser(app.db.reader.QueryRowContext(r.Context(), "SELECT "+userFields+" FROM users WHERE id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		app.writeError(w, r, 404, "ไม่พบผู้ใช้")
		return
	}
	if err != nil {
		app.internalError(w, r, err)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/users/") {
		app.renderPage(w, 200, page{Title: u.Name, View: "user", Data: u})
		return
	}
	writeJSON(w, 200, u)
}

func (app *application) removeUser(w http.ResponseWriter, r *http.Request) {
	id, ok := app.pathID(w, r)
	if !ok {
		return
	}
	result, err := app.db.writer.ExecContext(r.Context(), "DELETE FROM users WHERE id = ?", id)
	if err != nil {
		app.internalError(w, r, err)
		return
	}
	n, err := result.RowsAffected()
	if err != nil {
		app.internalError(w, r, err)
		return
	}
	if n == 0 {
		app.writeError(w, r, 404, "ไม่พบผู้ใช้")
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
		app.internalError(w, r, err)
		return
	}
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	writeJSON(w, 200, map[string]any{"users": count, "uptime": app.uptime(), "memoryMB": mem.Sys / (1024 * 1024)})
}
