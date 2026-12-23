package main

import (
	"bytes"
	"html/template"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type page struct {
	Title, Description, View string
	Data                     any
	Wide                     bool
}

var views = template.Must(template.ParseFS(assets, "templates/*.html"))

func pageBytes(p page) ([]byte, error) {
	if p.Description == "" {
		p.Description = "Kitsune เว็บเซิร์ฟเวอร์และตัวอย่างการพัฒนาเว็บด้วย Go"
	}
	var body bytes.Buffer
	if err := views.ExecuteTemplate(&body, "header", p); err != nil {
		return nil, err
	}
	if err := views.ExecuteTemplate(&body, p.View, p.Data); err != nil {
		return nil, err
	}
	if err := views.ExecuteTemplate(&body, "footer", nil); err != nil {
		return nil, err
	}
	return body.Bytes(), nil
}

func renderPage(w http.ResponseWriter, status int, p page) {
	body, err := pageBytes(p)
	writeHTML(w, status, body, err)
}

func renderFragment(w http.ResponseWriter, status int, name string, data any) {
	var body bytes.Buffer
	err := views.ExecuteTemplate(&body, name, data)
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
	mux.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
		app.cachedHTML(w, r, ttl, func() ([]byte, error) { return pageBytes(p) })
	})
}

func (app *application) pageRoutes(mux *http.ServeMux) {
	app.cachedPage(mux, "/{$}", 60*time.Second, page{View: "home", Wide: true})
	app.cachedPage(mux, "/about", 5*time.Minute, page{Title: "เกี่ยวกับ", View: "about"})
	app.cachedPage(mux, "/examples", 5*time.Minute, page{Title: "ตัวอย่าง", View: "examples"})
	app.cachedPage(mux, "/docs", 5*time.Minute, page{Title: "เอกสาร", Description: "เอกสาร Kitsune", View: "docs"})
	app.cachedPage(mux, "/docs/guides", 5*time.Minute, page{Title: "คู่มือ", View: "guides"})
	mux.HandleFunc("GET /docs/{slug}", app.docTopic)
	mux.HandleFunc("GET /docs/todos", app.listTodos)
	mux.HandleFunc("POST /docs/todos/_/add", app.createTodo)
	mux.HandleFunc("POST /docs/todos/_/remove", app.removeTodo)
	mux.HandleFunc("GET /users", app.listUsers)
	mux.HandleFunc("POST /users", app.createUser)
	mux.HandleFunc("GET /users/{id}", app.findUser)
	mux.HandleFunc("DELETE /users/{id}", app.removeUser)
	mux.HandleFunc("GET /openapi", func(w http.ResponseWriter, r *http.Request) {
		renderPage(w, 200, page{Title: "Kitsune API", View: "openapi"})
	})
	mux.HandleFunc("GET /openapi/json", openAPI)
}

func (app *application) docTopic(w http.ResponseWriter, r *http.Request) {
	topics := map[string]page{
		"layouts": {Title: "Layouts", View: "topic", Data: "html/template ใช้ layout กลางสำหรับส่วนหัว เมนู และท้ายหน้า"},
		"loaders": {Title: "Loaders", View: "topic", Data: "HTTP handler โหลดข้อมูลก่อนส่งให้ template"},
		"routing": {Title: "Routing", View: "topic", Data: "ลงทะเบียนเส้นทางและ HTTP method ด้วย http.ServeMux"},
	}
	p, ok := topics[r.PathValue("slug")]
	if !ok {
		writeError(w, r, 404, "ไม่พบเอกสาร")
		return
	}
	renderPage(w, 200, p)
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

func (app *application) listTodos(w http.ResponseWriter, r *http.Request) {
	list, err := queryList(r.Context(), app.db, func(row scanner) (todo, error) {
		var item todo
		err := row.Scan(&item.ID, &item.Text)
		return item, err
	}, "SELECT id,text FROM todos ORDER BY id")
	if err != nil {
		internalError(w, r, err)
		return
	}
	renderPage(w, 200, page{Title: "Server actions", View: "todos", Data: list})
}

func (app *application) createTodo(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		bodyError(w, r, err)
		return
	}
	text := strings.TrimSpace(r.PostForm.Get("text"))
	if text == "" || utf8.RuneCountInString(text) > 80 {
		validationError(w, r, []validationIssue{{"text", "ข้อความต้องยาว 1–80 ตัวอักษร"}})
		return
	}
	if _, err := app.db.ExecContext(r.Context(), "INSERT INTO todos (text) VALUES (?)", text); err != nil {
		internalError(w, r, err)
		return
	}
	redirect(w, r, "/docs/todos")
}

func (app *application) removeTodo(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	if err != nil || id < 1 {
		validationError(w, r, []validationIssue{{"id", "รหัสต้องเป็นจำนวนเต็มบวก"}})
		return
	}
	if _, err := app.db.ExecContext(r.Context(), "DELETE FROM todos WHERE id = ?", id); err != nil {
		internalError(w, r, err)
		return
	}
	redirect(w, r, "/docs/todos")
}
