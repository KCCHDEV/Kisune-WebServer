package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"math/rand/v2"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gorilla/websocket"
)

func (app *application) demoRoutes(mux *http.ServeMux) {
	demos := []page{
		{Title: "HTML fragments", View: "htmx"},
		{Title: "Validation", View: "validation"},
		{Title: "Routing", View: "routing"},
		{Title: "Server-Sent Events", View: "sse"},
		{Title: "WebSocket chat", View: "websocket"},
		{Title: "อัปโหลดไฟล์", View: "upload"},
		{Title: "ทดสอบ HTTP", View: "testing"},
		{Title: "Response cache", View: "cache"},
	}
	for _, p := range demos {
		app.cachedPage(mux, "/examples/"+p.View, 5*time.Minute, p)
	}
	mux.HandleFunc("GET /examples/routing/{id}", func(w http.ResponseWriter, r *http.Request) {
		renderPage(w, 200, page{Title: "Path parameter", View: "topic", Data: r.PathValue("id")})
	})
	mux.HandleFunc("GET /examples/routing/files/{path...}", func(w http.ResponseWriter, r *http.Request) {
		renderPage(w, 200, page{Title: "Wildcard route", View: "topic", Data: r.PathValue("path")})
	})
	mux.HandleFunc("POST /examples/htmx", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprint(w, app.clicks.Add(1))
	})
	mux.HandleFunc("GET /examples/htmx/search", app.searchProducts)
	mux.HandleFunc("GET /examples/htmx/more", app.moreProducts)
	mux.HandleFunc("GET /examples/htmx/lazy", func(w http.ResponseWriter, r *http.Request) {
		renderFragment(w, 200, "notice", "โหลดข้อมูลแล้ว")
	})
	mux.HandleFunc("POST /examples/validation", validateDemo)
	mux.HandleFunc("POST /examples/upload", uploadDemo)
	mux.HandleFunc("GET /examples/sse/stream", app.sse)
	mux.HandleFunc("GET /examples/websocket/socket", app.webSocket)
	mux.HandleFunc("GET /examples/cache/stats", app.cacheStats)
	mux.HandleFunc("GET /examples/auth", app.demoAuth)
	mux.HandleFunc("POST /examples/auth", app.demoLogin)
	mux.HandleFunc("GET /examples/auth/dashboard", app.demoDashboard)
	mux.HandleFunc("POST /examples/auth/logout", app.demoLogout)
}

func (app *application) searchProducts(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	items := []product{}
	if q != "" {
		var err error
		items, err = queryList(r.Context(), app.db, scanProduct,
			"SELECT id,name,category,price FROM products WHERE instr(lower(name),lower(?)) > 0 ORDER BY id LIMIT 20", q)
		if err != nil {
			internalError(w, r, err)
			return
		}
	}
	renderFragment(w, 200, "search-results", items)
}

func (app *application) moreProducts(w http.ResponseWriter, r *http.Request) {
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	items, err := queryList(r.Context(), app.db, scanProduct,
		"SELECT id,name,category,price FROM products WHERE id > ? ORDER BY id LIMIT 20", after)
	if err != nil {
		internalError(w, r, err)
		return
	}
	next := 0
	if len(items) == 20 {
		next = items[len(items)-1].ID
	}
	renderFragment(w, 200, "more-products", struct {
		Products []product
		Next     int
	}{items, next})
}

func validateDemo(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		bodyError(w, r, err)
		return
	}
	name, email := strings.TrimSpace(r.PostForm.Get("name")), strings.TrimSpace(r.PostForm.Get("email"))
	age, _ := strconv.Atoi(r.PostForm.Get("age"))
	plan := r.PostForm.Get("plan")
	var issues []validationIssue
	if length := utf8.RuneCountInString(name); length < 2 || length > 40 {
		issues = append(issues, validationIssue{"name", "ชื่อต้องยาว 2–40 ตัวอักษร"})
	}
	if !validEmail(email) {
		issues = append(issues, validationIssue{"email", "รูปแบบอีเมลไม่ถูกต้อง"})
	}
	if age < 1 || age > 120 {
		issues = append(issues, validationIssue{"age", "อายุต้องเป็นตัวเลข 1–120"})
	}
	if plan != "free" && plan != "pro" {
		issues = append(issues, validationIssue{"plan", "เลือกแพ็กเกจ free หรือ pro"})
	}
	if len(issues) > 0 {
		validationError(w, r, issues)
		return
	}
	renderFragment(w, 200, "notice", fmt.Sprintf("สวัสดีคุณ %s อายุ %d ปี แพ็กเกจ %s", name, age, plan))
}

func uploadDemo(w http.ResponseWriter, r *http.Request) {
	reader, err := r.MultipartReader()
	if err != nil {
		bodyError(w, r, err)
		return
	}
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			validationError(w, r, []validationIssue{{"file", "กรุณาเลือกไฟล์"}})
			return
		}
		if err != nil {
			bodyError(w, r, err)
			return
		}
		if part.FormName() != "file" || part.FileName() == "" {
			if err := part.Close(); err != nil {
				bodyError(w, r, err)
				return
			}
			continue
		}
		const demoLimit = 5 << 20
		n, err := io.Copy(io.Discard, io.LimitReader(part, demoLimit+1))
		if err != nil {
			bodyError(w, r, err)
			return
		}
		if n > demoLimit {
			writeError(w, r, 413, "ไฟล์ต้องมีขนาดไม่เกิน 5 MB")
			return
		}
		mediaType, _, _ := mime.ParseMediaType(part.Header.Get("Content-Type"))
		renderFragment(w, 200, "notice", fmt.Sprintf("%s · %d ไบต์ · %s", filepath.Base(part.FileName()), n, mediaType))
		return
	}
}

