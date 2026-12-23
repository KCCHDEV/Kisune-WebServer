package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"path"
	"slices"
	"strconv"
	"strings"

	"github.com/KCCHDEV/Kisune-WebServer/internal/output"
)

type staticLink struct {
	URL   string
	Label string
}

func exportSite(ctx context.Context, target string) error {
	routes, err := fs.Sub(assets, "templates/routes")
	if err != nil {
		return err
	}
	public, err := fs.Sub(assets, "public")
	if err != nil {
		return err
	}
	files, count, err := buildStaticSite(ctx, routes, public, assetCatalog)
	if err != nil {
		return err
	}
	if err := output.WriteTree(target, files); err != nil {
		return err
	}
	fmt.Printf("Exported %d static routes to %s\n", count, target)
	return nil
}

func buildStaticSite(ctx context.Context, source, public fs.FS, catalog func() staticCatalog) (map[string][]byte, int, error) {
	files := make(map[string][]byte)
	funcs := maps.Clone(templateFunctions)
	funcs["image"] = exportedImage(ctx, catalog, files)
	document, err := parseViews(funcs)
	if err != nil {
		return nil, 0, err
	}
	routes, err := discoverRoutes(source, funcs)
	if err != nil {
		return nil, 0, err
	}
	links := make([]staticLink, 0)
	for _, route := range routes {
		route.document = document
		paths, err := route.staticPaths()
		if err != nil {
			return nil, 0, err
		}
		if len(links)+len(paths) > maxPrerenderPages {
			return nil, 0, fmt.Errorf("prerender: maximum is %d pages", maxPrerenderPages)
		}
		for _, item := range paths {
			if err := ctx.Err(); err != nil {
				return nil, 0, err
			}
			name := path.Join(strings.TrimPrefix(item.path, "/"), "index.html")
			if strings.HasPrefix(name, "public/") || strings.HasPrefix(name, "_kitsune/") || strings.HasPrefix(name, "404.html/") {
				return nil, 0, fmt.Errorf("export %s conflicts with a reserved output path", item.escaped)
			}
			if _, exists := files[name]; exists {
				return nil, 0, fmt.Errorf("multiple routes export %s", item.escaped)
			}
			data := routeData{pageRequest: pageRequest{Params: item.params}, Export: true}
			body, err := route.render(ctx, data, pageModule{})
			if err != nil {
				return nil, 0, fmt.Errorf("export %s: %w", item.escaped, err)
			}
			if len(body) > maxCachedPageBytes {
				return nil, 0, fmt.Errorf("export %s exceeds %d bytes", item.escaped, maxCachedPageBytes)
			}
			files[name] = body
			links = append(links, staticLink{URL: item.escaped, Label: item.path})
		}
	}
	if len(links) == 0 {
		return nil, 0, errors.New("no pages selected for export; add prerender: true to a page's route.json")
	}
	if _, exists := files["index.html"]; !exists {
		slices.SortFunc(links, func(a, b staticLink) int { return strings.Compare(a.URL, b.URL) })
		files["index.html"], err = renderPageBytes(document, page{Title: "หน้าที่เผยแพร่", View: "static-index", Data: links, Export: true})
		if err != nil {
			return nil, 0, err
		}
	}
	files["404.html"], err = renderPageBytes(document, page{Title: "ไม่พบหน้า", View: "error", Data: "ไม่พบหน้า", Export: true})
	if err != nil {
		return nil, 0, err
	}
	err = fs.WalkDir(public, ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		body, err := fs.ReadFile(public, name)
		if err != nil {
			return err
		}
		files["public/"+name] = body
		return nil
	})
	if err != nil {
		return nil, 0, err
	}
	return files, len(links), nil
}

func exportedImage(ctx context.Context, catalog func() staticCatalog, files map[string][]byte) func(string, ...int) (imageProps, error) {
	optimizer := newImageOptimizer(ctx, catalog)
	return func(name string, widths ...int) (imageProps, error) {
		return buildImageVariants(catalog(), name, widths, func(name string, asset staticAsset, info imageInfo, width int) (string, error) {
			format := info.format
			if format == "webp" {
				format = "png"
			}
			file := path.Join("_kitsune/image", imageVersion+"-"+asset.version, strconv.Itoa(width), name+"."+format)
			if _, exists := files[file]; !exists {
				height, err := outputHeight(info, width)
				if err != nil {
					return "", err
				}
				body, err := optimizer.resize(ctx, asset.content.identity.body, width, height, format)
				if err != nil {
					return "", fmt.Errorf("export image %s at %dpx: %w", name, width, err)
				}
				files[file] = body
			}
			return assetURLPath("/", file), nil
		})
	}
}
