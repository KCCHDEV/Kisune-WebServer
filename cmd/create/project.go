package main

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/mod/modfile"
	"golang.org/x/mod/module"
)

//go:embed starter
var starter embed.FS

type project struct {
	name, module, preset string
}

var sourceFiles = []string{
	".gitignore", "LICENSE", "go.sum", "main.go",
	"core/api.go", "core/app.go", "core/benchmark.go", "core/cache.go", "core/config.go", "core/data_cache.go", "core/dev_routes.go", "core/demos.go",
	"core/examples.go", "core/export.go", "core/file_routes.go", "core/http.go", "core/images.go", "core/jobs.go", "core/jwt.go",
	"core/load_once.go", "core/metadata.go", "core/openapi.go", "core/pages.go",
	"core/prerender.go", "core/project.go", "core/ratelimit.go", "core/routing.go", "core/server.go", "core/session.go", "core/static.go",
	"core/store.go", "core/streaming.go", "core/users.go", "core/document.templ", "core/document_templ.go",
	"core/site_views.templ", "core/site_views_templ.go", "core/demo_views.templ", "core/demo_views_templ.go",
	"core/benchmark_views.templ", "core/benchmark_views_templ.go", "internal/exampledata/data.go",
	"internal/routeview/view.go", "internal/routeview/assets.go",
	"core/ui/image.go", "core/ui/image.templ", "core/ui/image_templ.go", "src/api/hello.go", "internal/output/tree.go",
	"cmd/routes/main.go", "internal/routegen/generate.go", "internal/routetree/tree.go",
	"cmd/dev/main.go", "cmd/dev/watch.go", "cmd/dev/preview.go",
	"cmd/dev/client.js", "cmd/dev/dashboard.js", "cmd/dev/dashboard.css", "cmd/dev/inspector.js", "cmd/dev/inspector.css",
	"src/pages/templ.templ", "src/pages/templ_templ.go", "src/pages/templ.route.json",
}

var exampleSources = []string{
	"project.go", "src/pages/example_routes.go", "src/pages/routes_gen.go",
	"core/data_cache_test.go", "core/export_test.go", "core/file_routes_test.go", "core/images_test.go", "core/jobs_test.go", "core/jwt_test.go",
	"core/load_once_test.go", "core/metadata_test.go", "core/performance_test.go",
	"core/ratelimit_test.go", "core/revalidation_test.go", "core/routing_test.go", "core/server_test.go", "core/session_test.go", "core/store_benchmark_test.go",
	"core/store_test.go", "core/streaming_test.go",
}

