package routetree

import (
	"errors"
	"fmt"
	"net/http"
	"path"
	"regexp"
	"strings"
)

var Name = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)
var parameter = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z_0-9]*$`)

type Kind uint8

const (
	Ignore Kind = iota
	Page
	Layout
	Boundary
)

func Hidden(name string) bool {
	return strings.HasPrefix(name, "_") || strings.HasPrefix(name, ".")
}

// File identifies route files. An empty segment denotes a directory's index.
func File(name string) (Kind, string) {
	ext := path.Ext(name)
	stem := strings.TrimSuffix(name, ext)
	if Hidden(name) || (ext != ".html" && ext != ".templ") ||
		(strings.Contains(stem, ".") && !strings.HasPrefix(stem, "[...")) {
		return Ignore, ""
	}
	switch stem {
	case "layout":
		return Layout, ""
	case "loading", "error", "not-found":
		return Boundary, ""
	case "index", "page":
		return Page, ""
	}
	if ext == ".templ" {
		if param, ok := strings.CutPrefix(stem, "param_"); ok {
			return Page, "[" + param + "]"
		}
		if param, ok := strings.CutPrefix(stem, "catchall_"); ok {
			return Page, "[..." + param + "]"
		}
	}
	return Page, stem
}

func Segment(name string) (segment, param string, err error) {
	if strings.HasPrefix(name, "(") && strings.HasSuffix(name, ")") && Name.MatchString(name[1:len(name)-1]) {
		return "", "", nil
	}
	if strings.HasPrefix(name, "[") && strings.HasSuffix(name, "]") {
		param, catchAll := strings.CutPrefix(name[1:len(name)-1], "...")
		if parameter.MatchString(param) {
			suffix := ""
			if catchAll {
				suffix = "..."
			}
			return "/{" + param + suffix + "}", param, nil
		}
	}
	if Name.MatchString(name) {
		return "/" + name, "", nil
	}
	return "", "", errors.New("use a URL segment, (group), [param], or [...param]")
}

func Append(pattern, name string, file bool) (string, string, error) {
	segment, param, err := Segment(name)
	if err != nil {
		return "", "", err
	}
	if file && segment == "" {
		return "", "", errors.New("route groups must be directories")
	}
	if segment != "" && strings.HasSuffix(pattern, "...}") {
		return "", "", errors.New("a catch-all route must be the last URL segment")
	}
	return pattern + segment, param, nil
}

func Index(pattern string) string {
	if pattern == "" {
		return "/{$}"
	}
	return pattern
}

type Entry struct {
	Pattern string
	Source  string
}

// Validate uses the same pattern rules as the HTTP router.
func Validate(entries []Entry) error {
	mux := http.NewServeMux()
	for i, entry := range entries {
		err := register(mux, entry)
		if err == nil {
			continue
		}
		if invalid := register(http.NewServeMux(), entry); invalid != nil {
			return fmt.Errorf("%s (%s): %w", entry.Source, entry.Pattern, invalid)
		}
		// Find the other file only on error. A valid route table is built once.
		for _, previous := range entries[:i] {
			pair := http.NewServeMux()
			_ = register(pair, previous)
			if intersection := register(pair, entry); intersection != nil {
				return fmt.Errorf("URL conflict between %s (%s) and %s (%s): %w",
					previous.Source, previous.Pattern, entry.Source, entry.Pattern, intersection)
			}
		}
		return fmt.Errorf("%s (%s): %w", entry.Source, entry.Pattern, err)
	}
	return nil
}

func register(mux *http.ServeMux, entry Entry) (err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			err = fmt.Errorf("%v", recovered)
		}
	}()
	mux.Handle("GET "+entry.Pattern, http.NotFoundHandler())
	return nil
}
