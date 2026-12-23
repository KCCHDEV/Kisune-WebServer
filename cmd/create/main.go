// Command create scaffolds a Go application from a Kitsune checkout.
package main

import (
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/KCCHDEV/Kisune-WebServer/internal/output"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		if err != flag.ErrHelp {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
}

func run(args []string, stdout, stderr io.Writer) error {
	flags := flag.NewFlagSet("create", flag.ContinueOnError)
	flags.SetOutput(stderr)
	var p project
	flags.StringVar(&p.module, "module", "", "Go module path (default example.com/<directory>)")
	flags.StringVar(&p.name, "name", "", "display name (default directory name)")
	flags.StringVar(&p.preset, "preset", "blank", "blank or examples")
	flags.Usage = func() {
		fmt.Fprintln(stderr, "Usage: go run ./cmd/create [options] <new-directory>")
		flags.PrintDefaults()
	}
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 1 {
		return fmt.Errorf("expected one new directory; use -help for usage")
	}
	target, err := filepath.Abs(flags.Arg(0))
	if err != nil {
		return err
	}
	if p.name == "" {
		p.name = filepath.Base(target)
	}
	if p.module == "" {
		p.module = "example.com/" + strings.ToLower(filepath.Base(target))
	}
	files, err := projectFiles(os.DirFS("."), p)
	if err != nil {
		return err
	}
	if err := output.WriteTree(target, files); err != nil {
		return err
	}
	fmt.Fprintf(stdout, "Created %s (%s)\n", target, p.module)
	fmt.Fprintln(stdout, "From that directory, run go run ./cmd/dev")
	return nil
}
