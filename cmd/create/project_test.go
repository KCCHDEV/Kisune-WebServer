package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/KCCHDEV/Kisune-WebServer/internal/output"
)

func TestProjectPresets(t *testing.T) {
	source := fstest.MapFS{
		"go.mod":                       {Data: []byte("module example.com/kitsune\n\ngo 1.25.0\n")},
		".env":                         {Data: []byte("private")},
		"data.sqlite":                  {Data: []byte("private")},
		"public/.private.json":         {Data: []byte("private")},
		"public/app.css":               {Data: []byte("body {}")},
		"public/bench.js":              {Data: []byte("example")},
		"public/home.js":               {Data: []byte("example")},
		"public/home.css":              {Data: []byte("example")},
		"public/kitsune.jpg":           {Data: []byte("example")},
		"templates/routing.json":       {Data: []byte("{}")},
		"src/components/site.html":     {Data: []byte("<h1>Site</h1>")},
		"src/pages/example/index.html": {Data: []byte("<h1>Example</h1>")},
	}
	for _, name := range append(append([]string(nil), sourceFiles...), exampleSources...) {
		source[name] = &fstest.MapFile{Data: []byte("fixture")}
	}
	source["project.go"].Data = []byte("const projectName = \"Kitsune\"")
	source["core/export.go"].Data = []byte("import \"example.com/kitsune/internal/output\"")
	for _, preset := range []string{"blank", "examples"} {
		t.Run(preset, func(t *testing.T) {
			files, err := projectFiles(source, project{name: "My App", module: "example.com/app", preset: preset})
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(string(files["go.mod"]), "module example.com/app") ||
				!strings.Contains(string(files["project.go"]), `projectName = "My App"`) ||
				!strings.Contains(string(files["core/export.go"]), `"example.com/app/internal/output"`) {
				t.Fatal("project identity was not applied")
			}
			for _, name := range []string{".env", "data.sqlite", "public/.private.json"} {
				if _, ok := files[name]; ok {
					t.Errorf("copied %s", name)
				}
			}
			for _, name := range []string{"public/bench.js", "public/home.js", "public/home.css", "public/kitsune.jpg", "src/pages/example/index.html", "core/server_test.go"} {
				if _, ok := files[name]; ok != (preset == "examples") {
					t.Errorf("unexpected example file %s in %s preset", name, preset)
				}
			}
			if preset == "blank" && (len(files["src/pages/index.templ"]) == 0 || len(files["core/starter_test.go"]) == 0) {
				t.Fatal("blank starter is missing its home page or smoke test")
			}
		})
	}
}

func TestWriteProjectWillNotOverwriteAndCleansFailedCreation(t *testing.T) {
	parent := t.TempDir()
	target := filepath.Join(parent, "new")
	if err := output.WriteTree(target, map[string][]byte{"public/site.txt": []byte("original")}); err != nil {
		t.Fatal(err)
	}
	if err := output.WriteTree(target, map[string][]byte{"public/site.txt": []byte("replacement")}); err == nil {
		t.Fatal("an existing target was accepted")
	}
	if data, err := os.ReadFile(filepath.Join(target, "public", "site.txt")); err != nil || string(data) != "original" {
		t.Fatalf("existing project changed: %q %v", data, err)
	}
	broken := filepath.Join(parent, "broken")
	if err := output.WriteTree(broken, map[string][]byte{"same": nil, "same/file": nil}); err == nil {
		t.Fatal("an invalid file layout was accepted")
	}
	if _, err := os.Stat(broken); !os.IsNotExist(err) {
		t.Fatalf("failed creation left its target directory: %v", err)
	}
}

func TestDistributionSourcesExist(t *testing.T) {
	source := os.DirFS("../..")
	for _, name := range append(append([]string(nil), sourceFiles...), exampleSources...) {
		if _, err := fs.Stat(source, name); err != nil {
			t.Errorf("generator source %s: %v", name, err)
		}
	}
}
