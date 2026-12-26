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
	Metadata           Metadata
	// MetadataFor runs after the loader. Nonempty fields override Metadata.
	MetadataFor func(View) Metadata
	Wide        bool
	Render      func(View) templ.Component
	// GenerateStaticParams supplies route parameters at startup and static export.
	GenerateStaticParams func(context.Context) ([]map[string]string, error)
}

type Metadata struct {
	Canonical string
	Robots    string
	OpenGraph *OpenGraph
}

type OpenGraph struct {
	Title       string
	Description string
	Type        string
	URL         string
	Image       string
	ImageAlt    string
	SiteName    string
}

type Layout func(View, templ.Component) templ.Component
