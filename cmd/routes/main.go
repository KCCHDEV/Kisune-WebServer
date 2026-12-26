package main

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"

	"golang.org/x/mod/modfile"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routegen"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	data, err := os.ReadFile("go.mod")
	if err != nil {
		return err
	}
	module := modfile.ModulePath(data)
	if module == "" {
		return errors.New("go.mod has no module path")
	}
	registry, err := routegen.Generate(os.DirFS("."), module)
	if err != nil {
		return err
	}
	current, err := os.ReadFile(routegen.Output)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err == nil && !bytes.HasPrefix(current, []byte(routegen.Header)) {
		return fmt.Errorf("%s is reserved for generated routes", routegen.Output)
	}
	if bytes.Equal(bytes.ReplaceAll(current, []byte("\r\n"), []byte("\n")), registry) {
		return nil
	}
	file, err := os.CreateTemp(filepath.Dir(routegen.Output), ".routes-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(registry)
	if err := errors.Join(writeErr, file.Close()); err != nil {
		return err
	}
	if err := os.Rename(file.Name(), routegen.Output); err != nil {
		return err
	}
	fmt.Printf("Generated %s\n", routegen.Output)
	return nil
}
