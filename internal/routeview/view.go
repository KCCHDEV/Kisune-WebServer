package routeview

import (
	"context"
	"html/template"
	"net/url"

	"github.com/a-h/templ"
)

type PageRequest struct {
	Params map[string]string
	Query  url.Values
}

type View struct {
	PageRequest
	Project string
	Data    any
	Actions map[string]string
	Content template.HTML
	Status  int
	Export  bool
}

type Page struct {
	Title, Description string
	TitleFor           func(View) string
	Wide               bool
	Render             func(View) templ.Component
	// GenerateStaticParams supplies route parameters at startup and static export.
	GenerateStaticParams func(context.Context) ([]map[string]string, error)
}

type Layout func(View, templ.Component) templ.Component
