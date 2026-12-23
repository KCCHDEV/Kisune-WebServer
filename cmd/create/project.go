package main

import (
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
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
	".gitignore", "LICENSE", "go.sum", "api.go", "benchmark.go", "cache.go",
	"demos.go", "file_routes.go", "images.go", "main.go", "openapi.go", "pages.go", "server.go",
	"static.go", "store.go", "cmd/dev/main.go",
}

var exampleTests = []string{
	"file_routes_test.go", "images_test.go", "performance_test.go", "revalidation_test.go",
	"server_test.go", "store_benchmark_test.go", "store_test.go",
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
	if err := mod.AddModuleStmt(p.module); err != nil {
		return nil, err
	}
	// The generator is part of the distribution checkout.
	if err := mod.DropRequire("golang.org/x/mod"); err != nil {
		return nil, err
	}
	mod.Cleanup()
	moduleFile, err = mod.Format()
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{
		"go.mod":     moduleFile,
		"project.go": fmt.Appendf(nil, "package main\n\nconst projectName = %q\n\nvar exampleFeatures = %t\n\n// projectModules binds application-specific loaders and actions to route.json.\nfunc (app *application) projectModules() map[string]pageModule {\n\treturn nil\n}\n", p.name, examples),
		"README.md":  fmt.Appendf(nil, "# %s\n\nRun from this directory with Go 1.25 or newer.\n\n```sh\ngo run ./cmd/dev\ngo test ./...\ngo build .\n```\n\nEdit pages in `templates/routes` and assets in `public`. Register your Go loaders and actions in `projectModules` in `project.go`, then reference them from a page's `route.json`.\n\nSee the [Kitsune documentation](https://github.com/KCCHDEV/Kisune-WebServer) for page modules, actions, and caching.\n", p.name),
	}
	sources := sourceFiles
	if examples {
		sources = append(slices.Clone(sources), exampleTests...)
	}
	for _, name := range sources {
		if err := copySource(source, name, files); err != nil {
			return nil, err
		}
	}
	binary := path.Base(p.module)
	files[".gitignore"] = fmt.Appendf(files[".gitignore"], "\n/%s\n/%s.exe\n", binary, binary)
	for _, dir := range []string{"public", "templates"} {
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
			return copySource(source, name, files)
		})
		if err != nil {
			return nil, err
		}
	}
	if !examples {
		for name, resource := range map[string]string{
			"templates/routes/page.html": "starter/page.html",
			"smoke_test.go":              "starter/smoke.go.txt",
		} {
			data, err := starter.ReadFile(resource)
			if err != nil {
				return nil, err
			}
			files[name] = data
		}
	}
	return files, nil
}

func keepAsset(name string, examples bool) bool {
	if !examples && (name == "public/bench.js" || name == "templates/benchmark.html" || name == "templates/demos.html") {
		return false
	}
	switch strings.ToLower(path.Ext(name)) {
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

func writeProject(target string, files map[string][]byte) (err error) {
	if err := os.Mkdir(target, 0755); err != nil {
		return fmt.Errorf("create %s: %w", target, err)
	}
	root, err := os.OpenRoot(target)
	if err != nil {
		_ = os.Remove(target)
		return err
	}
	var created []string
	defer func() {
		if err == nil {
			_ = root.Close()
			return
		}
		for i := len(created) - 1; i >= 0; i-- {
			_ = root.Remove(created[i])
		}
		_ = root.Close()
		_ = os.Remove(target)
	}()
	dirs := map[string]struct{}{}
	names := make([]string, 0, len(files))
	for name := range files {
		if !fs.ValidPath(name) || name == "." {
			return fmt.Errorf("invalid destination path %q", name)
		}
		names = append(names, name)
		for dir := path.Dir(name); dir != "."; dir = path.Dir(dir) {
			dirs[dir] = struct{}{}
		}
	}
	orderedDirs := make([]string, 0, len(dirs))
	for dir := range dirs {
		orderedDirs = append(orderedDirs, dir)
	}
	slices.Sort(orderedDirs)
	slices.Sort(names)
	for _, dir := range orderedDirs {
		if err := root.Mkdir(dir, 0755); err != nil {
			return err
		}
		created = append(created, dir)
	}
	for _, name := range names {
		file, err := root.OpenFile(name, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
		if err != nil {
			return err
		}
		created = append(created, name)
		_, writeErr := file.Write(files[name])
		if err := errors.Join(writeErr, file.Close()); err != nil {
			return err
		}
	}
	return nil
}
