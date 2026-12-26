package api

import (
	"encoding/json"
	"net/http"
	"time"
)

// Register attaches application APIs to the Kitsune HTTP router.
func Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/hello", hello)
}

func hello(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	name := "ชาวโลก"
	if query.Has("name") {
		name = query.Get("name")
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(struct {
		Message string `json:"message"`
		Time    string `json:"time"`
	}{
		Message: "สวัสดี " + name + " ",
		Time:    time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
	})
}
