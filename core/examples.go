package core

import (
	"context"
	"database/sql"
	"errors"
	"maps"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/KCCHDEV/Kisune-WebServer/internal/exampledata"
)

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
