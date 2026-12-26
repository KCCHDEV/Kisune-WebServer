package main

import (
	"io/fs"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

type fileStamp struct {
	modified time.Time
	size     int64
}

func sourceSnapshot() (map[string]fileStamp, error) {
	files := make(map[string]fileStamp)
	err := filepath.WalkDir(".", func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			switch entry.Name() {
			case "dist", "node_modules":
				return filepath.SkipDir
			}
			if path != "." && strings.HasPrefix(entry.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		name := filepath.ToSlash(path)
		if name == "src/pages/routes_gen.go" || strings.HasSuffix(name, "_templ.go") || strings.HasSuffix(name, "_test.go") {
			return nil
		}
		ext := filepath.Ext(name)
		if ext != ".go" && ext != ".templ" && name != "go.mod" && name != "go.sum" &&
			!strings.HasPrefix(name, "src/pages/") && !strings.HasPrefix(name, "src/components/") &&
			!strings.HasPrefix(name, "templates/") && !strings.HasPrefix(name, "public/") {
			return nil
		}
		info, err := entry.Info()
		if err == nil {
			files[name] = fileStamp{info.ModTime(), info.Size()}
		}
		return err
	})
	return files, err
}

func changedFiles(before, after map[string]fileStamp) []string {
	changed := make(map[string]struct{})
	for name, stamp := range after {
		if previous, found := before[name]; !found || previous != stamp {
			changed[name] = struct{}{}
		}
	}
	for name := range before {
		if _, found := after[name]; !found {
			changed[name] = struct{}{}
		}
	}
	return slices.Sorted(maps.Keys(changed))
}

func stylesheet(name string) bool {
	return strings.HasPrefix(name, "public/") && strings.HasSuffix(strings.ToLower(name), ".css")
}

func stylesOnly(changes []string, files map[string]fileStamp) bool {
	for _, name := range changes {
		if _, exists := files[name]; !exists || !stylesheet(name) {
			return false
		}
	}
	return len(changes) > 0
}