func projectFiles(source fs.FS, p project) (map[string][]byte, error) {
	examples := p.preset == "examples"
	if p.preset != "blank" && !examples {
		return nil, fmt.Errorf("unknown preset %q; use blank or examples", p.preset)
	}
	if strings.TrimSpace(p.name) == "" || utf8.RuneCountInString(p.name) > 80 || strings.IndexFunc(p.name, unicode.IsControl) >= 0 {
		return nil, errors.New("use a display name from 1 to 80 characters")
	}
	if err := module.CheckPath(p.module); err != nil {
		return nil, fmt.Errorf("invalid Go module path: %w", err)
	}
	moduleFile, err := fs.ReadFile(source, "go.mod")
	if err != nil {
		return nil, fmt.Errorf("run this command from a Kitsune checkout: %w", err)
	}
	mod, err := modfile.Parse("go.mod", moduleFile, nil)
	if err != nil {
		return nil, err
	}
	if mod.Module == nil {
		return nil, errors.New("the source go.mod is missing a module path")
	}
	sourceImport := `"` + mod.Module.Mod.Path + "/"
	destinationImport := `"` + p.module + "/"
	if err := mod.AddModuleStmt(p.module); err != nil {
		return nil, err
	}
	mod.Cleanup()
	moduleFile, err = mod.Format()
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{
		"go.mod":    moduleFile,
		"README.md": fmt.Appendf(nil, "# %s\n\nRun from this directory with Go 1.25 or newer.\n\n```sh\ngo run ./cmd/dev\ngo test ./...\ngo build .\n```\n\nWrite pages in `src/pages/*.templ` and reusable UI in `src/components`. Pages and layouts register automatically from exported templ components. The dev server compiles templates when you edit them, updates CSS in the browser, and shows build errors. Open `/_kitsune/dev/` for file routes and recent requests. Run `go generate .` before a standalone build after editing templates.\n\nSee the [Kitsune documentation](https://github.com/KCCHDEV/Kisune-WebServer) for page modules, actions, and caching.\n", p.name),
	}
	sources := sourceFiles
	if examples {
		sources = append(slices.Clone(sources), exampleSources...)
	}
	for _, name := range sources {
		if err := copySource(source, name, files); err != nil {
			return nil, err
		}
		if strings.HasSuffix(name, ".go") || strings.HasSuffix(name, ".templ") {
			files[name] = bytes.ReplaceAll(files[name], []byte(sourceImport), []byte(destinationImport))
		}
	}
	binary := path.Base(p.module)
	files[".gitignore"] = fmt.Appendf(files[".gitignore"], "\n/%s\n/%s.exe\n", binary, binary)
	dirs := []string{"public", "templates", "src/components"}
	if examples {
		dirs = append(dirs, "src/pages")
	}
	for _, dir := range dirs {
		err := fs.WalkDir(source, dir, func(name string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if strings.HasPrefix(entry.Name(), ".") || entry.Type()&fs.ModeSymlink != 0 {
				if entry.IsDir() {
					return fs.SkipDir
				}
				return nil
			}
			if !examples && name == "templates/routes" {
				return fs.SkipDir
			}
			if entry.IsDir() || !keepAsset(name, examples) {
				return nil
			}
			if err := copySource(source, name, files); err != nil {
				return err
			}
			if strings.HasSuffix(name, ".go") || strings.HasSuffix(name, ".templ") {
				files[name] = bytes.ReplaceAll(files[name], []byte(sourceImport), []byte(destinationImport))
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	if !examples {
		for from, to := range map[string]string{
			"src/pages/templ.templ":      "src/pages/index.templ",
			"src/pages/templ_templ.go":   "src/pages/index_templ.go",
			"src/pages/templ.route.json": "src/pages/route.json",
		} {
			files[to] = files[from]
			delete(files, from)
		}
		config, err := starter.ReadFile("starter/project.go.txt")
		if err != nil {
			return nil, err
		}
		files["project.go"] = bytes.ReplaceAll(config, []byte("\"starter.local/"), []byte(destinationImport))
		registry, err := starter.ReadFile("starter/routes_gen.go.txt")
		if err != nil {
			return nil, err
		}
		files["src/pages/routes_gen.go"] = bytes.ReplaceAll(registry, []byte("\"starter.local/"), []byte(destinationImport))
		data, err := starter.ReadFile("starter/smoke.go.txt")
		if err != nil {
			return nil, err
		}
		files["core/starter_test.go"] = bytes.ReplaceAll(data, []byte("\"starter.local/"), []byte(destinationImport))
	}
	files["project.go"] = bytes.Replace(files["project.go"], []byte("const projectName = \"Kitsune\""), fmt.Appendf(nil, "const projectName = %q", p.name), 1)
	return files, nil
}

func keepAsset(name string, examples bool) bool {
	if !examples {
		switch name {
		case "public/bench.js", "public/home.js", "public/home.css", "public/kitsune.jpg",
			"public/show.js", "public/kitsune-hero.jpg", "public/kitsune-night.jpg", "public/kitsune-mask.png":
			return false
		}
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".templ":
		return true
	case ".go":
		return strings.HasSuffix(name, "_templ.go")
	case ".html", ".json", ".css", ".js", ".woff", ".woff2", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".avif", ".ico", ".gif", ".txt":
		return true
	default:
		return false
	}
}

func copySource(source fs.FS, name string, files map[string][]byte) error {
	if !fs.ValidPath(name) {
		return fmt.Errorf("invalid source path %q", name)
	}
	info, err := fs.Lstat(source, name)
	if err != nil {
		return fmt.Errorf("read Kitsune source: %w", err)
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("source %s is not a regular file", name)
	}
	data, err := fs.ReadFile(source, name)
	if err != nil {
		return err
	}
	files[name] = data
	return nil
}
