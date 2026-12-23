// Package output writes a generated file tree without replacing an existing destination.
package output

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
)

func WriteTree(target string, files map[string][]byte) (err error) {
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
		if err != nil {
			for i := len(created) - 1; i >= 0; i-- {
				_ = root.Remove(created[i])
			}
		}
		_ = root.Close()
		if err != nil {
			_ = os.Remove(target)
		}
	}()
	dirs := map[string]struct{}{}
	names := make([]string, 0, len(files))
	for name := range files {
		if !fs.ValidPath(name) || name == "." || !filepath.IsLocal(filepath.FromSlash(name)) {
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
