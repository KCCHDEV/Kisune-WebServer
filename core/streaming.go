package core

import (
	"bytes"
	"context"
	"fmt"
	"log"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/a-h/templ"
)

const (
	streamDelay        = 40 * time.Millisecond
	streamRenderLimit  = 15 * time.Second
	streamWriteLimit   = 5 * time.Second
	streamStatusHeader = "X-Kitsune-Stream-Status"
)

type streamResult struct {
	page page
	err  error
}

func supportsFlush(w http.ResponseWriter) bool {
	for {
		switch writer := w.(type) {
		case interface{ FlushError() error }, http.Flusher:
			return true
		case interface{ Unwrap() http.ResponseWriter }:
			w = writer.Unwrap()
		default:
			return false
		}
	}
}

func (route routeTemplate) serveStream(appCtx context.Context, w http.ResponseWriter, r *http.Request, data PageView, module PageModule) {
	w.Header().Set("Cache-Control", "no-store")
	ctx, cancel := context.WithTimeout(r.Context(), streamRenderLimit)
	defer cancel()
	stop := context.AfterFunc(appCtx, cancel)
	defer stop()

	results := make(chan streamResult, 1)
	// Loading templates and application loaders may read the inputs concurrently.
	renderData := data
	renderData.Params = maps.Clone(data.Params)
	renderData.Query = maps.Clone(data.Query)
	for key, values := range renderData.Query {
		renderData.Query[key] = slices.Clone(values)
	}
	go func() {
		p, err := route.renderPage(ctx, renderData, module)
		results <- streamResult{page: p, err: err}
	}()
	timer := time.NewTimer(streamDelay)
	defer timer.Stop()
	select {
	case result := <-results:
		route.writeStreamBuffered(w, r, data, result)
		return
	case <-ctx.Done():
		route.writeError(w, r, data, ctx.Err())
		return
	case <-timer.C:
	}

	loadingData := data
	loadingData.Status = http.StatusOK
	pending, err := route.loading.render(route.viewContext(ctx), route.site, loadingData, "")
	if err != nil {
		log.Printf("%s %s: rendering loading template: %v", r.Method, r.URL.Path, err)
		route.waitForBuffered(ctx, w, r, data, results)
		return
	}
	templates := route.viewTemplates()
	pending.Metadata = mergeMetadata(route.component.Metadata, pending.Metadata)
	if route.component.Title != "" {
		pending.Title = route.component.Title
	}
	if route.component.Description != "" {
		pending.Description = route.component.Description
	}
	p := route.site.preparePage(pending)
	loading := streamLoading(route.site.viewComponent(templates, p.View, p.Data))
	if templates.Lookup("stream-loading") != nil {
		loading = route.site.viewComponent(templates, "stream-loading", p.Data)
	}
	prefix, closing, err := route.site.documentParts(ctx, templates, p, loading)
	if err != nil {
		route.waitForBuffered(ctx, w, r, data, results)
		return
	}
	select {
	case result := <-results:
		route.writeStreamBuffered(w, r, data, result)
		return
	case <-ctx.Done():
		route.writeError(w, r, data, ctx.Err())
		return
	default:
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Add("Trailer", streamStatusHeader)
	controller := http.NewResponseController(w)
	_ = controller.SetWriteDeadline(time.Now().Add(streamWriteLimit))
	if _, err := w.Write(append(prefix, '\n')); err != nil || controller.Flush() != nil {
		return
	}
	_ = controller.SetWriteDeadline(time.Time{})

	var result streamResult
	select {
	case result = <-results:
	case <-ctx.Done():
		if r.Context().Err() != nil {
			return
		}
		result.err = ctx.Err()
	}
	status := http.StatusOK
	if result.err != nil {
		var custom bool
		result.page, status, custom = route.errorPage(r, data, result.err)
		if !custom {
			message := "ไม่พบหน้า"
			if status >= 500 {
				log.Printf("%s %s: %v", r.Method, r.URL.Path, result.err)
				message = "โหลดหน้าไม่สำเร็จ"
			}
			result.page = page{Title: http.StatusText(status), View: "error", Data: message}
		}
	}
	final := route.site.preparePage(result.page)
	var suffix bytes.Buffer
	var content templ.Component
	if templates.Lookup("stream-result") != nil {
		content = route.site.viewComponent(templates, "stream-result", final)
	} else {
		content = streamContent(final, route.site.viewComponent(templates, final.View, final.Data), route.site.assetURL("stream.js"))
	}
	// Render a timeout error after the loader context expires.
	renderErr := content.Render(r.Context(), &suffix)
	if renderErr == nil {
		if templates.Lookup("footer") != nil {
			renderErr = templates.ExecuteTemplate(&suffix, "footer", final)
		} else {
			_, renderErr = suffix.Write(closing)
		}
	}
	if renderErr != nil {
		log.Printf("%s %s: render streamed content: %v", r.Method, r.URL.Path, renderErr)
		status = http.StatusInternalServerError
		suffix.Reset()
		fmt.Fprint(&suffix, `<div data-kitsune-stream-result><p>โหลดหน้าไม่สำเร็จ</p></div></main></body></html>`)
	}
	_ = controller.SetWriteDeadline(time.Now().Add(streamWriteLimit))
	if _, err := w.Write(suffix.Bytes()); err == nil {
		w.Header().Set(streamStatusHeader, strconv.Itoa(status))
	}
}

func (route routeTemplate) waitForBuffered(ctx context.Context, w http.ResponseWriter, r *http.Request, data PageView, results <-chan streamResult) {
	select {
	case result := <-results:
		route.writeStreamBuffered(w, r, data, result)
	case <-ctx.Done():
		route.writeError(w, r, data, ctx.Err())
	}
}

func (route routeTemplate) writeStreamBuffered(w http.ResponseWriter, r *http.Request, data PageView, result streamResult) {
	if result.err != nil {
		route.writeError(w, r, data, result.err)
		return
	}
	body, err := route.site.renderPageBytes(r.Context(), route.viewTemplates(), result.page)
	if err != nil {
		route.writeError(w, r, data, err)
		return
	}
	writeHTML(w, http.StatusOK, body, nil)
}
