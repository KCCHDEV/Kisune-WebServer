package core

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"path"
	"strings"
	"unicode"
)

type routingConfig struct {
	Headers   []routeHeaderConfig   `json:"headers"`
	Redirects []routeRedirectConfig `json:"redirects"`
	Rewrites  []routeRewriteConfig  `json:"rewrites"`
}

type routeHeaderConfig struct {
	Source  string            `json:"source"`
	Headers map[string]string `json:"headers"`
}

type routeRedirectConfig struct {
	Source      string `json:"source"`
	Destination string `json:"destination"`
	Permanent   bool   `json:"permanent"`
}

type routeRewriteConfig struct {
	Source      string `json:"source"`
	Destination string `json:"destination"`
}

type RoutingRules struct {
	headers   []routeHeaders
	redirects map[string]routeRedirect
	rewrites  map[string]url.URL
}

type routeHeaders struct {
	path    string
	subtree bool
	headers map[string]string
}

type routeRedirect struct {
	to     url.URL
	status int
}

func LoadRoutingRules(source fs.FS, name string) (RoutingRules, error) {
	data, err := fs.ReadFile(source, name)
	if errors.Is(err, fs.ErrNotExist) {
		return RoutingRules{}, nil
	}
	if err != nil {
		return RoutingRules{}, err
	}
	rules, err := CompileRoutingRules(data)
	if err != nil {
		return RoutingRules{}, fmt.Errorf("%s: %w", name, err)
	}
	return rules, nil
}

func CompileRoutingRules(data []byte) (RoutingRules, error) {
	var config *routingConfig
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&config); err != nil {
		return RoutingRules{}, err
	}
	if config == nil {
		return RoutingRules{}, errors.New("expected a JSON object")
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return RoutingRules{}, errors.New("expected a single JSON object")
	}
	rules := RoutingRules{
		redirects: make(map[string]routeRedirect, len(config.Redirects)),
		rewrites:  make(map[string]url.URL, len(config.Rewrites)),
	}
	for _, entry := range config.Headers {
		prefix, subtree := strings.CutSuffix(entry.Source, "/*")
		if prefix == "" && subtree {
			prefix = "/"
		}
		source, err := localRouteURL(prefix)
		if err != nil {
			return RoutingRules{}, err
		}
		headers := make(map[string]string, len(entry.Headers))
		for key, value := range entry.Headers {
			name := http.CanonicalHeaderKey(key)
			if !validRouteHeader(name, value) {
				return RoutingRules{}, fmt.Errorf("invalid response header %q", key)
			}
			if _, exists := headers[name]; exists {
				return RoutingRules{}, fmt.Errorf("duplicate response header %q", name)
			}
			headers[name] = value
		}
		rules.headers = append(rules.headers, routeHeaders{path: source.EscapedPath(), subtree: subtree, headers: headers})
	}
	for _, entry := range config.Redirects {
		source, destination, err := routePair(entry.Source, entry.Destination)
		if err != nil {
			return RoutingRules{}, err
		}
		if _, exists := rules.redirects[source]; exists {
			return RoutingRules{}, fmt.Errorf("duplicate redirect from %s", source)
		}
		status := http.StatusTemporaryRedirect
		if entry.Permanent {
			status = http.StatusPermanentRedirect
		}
		rules.redirects[source] = routeRedirect{to: destination, status: status}
	}
	for _, entry := range config.Rewrites {
		source, destination, err := routePair(entry.Source, entry.Destination)
		if err != nil {
			return RoutingRules{}, err
		}
		_, rewrite := rules.rewrites[source]
		_, redirect := rules.redirects[source]
		if rewrite || redirect {
			return RoutingRules{}, fmt.Errorf("duplicate redirect or rewrite from %s", source)
		}
		rules.rewrites[source] = destination
	}
	checked := make(map[string]bool, len(rules.redirects))
	for source := range rules.redirects {
		if checked[source] {
			continue
		}
		visited := map[string]bool{}
		for current := source; ; {
			redirect, ok := rules.redirects[current]
			if !ok || checked[current] {
				break
			}
			if visited[current] {
				return RoutingRules{}, fmt.Errorf("redirect cycle involving %s", current)
			}
			visited[current] = true
			current = redirect.to.EscapedPath()
		}
		for current := range visited {
			checked[current] = true
		}
	}
	return rules, nil
}

func routePair(from, to string) (string, url.URL, error) {
	source, err := localRouteURL(from)
	if err != nil {
		return "", url.URL{}, err
	}
	destination, err := localRouteURL(to)
	if err != nil {
		return "", url.URL{}, err
	}
	if source.EscapedPath() == destination.EscapedPath() {
		return "", url.URL{}, fmt.Errorf("source and destination are the same: %s", from)
	}
	return source.EscapedPath(), destination, nil
}

func localRouteURL(value string) (url.URL, error) {
	parsed, err := url.ParseRequestURI(value)
	if err == nil && strings.HasPrefix(value, "/") && !strings.HasPrefix(parsed.Path, "//") &&
		!strings.ContainsAny(parsed.Path, "\\?#*{}") && strings.IndexFunc(parsed.Path, unicode.IsControl) < 0 &&
		!strings.ContainsAny(value, "#\r\n\t") &&
		parsed.RawQuery == "" && !parsed.ForceQuery &&
		(parsed.Path == "/" || path.Clean(parsed.Path) == strings.TrimSuffix(parsed.Path, "/")) {
		return *parsed, nil
	}
	return url.URL{}, fmt.Errorf("expected a local path without a query: %q", value)
}

func validRouteHeader(name, value string) bool {
	switch name {
	case "", "Connection", "Content-Length", "Keep-Alive", "Proxy-Connection", "Trailer", "Transfer-Encoding", "Upgrade":
		return false
	}
	for _, ch := range name {
		if (ch < 'a' || ch > 'z') && (ch < 'A' || ch > 'Z') && (ch < '0' || ch > '9') &&
			!strings.ContainsRune("!#$%&'*+-.^`_|~", ch) {
			return false
		}
	}
	for _, ch := range value {
		if ch < 32 && ch != '\t' || ch == 127 {
			return false
		}
	}
	return true
}

func (rules RoutingRules) Empty() bool {
	return len(rules.headers) == 0 && len(rules.redirects) == 0 && len(rules.rewrites) == 0
}

func (rules RoutingRules) Apply(w http.ResponseWriter, r *http.Request) *http.Request {
	source := r.URL.EscapedPath()
	for _, rule := range rules.headers {
		if source != rule.path && (!rule.subtree || !strings.HasPrefix(source, strings.TrimSuffix(rule.path, "/")+"/")) {
			continue
		}
		for name, value := range rule.headers {
			if name == "Vary" {
				w.Header().Add(name, value)
			} else {
				w.Header().Set(name, value)
			}
		}
	}
	if redirect, ok := rules.redirects[source]; ok {
		to := redirect.to
		to.RawQuery, to.ForceQuery = r.URL.RawQuery, r.URL.ForceQuery
		http.Redirect(w, r, to.RequestURI(), redirect.status)
		return nil
	}
	if to, ok := rules.rewrites[source]; ok {
		rewritten := new(http.Request)
		*rewritten = *r
		target := *r.URL
		target.Path, target.RawPath = to.Path, to.RawPath
		rewritten.URL, rewritten.RequestURI = &target, target.RequestURI()
		return rewritten
	}
	return r
}
