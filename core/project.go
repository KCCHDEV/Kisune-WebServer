package core

import (
	"database/sql"
	"html/template"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"sync"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
)

// Project connects application code and embedded assets to the runtime.
type Project struct {
	Name string
	// SiteURL is the public origin used to resolve root-relative metadata URLs.
	SiteURL     string
	Examples    bool
	Files       fs.FS
	RegisterAPI func(*http.ServeMux)
	Modules     func(Services) map[string]PageModule
	Jobs        func(*JobQueue)
	Middleware  map[string]Middleware
	Pages       map[string]TemplPage
	Layouts     map[string]TemplLayout
}

// Services are available when configuring page loaders and actions.
type Services struct {
	DataCache      *DataCache
	Reader, Writer *sql.DB
	Jobs           *JobQueue
	Sessions       Sessions
	RevalidatePath func(string) int
	RevalidateTag  func(string) int
}

type site struct {
	project            Project
	siteURL            *url.URL
	catalog            func() staticCatalog
	templateFunctions  template.FuncMap
	views              *template.Template
	liveReloadRevision string
}

func newSite(project Project) (*site, error) {
	siteURL, err := parseSiteURL(project.SiteURL)
	if err != nil {
		return nil, err
	}
	s := &site{project: project, siteURL: siteURL}
	s.catalog = sync.OnceValue(func() staticCatalog { return loadAssetCatalog(project.Files) })
	s.templateFunctions = template.FuncMap{"asset": s.assetURL, "image": s.responsiveImage}
	views, err := parseViews(project.Files, s.templateFunctions)
	if err != nil {
		return nil, err
	}
	s.views = views
	if os.Getenv("NODE_ENV") != "production" {
		s.liveReloadRevision = os.Getenv("KITSUNE_DEV_RELOAD")
	}
	return s, nil
}

// TemplPage connects a path relative to src/pages with a compiled component.
type TemplPage = routeview.Page

// TemplLayout wraps the rendered page or nested layout.
type TemplLayout = routeview.Layout
