package core

import (
	"bytes"
	"context"
	"database/sql"
	"embed"
	"errors"
	"html/template"
	"io/fs"
	"log"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type page struct {
	Title, Description, View string
	Project                  string
	Data                     any
	Wide                     bool
	Examples                 bool
	LiveReload               string
	Export                   bool
}

//go:embed views/*.html
var builtInViews embed.FS

func parseViews(assets fs.FS, funcs template.FuncMap) (*template.Template, error) {
	views, err := template.New("").Funcs(funcs).ParseFS(builtInViews, "views/*.html")
	if err != nil {
		return nil, err
	}
	for _, pattern := range []string{"templates/*.html", "src/components/*.html"} {
		matches, err := fs.Glob(assets, pattern)
		if err != nil {
			return nil, err
		}
		if len(matches) != 0 {
			if _, err := views.ParseFS(assets, matches...); err != nil {
				return nil, err
			}
		}
	}
	return views, nil
}

func (site *site) pageBytes(p page) ([]byte, error) {
	return site.renderPageBytes(site.views, p)
}

func (site *site) renderPageBytes(viewTemplates *template.Template, p page) ([]byte, error) {
	p = site.preparePage(p)
	var body bytes.Buffer
	if err := viewTemplates.ExecuteTemplate(&body, "header", p); err != nil {
		return nil, err
	}
	if err := viewTemplates.ExecuteTemplate(&body, p.View, p.Data); err != nil {
		return nil, err
	}
	if err := viewTemplates.ExecuteTemplate(&body, "footer", p); err != nil {
		return nil, err
	}
	return body.Bytes(), nil
}

func (site *site) preparePage(p page) page {
	if !p.Export {
		p.LiveReload = site.liveReloadRevision
	}
	p.Project, p.Examples = site.project.Name, site.project.Examples
	if p.Description == "" {
		p.Description = p.Project + " เว็บแอปพลิเคชัน Go"
	}
	return p
}

func (site *site) renderPage(w http.ResponseWriter, status int, p page) {
	body, err := site.pageBytes(p)
	writeHTML(w, status, body, err)
}

func (site *site) renderFragment(w http.ResponseWriter, status int, name string, data any) {
	var body bytes.Buffer
	err := site.views.ExecuteTemplate(&body, name, data)
	writeHTML(w, status, body.Bytes(), err)
}

func writeHTML(w http.ResponseWriter, status int, body []byte, err error) {
	if err != nil {
		log.Printf("render template: %v", err)
		http.Error(w, "Internal Server Error", 500)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func (app *application) cachedPage(mux *http.ServeMux, path string, ttl time.Duration, p page) {
	render := func(context.Context) ([]byte, error) { return app.pageBytes(p) }
	mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
		app.cachedHTML(w, r, cachePolicy{fresh: ttl}, render)
	})
}

func (app *application) pageRoutes(mux *http.ServeMux) {
	if app.project.Examples {
		app.cachedPage(mux, "/about", 5*time.Minute, page{Title: "เกี่ยวกับ", View: "about"})
		app.cachedPage(mux, "/examples", 5*time.Minute, page{Title: "ตัวอย่าง", View: "examples"})
		mux.HandleFunc("GET /users", app.listUsers)
		mux.HandleFunc("POST /users", app.createUser)
		mux.HandleFunc("GET /users/{id}", app.findUser)
		mux.HandleFunc("DELETE /users/{id}", app.removeUser)
	}
	mux.HandleFunc("GET /openapi", func(w http.ResponseWriter, r *http.Request) {
		app.renderPage(w, 200, page{Title: "API", View: "openapi", Data: app.project.Examples})
	})
	mux.HandleFunc("GET /openapi/json", app.openAPI)
}

func isPartial(r *http.Request) bool {
	return r.Header.Get("HX-Request") == "true" && r.Header.Get("HX-Boosted") != "true"
}

func redirect(w http.ResponseWriter, r *http.Request, location string) {
	if isPartial(r) {
		w.Header().Set("HX-Redirect", location)
		w.WriteHeader(200)
		return
	}
	status := http.StatusSeeOther
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		status = http.StatusFound
	}
	http.Redirect(w, r, location, status)
}

type todo struct {
	ID   int64
	Text string
}

func (app *application) pageModules() map[string]PageModule {
	if !app.project.Examples {
		return app.modules
	}
	modules := map[string]PageModule{
		"todos": {Load: app.loadTodos, Actions: map[string]http.HandlerFunc{
			"add": app.createTodo, "remove": app.removeTodo,
		}},
		"product":    {Load: app.loadProduct},
		"streamDemo": {Load: app.loadStreamDemo},
	}
	maps.Copy(modules, app.modules)
	return modules
}

func (app *application) loadStreamDemo(ctx context.Context, _ PageRequest) (any, error) {
	timer := time.NewTimer(350 * time.Millisecond)
	defer timer.Stop()
	select {
	case <-timer.C:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	var count int
	err := app.db.reader.QueryRowContext(ctx, "SELECT count(*) FROM products").Scan(&count)
	return count, err
}

func (app *application) loadProduct(ctx context.Context, request PageRequest) (any, error) {
	id, err := strconv.ParseInt(request.Params["id"], 10, 64)
	if err != nil || id < 1 {
		return nil, ErrPageNotFound
	}
	item, err := scanProduct(app.db.reader.QueryRowContext(ctx, "SELECT id,name,category,price FROM products WHERE id = ?", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrPageNotFound
	}
	return item, err
}

func (app *application) loadTodos(ctx context.Context, _ PageRequest) (any, error) {
	return queryList(ctx, app.db.reader, func(row scanner) (todo, error) {
		var item todo
		err := row.Scan(&item.ID, &item.Text)
		return item, err
	}, "SELECT id,text FROM todos ORDER BY id")
}

func (app *application) createTodo(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		app.bodyError(w, r, err)
		return
	}
	text := strings.TrimSpace(r.PostForm.Get("text"))
	if text == "" || utf8.RuneCountInString(text) > 80 {
		app.validationError(w, r, []validationIssue{{"text", "ข้อความต้องยาว 1–80 ตัวอักษร"}})
		return
	}
	if _, err := app.db.writer.ExecContext(r.Context(), "INSERT INTO todos (text) VALUES (?)", text); err != nil {
		app.internalError(w, r, err)
		return
	}
	app.cache.revalidateTag("todos")
	redirect(w, r, "/docs/todos")
}

func (app *application) removeTodo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	if err != nil || id < 1 {
		app.validationError(w, r, []validationIssue{{"id", "รหัสต้องเป็นจำนวนเต็มบวก"}})
		return
	}
	if _, err := app.db.writer.ExecContext(r.Context(), "DELETE FROM todos WHERE id = ?", id); err != nil {
		app.internalError(w, r, err)
		return
	}
	app.cache.revalidateTag("todos")
	redirect(w, r, "/docs/todos")
}
