package core

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"

	"github.com/KCCHDEV/Kisune-WebServer/src/api"
	"github.com/a-h/templ"
)

func TestBlankProjectSessionAPI(t *testing.T) {
	s, err := newSite(Project{
		Name: "Starter", RegisterAPI: api.Register,
		Files: fstest.MapFS{"templates/routing.json": {Data: []byte("{}")}},
	})
	if err != nil {
		t.Fatal(err)
	}
	db, err := openDatabase(filepath.Join(t.TempDir(), "blank.sqlite"), 0, false)
	if err != nil {
		t.Fatal(err)
	}
	app := newApplication(t.Context(), s, db, configuration{maxBody: 16 << 20, sessionTTL: time.Hour})
	t.Cleanup(func() {
		app.close()
		db.Close()
	})
	handler, err := app.handler()
	if err != nil {
		t.Fatal(err)
	}
	request(t, handler, "GET", "/api/me", "", nil, 200)
	created := request(t, handler, "POST", "/api/me", `{"name":"Mali"}`, nil, 200)
	cookies := created.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookies = %v", cookies)
	}
	me := request(t, handler, "GET", "/api/me", "", map[string]string{"Cookie": "sid=" + cookies[0].Value}, 200)
	var body map[string]any
	if err := json.Unmarshal(me.Body.Bytes(), &body); err != nil || body["user"] != "Mali" {
		t.Fatalf("session body = %s, %v", me.Body, err)
	}
}

func TestLoginMiddlewareAndLoaderSession(t *testing.T) {
	app, handler := testApplication(t)
	mux := http.NewServeMux()
	mux.Handle("GET /account", app.sessions.RequireLogin(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, _, _ := app.sessions.User(r)
		w.Write([]byte(user))
	})))
	request(t, mux, "GET", "/account", "", nil, 401)

	login := request(t, handler, "POST", "/api/me", `{"name":"Nok"}`, nil, 200)
	cookie := login.Result().Cookies()[0].Value
	got := request(t, mux, "GET", "/account", "", map[string]string{"Cookie": "sid=" + cookie}, 200)
	if got.Body.String() != "Nok" {
		t.Fatalf("guarded body = %q", got.Body.String())
	}

	var loaded string
	module := PageModule{Load: func(ctx context.Context, _ PageRequest) (any, error) {
		user, _, err := app.sessions.User(Request(ctx))
		loaded = user
		return user, err
	}}
	route := routeTemplate{site: app.site, name: "account", component: TemplPage{
		Render: func(PageView) templ.Component { return templ.Raw("<p>account</p>") },
	}}
	req := httptest.NewRequest(http.MethodGet, "/account", nil)
	req.AddCookie(&http.Cookie{Name: "sid", Value: cookie})
	req = req.WithContext(withRequest(req.Context(), req))
	if _, err := route.renderPage(req.Context(), PageView{}, module); err != nil {
		t.Fatal(err)
	}
	if loaded != "Nok" {
		t.Fatalf("loader user = %q", loaded)
	}
}