func (app *application) demoAuth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	renderPage(w, 200, page{Title: "Session demo", View: "auth", Data: !app.config.production})
}

func (app *application) demoLogin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if app.config.production {
		writeError(w, r, 403, "ตัวอย่างเข้าสู่ระบบเปิดในโหมดพัฒนา")
		return
	}
	if err := r.ParseForm(); err != nil {
		bodyError(w, r, err)
		return
	}
	name := strings.TrimSpace(r.PostForm.Get("username"))
	if name == "" || utf8.RuneCountInString(name) > 30 || r.PostForm.Get("password") != "elysia" {
		renderFragment(w, 422, "notice", "กรุณาตรวจชื่อและรหัสผ่านตัวอย่าง")
		return
	}
	if err := app.rotateSession(w, r, "kitsune_demo", name); err != nil {
		internalError(w, r, err)
		return
	}
	redirect(w, r, "/examples/auth/dashboard")
}

func (app *application) demoDashboard(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if app.config.production {
		redirect(w, r, "/examples/auth")
		return
	}
	name, err := app.sessionName(r, "kitsune_demo")
	if err != nil {
		internalError(w, r, err)
		return
	}
	if name == nil {
		redirect(w, r, "/examples/auth")
		return
	}
	renderPage(w, 200, page{Title: "Dashboard", View: "dashboard", Data: name})
}

func (app *application) demoLogout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if err := app.rotateSession(w, r, "kitsune_demo", ""); err != nil {
		internalError(w, r, err)
		return
	}
	redirect(w, r, "/examples/auth")
}

func (app *application) sse(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusOK)
		return
	}
	app.streams.Add(1)
	defer app.streams.Add(-1)
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	const format = "event: clock\ndata: %s\n\nevent: clients\ndata: %d\n\nevent: price\ndata: %.2f\n\n"
	controller := http.NewResponseController(w)
	for {
		_ = controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if _, err := fmt.Fprintf(w, format, time.Now().Format("15:04:05"), app.streams.Load(), 990+rand.Float64()*20); err != nil {
			return
		}
		if err := controller.Flush(); err != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-app.ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

type chatClient struct {
	conn     *websocket.Conn
	messages chan string
}

type chatRoom struct {
	mu      sync.Mutex
	clients map[*chatClient]struct{}
	closed  bool
}

func (room *chatRoom) join(client *chatClient) bool {
	room.mu.Lock()
	defer room.mu.Unlock()
	if room.closed || len(room.clients) >= 128 {
		return false
	}
	room.clients[client] = struct{}{}
	client.messages <- `<ul id="chat-log" class="chat-log" hx-swap-oob="outerHTML"></ul>`
	return true
}

func (room *chatRoom) leave(client *chatClient) {
	room.mu.Lock()
	defer room.mu.Unlock()
	room.remove(client)
}

func (room *chatRoom) remove(client *chatClient) {
	if _, ok := room.clients[client]; !ok {
		return
	}
	delete(room.clients, client)
	close(client.messages)
	client.conn.Close()
}

func (room *chatRoom) broadcast(message string) {
	room.mu.Lock()
	defer room.mu.Unlock()
	for client := range room.clients {
		select {
		case client.messages <- message:
		default:
			room.remove(client)
		}
	}
}

func (room *chatRoom) close() {
	room.mu.Lock()
	defer room.mu.Unlock()
	room.closed = true
	for client := range room.clients {
		room.remove(client)
	}
}

func (app *application) webSocket(w http.ResponseWriter, r *http.Request) {
	upgrader := websocket.Upgrader{HandshakeTimeout: 5 * time.Second}
	conn, err := upgrader.Upgrade(w, r, w.Header().Clone())
	if err != nil {
		return
	}
	defer conn.Close()
	client := &chatClient{conn: conn, messages: make(chan string, 16)}
	if !app.chat.join(client) {
		return
	}
	defer app.chat.leave(client)
	go client.writeMessages()
	conn.SetReadLimit(4096)
	conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	})
	for {
		kind, raw, err := conn.ReadMessage()
		if err != nil {
			return
		}
		var message struct{ Name, Message string }
		if kind != websocket.TextMessage || json.Unmarshal(bytes.TrimSpace(raw), &message) != nil {
			continue
		}
		message.Name, message.Message = strings.TrimSpace(message.Name), strings.TrimSpace(message.Message)
		if message.Message == "" || utf8.RuneCountInString(message.Message) > 200 || utf8.RuneCountInString(message.Name) > 20 {
			continue
		}
		if message.Name == "" {
			message.Name = "ไม่ระบุชื่อ"
		}
		app.chat.broadcast(fmt.Sprintf(`<ul hx-swap-oob="beforeend:#chat-log"><li><strong>%s</strong> %s</li></ul>`,
			html.EscapeString(message.Name), html.EscapeString(message.Message)))
	}
}

func (client *chatClient) writeMessages() {
	defer client.conn.Close()
	ticker := time.NewTicker(25 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case message, ok := <-client.messages:
			if !ok {
				return
			}
			client.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if client.conn.WriteMessage(websocket.TextMessage, []byte(message)) != nil {
				return
			}
		case <-ticker.C:
			if client.conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)) != nil {
				return
			}
		}
	}
}
