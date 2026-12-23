package main

import (
	"io/fs"

	"github.com/KCCHDEV/Kisune-WebServer/core"
	"github.com/KCCHDEV/Kisune-WebServer/src/api"
	"github.com/KCCHDEV/Kisune-WebServer/src/pages"
)

const projectName = "Kitsune"

func project(assets fs.FS) core.Project {
	return core.Project{
		Name: projectName, Examples: true, Files: assets, RegisterAPI: api.Register,
		Pages: pages.ExamplePages(projectName), Layouts: pages.ExampleLayouts(),
	}
}
