package core

import (
	"net/http"
	"net/mail"
	"net/url"
	"strings"
)

type validationIssue struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

func (site *site) validationError(w http.ResponseWriter, r *http.Request, issues []validationIssue) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, 422, map[string]any{"error": "ข้อมูลไม่ถูกต้อง", "issues": issues})
		return
	}
	site.renderFragment(w, 422, "issues", issues)
}

func validEmail(email string) bool {
	address, err := mail.ParseAddress(email)
	return err == nil && address.Address == email && address.Name == "" && len(email) <= 254
}

func (app *application) apiRoutes(mux *http.ServeMux) {
	if app.project.RegisterAPI != nil {
		app.project.RegisterAPI(mux)
	}
	if app.project.Examples {
		mux.HandleFunc("GET /api/users", app.listUsers)
		mux.HandleFunc("POST /api/users", app.createUser)
		mux.HandleFunc("GET /api/users/{id}", app.findUser)
		mux.HandleFunc("DELETE /api/users/{id}", app.removeUser)
	}
	mux.HandleFunc("GET /api/me", app.currentSession)
	mux.HandleFunc("POST /api/me", app.createSession)
	mux.HandleFunc("DELETE /api/me", app.deleteSession)
	mux.HandleFunc("GET /api/cache", app.cacheStats)
	mux.HandleFunc("DELETE /api/admin/cache", app.requireAdmin(func(w http.ResponseWriter, r *http.Request) {
		removed := app.dataCache.invalidate("") + app.cache.clear()
		writeJSON(w, 200, map[string]any{"ok": true, "removed": removed})
	}))
	mux.HandleFunc("POST /api/admin/cache/revalidate", app.requireAdmin(app.revalidateCache))
	mux.HandleFunc("GET /api/admin/stats", app.requireAdmin(app.adminStats))
	mux.HandleFunc("GET /api/admin/system", app.requireAdmin(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, app.serverInfo())
	}))
	mux.HandleFunc("GET /api/admin/jobs", app.requireAdmin(app.adminJobs))
}

func (app *application) revalidateCache(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Path string `json:"path"`
		Tag  string `json:"tag"`
	}
	if err := decodeBody(r, &input); err != nil {
		app.bodyError(w, r, err)
		return
	}
	if (input.Path == "") == (input.Tag == "") {
		app.validationError(w, r, []validationIssue{{"path/tag", "ระบุ path หรือ tag เพียงอย่างเดียว"}})
		return
	}
	var removed int
	if input.Path != "" {
		path, err := url.ParseRequestURI(input.Path)
		if err != nil || len(input.Path) > maxCacheKeyBytes || path.IsAbs() || path.ForceQuery || path.RawQuery != "" ||
			!strings.HasPrefix(input.Path, "/") || strings.HasPrefix(input.Path, "//") || strings.Contains(input.Path, "#") {
			app.validationError(w, r, []validationIssue{{"path", "ระบุเฉพาะพาธของหน้า เช่น /docs/todos"}})
			return
		}
		removed = app.cache.revalidatePath(path.EscapedPath())
	} else {
		if !cacheTag.MatchString(input.Tag) {
			app.validationError(w, r, []validationIssue{{"tag", "รูปแบบแท็กไม่ถูกต้อง"}})
			return
		}
		removed = app.revalidateTag(input.Tag)
	}
	writeJSON(w, 200, map[string]any{"ok": true, "removed": removed})
}

func (app *application) adminJobs(w http.ResponseWriter, r *http.Request) {
	if app.jobs == nil {
		writeJSON(w, 200, map[string]any{"stats": JobStats{}, "jobs": []JobRow{}, "cron": []CronInfo{}})
		return
	}
	writeJSON(w, 200, map[string]any{
		"stats": app.jobs.Stats(),
		"jobs":  app.jobs.List("", 50),
		"cron":  app.jobs.CronList(),
	})
}
