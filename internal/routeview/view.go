package routeview

import (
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
}

type Layout func(View, templ.Component) templ.Component
