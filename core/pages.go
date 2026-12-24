package core

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"log"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/a-h/templ"
	templruntime "github.com/a-h/templ/runtime"

	"github.com/KCCHDEV/Kisune-WebServer/internal/exampledata"
)

type page struct {
	Title, Description, View string
	Metadata                 Metadata
	Project                  string
	Data                     any
	Wide                     bool
	Examples                 bool
	LiveReload               string
	Export                   bool
}

func parseViews(assets fs.FS, funcs template.FuncMap) (*template.Template, error) {
	views := template.New("").Funcs(funcs)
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
	return site.renderPageBytes(context.Background(), site.views, p)
}

func documentTitle(p page) string {
	if p.Title != "" {
		return p.Title + " · " + p.Project
	}
	if p.Examples {
		return p.Project + " — ว่องไว แสนกล ครบในตัวเดียว"
	}
	return p.Project
}

func (site *site) renderPageBytes(ctx context.Context, views *template.Template, p page) ([]byte, error) {
	p = site.preparePage(p)
	content := site.viewComponent(views, p.View, p.Data)
	if views.Lookup("header") != nil || views.Lookup("footer") != nil {
		prefix, suffix, err := site.documentParts(ctx, views, p, content)
		if err != nil {
			return nil, err
		}
		if views.Lookup("footer") != nil {
			var footer bytes.Buffer
			if err := views.ExecuteTemplate(&footer, "footer", p); err != nil {
				return nil, err
			}
			suffix = footer.Bytes()
		}
		return append(prefix, suffix...), nil
	}
	var body bytes.Buffer
	err := document(p, site.assetURL, content).Render(ctx, &body)
	return body.Bytes(), err
}

// documentParts renders the shell while recording where streaming can flush it.
func (site *site) documentParts(ctx context.Context, views *template.Template, p page, content templ.Component) ([]byte, []byte, error) {
	var body bytes.Buffer
	buffer, _ := templruntime.GetBuffer(&body)
	defer templruntime.ReleaseBuffer(buffer)
	var start, split int
	customHeader := views.Lookup("header") != nil
	slot := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		if customHeader {
			if err := buffer.Flush(); err != nil {
				return err
			}
			start = body.Len()
		}
		if err := content.Render(ctx, w); err != nil {
			return err
		}
		if err := buffer.Flush(); err != nil {
			return err
		}
		split = body.Len()
		return nil
	})
	if err := document(p, site.assetURL, slot).Render(ctx, buffer); err != nil {
		return nil, nil, err
	}
	if err := buffer.Flush(); err != nil {
		return nil, nil, err
	}
	prefix, suffix := body.Bytes()[:split:split], body.Bytes()[split:]
	if customHeader {
		var custom bytes.Buffer
		if err := views.ExecuteTemplate(&custom, "header", p); err != nil {
			return nil, nil, err
		}
		custom.Write(body.Bytes()[start:split])
		prefix = custom.Bytes()
	}
	return prefix, suffix, nil
}

func (site *site) viewComponent(views *template.Template, name string, data any) templ.Component {
	if views.Lookup(name) != nil {
		return templ.ComponentFunc(func(_ context.Context, w io.Writer) error {
			return views.ExecuteTemplate(w, name, data)
		})
	}
	switch name {
	case "file-page":
		return templ.Raw(data.(template.HTML)) // Produced by a compiled page or an executed legacy template.
	case "about":
		return aboutView()
	case "examples":
		return examplesView()
	case "static-index":
		return staticIndexView(data.([]staticLink))
	case "error":
		return errorView(data.(string))
	case "notice":
		return noticeView(data.(string))
	case "issues":
		return issuesView(data.([]validationIssue))
	case "users":
		return usersView(data.([]user))
	case "user-row":
		return userRowView(data.(user))
	case "user":
		return userView(data.(user))
	case "openapi":
		return openAPIView(data.(bool))
	case "htmx":
		return htmxView()
	case "search-results":
		return searchResultsView(data.([]product))
	case "more-products":
		return moreProductsView(data.(productsPage))
	case "validation":
		return validationView()
	case "routing":
		return routingView()
	case "sse":
		return sseView()
	case "websocket":
		return websocketView()
	case "upload":
		return uploadView()
	case "testing":
		return testingView()
	case "cache":
		return cacheView()
	case "auth":
		return authView(data.(bool))
	case "dashboard":
		return dashboardView(data.(string))
	case "benchmark":
		return benchmarkView(site.assetURL("bench.js"))
	case "bench-info":
		return benchInfoView(data.(map[string]any))
	case "bench-results":
		return benchResultsView(data.([]benchResult))
	case "product-table":
		return productTableView(data.([]product))
	default:
		return templ.Raw("", fmt.Errorf("unknown view %q", name))
	}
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
	err := site.viewComponent(site.views, name, data).Render(context.Background(), &body)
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

type todo = exampledata.Todo

func (app *application) pageModules() map[string]PageModule {
	if !app.project.Examples {
		return app.modules
	}
	modules := map[string]PageModule{
		"todos": {Load: app.loadTodos, Actions: map[string]http.HandlerFunc{
			"add": app.createTodo, "remove": app.removeTodo,
		}},
		"product":    {Load: app.loadProduct},
		"catalog":    {Load: app.loadCatalog},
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
	policy := DataPolicy{TTL: 30 * time.Second, Tags: []string{"products"}}
	return LoadCached(ctx, &app.dataCache, "products:count", policy, func(ctx context.Context) (int, error) {
		var count int
		err := app.db.reader.QueryRowContext(ctx, "SELECT count(*) FROM products").Scan(&count)
		return count, err
	})
}

func (app *application) loadCatalog(ctx context.Context, request PageRequest) (any, error) {
	category := request.Query.Get("category")
	if category == "" {
		return queryList(ctx, app.db.reader, scanProduct,
			"SELECT id,name,category,price FROM products ORDER BY id LIMIT 20")
	}
	return queryList(ctx, app.db.reader, scanProduct,
		"SELECT id,name,category,price FROM products WHERE category = ? ORDER BY id LIMIT 20", category)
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
	app.revalidateTag("todos")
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
	app.revalidateTag("todos")
	redirect(w, r, "/docs/todos")
}
