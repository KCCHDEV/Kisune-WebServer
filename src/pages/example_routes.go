package pages

import (
	"context"
	"strconv"

	"github.com/a-h/templ"

	"github.com/KCCHDEV/Kisune-WebServer/internal/exampledata"
	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/docs"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/products"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/routing"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/routing/files"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/stream"
)

func ExamplePages(name string) map[string]routeview.Page {
	return map[string]routeview.Page{
		"index.templ": {Wide: true, Render: func(routeview.View) templ.Component { return Home(name) }},
		"templ.templ": {Title: "Templ", Render: func(routeview.View) templ.Component { return TemplDemo() }},
		"docs/page.templ": {
			Title: "เอกสาร", Description: "เอกสาร Kitsune",
			Render: func(view routeview.View) templ.Component { return docs.Index(view.Export) },
		},
		"docs/guides.templ":  {Title: "คู่มือ", Render: func(view routeview.View) templ.Component { return docs.Guide(view.Export) }},
		"docs/layouts.templ": {Title: "Layouts", Render: func(routeview.View) templ.Component { return docs.Layouts() }},
		"docs/loaders.templ": {Title: "Loaders", Render: func(routeview.View) templ.Component { return docs.Loaders() }},
		"docs/routing.templ": {Title: "Routing", Render: func(routeview.View) templ.Component { return docs.Routing() }},
		"docs/todos.templ": {
			Title: "Server actions",
			Render: func(view routeview.View) templ.Component {
				return docs.Todos(view.Data.([]exampledata.Todo), view.Actions)
			},
		},
		"examples/products/catalog.templ": {
			Title: "รายการสินค้า",
			Render: func(view routeview.View) templ.Component {
				return products.Catalog(view.Data.([]exampledata.Product), view.Query.Get("category"))
			},
		},
		"examples/products/param_id.templ": {
			TitleFor: func(view routeview.View) string { return view.Data.(exampledata.Product).Name },
			Render:   func(view routeview.View) templ.Component { return products.Detail(view.Data.(exampledata.Product)) },
		},
		"examples/products/error.templ": {
			Title: "โหลดสินค้าไม่สำเร็จ", Render: func(routeview.View) templ.Component { return products.Failure() },
		},
		"examples/products/not-found.templ": {
			Title: "ไม่พบสินค้า", Render: func(routeview.View) templ.Component { return products.NotFound() },
		},
		"examples/stream/page.templ": {
			Title: "จำนวนสินค้า", Render: func(view routeview.View) templ.Component { return stream.Page(view.Data.(int)) },
		},
		"examples/stream/loading.templ": {
			Title: "จำนวนสินค้า", Render: func(routeview.View) templ.Component { return stream.Loading() },
		},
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
			Render: func(view routeview.View) templ.Component { return routing.PathParameter(view.Params["id"]) },
		},
		"examples/routing/files/catchall_path.templ": {
			Title: "Wildcard route", Render: func(view routeview.View) templ.Component { return files.CatchAll(view.Params["path"]) },
		},
	}
}

func ExampleLayouts() map[string]routeview.Layout {
	return map[string]routeview.Layout{
		"docs/layout.templ":            func(_ routeview.View, content templ.Component) templ.Component { return docs.Layout(content) },
		"examples/stream/layout.templ": func(_ routeview.View, content templ.Component) templ.Component { return stream.Layout(content) },
	}
}
