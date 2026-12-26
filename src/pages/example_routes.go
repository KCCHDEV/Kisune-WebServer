package pages

import (
	"context"
	"strconv"

	"github.com/KCCHDEV/Kisune-WebServer/internal/exampledata"
	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
)

func ExamplePages() map[string]routeview.Page {
	pages := GeneratedPages()
	metadata := map[string]routeview.Page{
		"index.templ": {
			Title: "Full-stack framework for Go", Wide: true, Description: "Kitsune เป็นเฟรมเวิร์ก Full-stack บน Go ลองใช้ file routing, streaming SSR, caching และ JSON API จากเบราว์เซอร์",
			Metadata: routeview.Metadata{Canonical: "/", Robots: "index, follow", OpenGraph: &routeview.OpenGraph{Image: "/public/kitsune.jpg", ImageAlt: "จิ้งจอก Kitsune"}},
		},
		"tour.templ": {
			Title: "เว็บเซิร์ฟเวอร์ Go", Description: "Kitsune เสิร์ฟหน้า templ, JSON, SQLite และตัวอย่างที่รันได้จากโปรเซสเดียว",
			Wide: true,
			Metadata: routeview.Metadata{
				Canonical: "/tour", Robots: "index, follow",
				OpenGraph: &routeview.OpenGraph{
					Title:       "Kitsune เว็บเซิร์ฟเวอร์ Go",
					Description: "เปิดตัวอย่างหน้า templ, streaming, แคช และ API จากเซิร์ฟเวอร์เดียว",
				},
			},
		},
		"templ.templ":     {Title: "Templ"},
		"docs/page.templ": {Title: "เอกสาร", Description: "เอกสาร Kitsune"},
		"docs/guides.templ": {
			Title: "คู่มือ", Description: "คู่มือการพัฒนาเว็บด้วย Kitsune",
			Metadata: routeview.Metadata{
				Canonical: "/docs/guides", Robots: "index, follow",
				OpenGraph: &routeview.OpenGraph{Title: "คู่มือ Kitsune"},
			},
		},
		"docs/layouts.templ":              {Title: "Layouts"},
		"docs/loaders.templ":              {Title: "Loaders"},
		"docs/routing.templ":              {Title: "Routing"},
		"docs/todos.templ":                {Title: "Server actions"},
		"examples/products/catalog.templ": {Title: "รายการสินค้า"},
		"examples/products/param_id.templ": {
			TitleFor: func(view routeview.View) string { return view.Data.(exampledata.Product).Name },
		},
		"examples/products/error.templ":     {Title: "โหลดสินค้าไม่สำเร็จ"},
		"examples/products/not-found.templ": {Title: "ไม่พบสินค้า"},
		"examples/stream/page.templ":        {Title: "จำนวนสินค้า"},
		"examples/stream/loading.templ":     {Title: "จำนวนสินค้า"},
		"examples/routing/param_id.templ": {
			Title: "Path parameter",
			GenerateStaticParams: func(_ context.Context) ([]map[string]string, error) {
				ids := []int{42, 64}
				params := make([]map[string]string, 0, len(ids))
				for _, id := range ids {
					params = append(params, map[string]string{"id": strconv.Itoa(id)})
				}
				return params, nil
			},
		},
		"examples/routing/files/catchall_path.templ": {Title: "Wildcard route"},
	}
	for filename, entry := range metadata {
		if generated, exists := pages[filename]; exists {
			entry.Render = generated.Render
			pages[filename] = entry
		}
	}
	return pages
}
