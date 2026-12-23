package main

import (
	"io/fs"

	"github.com/a-h/templ"

	"github.com/KCCHDEV/Kisune-WebServer/core"
	"github.com/KCCHDEV/Kisune-WebServer/src/api"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/routing"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages/examples/routing/files"
)

const projectName = "Kitsune"

func project(assets fs.FS) core.Project {
	return core.Project{
		Name: projectName, Examples: true, Files: assets, RegisterAPI: api.Register,
		Pages: map[string]core.TemplPage{
			"index.templ": {Wide: true, Render: func(core.PageView) templ.Component { return pages.Home(projectName) }},
			"templ.templ": {Title: "Templ", Render: func(core.PageView) templ.Component { return pages.TemplDemo() }},
			"examples/routing/param_id.templ": {
				Title: "Path parameter", Render: func(view core.PageView) templ.Component { return routing.PathParameter(view.Params["id"]) },
			},
			"examples/routing/files/catchall_path.templ": {
				Title: "Wildcard route", Render: func(view core.PageView) templ.Component { return files.CatchAll(view.Params["path"]) },
			},
		},
	}
}
