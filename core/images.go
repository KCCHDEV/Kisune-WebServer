package core

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
)

const (
	imageEndpoint = "/_kitsune/image/"
	// Bump the version when changing the bytes produced for an existing URL.
	imageVersion     = "1"
	imageJPEGQuality = 78
	maxSourceBytes   = 12 << 20
	maxSourcePixels  = 20_000_000
	maxOutputPixels  = 4_000_000
	maxImageBytes    = 2 << 20
	maxImageVariants = 48
)

var imageWidths = []int{320, 480, 640, 768, 960, 1280, 1600, 1920}
var errImageTooLarge = errors.New("image exceeds the optimization limits")
var errImageBusy = errors.New("image optimizer is busy")

type imageInfo struct {
	width, height int
	format        string
}

type imageProps = routeview.ImageSource

type imageOptimizer struct {
	ctx     context.Context
	assets  func() staticCatalog
	cache   *responseCache
	pending chan struct{}
	workers chan struct{}
}

func newImageOptimizer(ctx context.Context, catalog func() staticCatalog) *imageOptimizer {
	return &imageOptimizer{
		ctx: ctx, assets: catalog, cache: newBoundedResponseCache(maxImageVariants, maxImageBytes),
		pending: make(chan struct{}, 32), workers: make(chan struct{}, 2),
	}
}

func readImageInfo(source []byte) (imageInfo, error) {
	if len(source) > maxSourceBytes {
		return imageInfo{}, errImageTooLarge
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(source))
	if err != nil {
		return imageInfo{}, err
	}
	if cfg.Width < 1 || cfg.Height < 1 || cfg.Width > maxSourcePixels/cfg.Height {
		return imageInfo{}, errImageTooLarge
	}
	return imageInfo{width: cfg.Width, height: cfg.Height, format: format}, nil
}

func imageURL(name string, width int, version string) string {
	return assetURLPath(imageEndpoint, name) + "?w=" + strconv.Itoa(width) + "&v=" + imageVersion + "-" + version
}

func (site *site) responsiveImage(name string, widths ...int) (imageProps, error) {
	return imageVariants(site.catalog(), name, widths)
}

func imageVariants(catalog staticCatalog, name string, widths []int) (imageProps, error) {
	return buildImageVariants(catalog, name, widths, func(name string, asset staticAsset, _ imageInfo, width int) (string, error) {
		return imageURL(name, width, asset.version), nil
	})
}

type imageVariantBuilder func(string, staticAsset, imageInfo, int) (string, error)

func buildImageVariants(catalog staticCatalog, name string, widths []int, makeVariant imageVariantBuilder) (imageProps, error) {
	asset, ok := catalog.get(name)
	if !ok || asset.image == nil {
		return imageProps{}, fmt.Errorf("unknown JPEG, PNG, or WebP asset %q", name)
	}
	info, err := asset.image()
	if err != nil {
		return imageProps{}, fmt.Errorf("image %q: %w", name, err)
	}
	if len(widths) == 0 {
		widths = []int{320, 640, 960, 1280}
	} else {
		widths = slices.Clone(widths)
		slices.Sort(widths)
		widths = slices.Compact(widths)
	}
	props := imageProps{Width: info.width, Height: info.height}
	srcset := make([]string, 0, len(widths))
	for _, requested := range widths {
		if !slices.Contains(imageWidths, requested) {
			return imageProps{}, fmt.Errorf("unsupported image width %d", requested)
		}
	}
	for _, requested := range widths {
		width := min(requested, info.width)
		if width == info.width {
			original := assetURLPath("/public/", name) + "?v=" + asset.version
			srcset = append(srcset, original+" "+strconv.Itoa(width)+"w")
			if props.Src == "" {
				props.Src = original
			}
			break
		}
		if _, err := outputHeight(info, width); err != nil {
			break
		}
		variant, err := makeVariant(name, asset, info, width)
		if err != nil {
			return imageProps{}, err
		}
		if props.Src == "" {
			props.Src = variant
		}
		srcset = append(srcset, variant+" "+strconv.Itoa(width)+"w")
	}
	if props.Src == "" {
		props.Src = assetURLPath("/public/", name) + "?v=" + asset.version
	}
	props.Srcset = strings.Join(srcset, ", ")
	return props, nil
}

func outputHeight(info imageInfo, width int) (int, error) {
	// Use int64 to keep the intermediate product safe on 32-bit builds.
	height := max(1, int((int64(info.height)*int64(width)+int64(info.width)/2)/int64(info.width)))
	if width > maxOutputPixels/height {
		return 0, errImageTooLarge
	}
	return height, nil
}

func (o *imageOptimizer) serve(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("asset")
	asset, ok := o.assets().get(name)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if asset.image == nil {
		http.Error(w, "image type is not supported", http.StatusUnsupportedMediaType)
		return
	}
	query := r.URL.Query()
	width, err := strconv.Atoi(query.Get("w"))
	format := query.Get("f")
	if err != nil || !slices.Contains(imageWidths, width) || (format != "" && format != "jpeg" && format != "png") {
		http.Error(w, "invalid image width or format", http.StatusBadRequest)
		return
	}
	info, err := asset.image()
	if err != nil {
		http.Error(w, "image cannot be optimized", http.StatusUnprocessableEntity)
		return
	}
	if format == "" {
		format = info.format
		if format == "webp" && width < info.width {
			format = "png"
		}
	}
	width = min(width, info.width)
	if width == info.width && format == info.format {
		serveVersionedAsset(w, r, asset.content, imageVersion+"-"+asset.version)
		return
	}
	height, err := outputHeight(info, width)
	if err != nil {
		http.Error(w, "image dimensions exceed the optimization limits", http.StatusUnprocessableEntity)
		return
	}
	key := name + "\x00" + asset.version + "\x00" + strconv.Itoa(width) + format
	entry, status, err := o.cache.get(r.Context(), o.ctx, key,
		cachePolicy{fresh: 24 * time.Hour, contentName: "image." + format},
		func(ctx context.Context) ([]byte, error) {
			return o.resize(ctx, asset.content.identity.body, width, height, format)
		})
	if err != nil {
		if errors.Is(err, errImageBusy) || errors.Is(err, errImageTooLarge) || errors.Is(err, context.DeadlineExceeded) {
			w.Header().Set("Cache-Control", "no-store")
			http.Redirect(w, r, assetURLPath("/public/", name)+"?v="+asset.version, http.StatusTemporaryRedirect)
			return
		}
		if r.Context().Err() == nil {
			http.Error(w, "image cannot be optimized", http.StatusUnprocessableEntity)
		}
		return
	}
	w.Header().Set("X-Cache", status)
	serveVersionedAsset(w, r, entry.content, imageVersion+"-"+asset.version)
}

func (o *imageOptimizer) resize(ctx context.Context, source []byte, width, height int, format string) ([]byte, error) {
	select {
	case o.pending <- struct{}{}:
		defer func() { <-o.pending }()
	default:
		return nil, errImageBusy
	}
	select {
	case o.workers <- struct{}{}:
		defer func() { <-o.workers }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	original, _, err := image.Decode(bytes.NewReader(source))
	if err != nil {
		return nil, err
	}
	canvas := image.NewRGBA(image.Rect(0, 0, width, height))
	operation := draw.Src
	if format == "jpeg" {
		draw.Draw(canvas, canvas.Bounds(), &image.Uniform{C: color.White}, image.Point{}, draw.Src)
		operation = draw.Over
	}
	draw.ApproxBiLinear.Scale(canvas, canvas.Bounds(), original, original.Bounds(), operation, nil)
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	var output imageBuffer
	switch format {
	case "jpeg":
		err = jpeg.Encode(&output, canvas, &jpeg.Options{Quality: imageJPEGQuality})
	case "png":
		err = png.Encode(&output, canvas)
	default:
		return nil, fmt.Errorf("unsupported output image format %q", format)
	}
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return output.Bytes(), nil
}

type imageBuffer struct{ bytes.Buffer }

func (b *imageBuffer) Write(data []byte) (int, error) {
	if len(data) > maxImageBytes-b.Len() {
		return 0, errImageTooLarge
	}
	return b.Buffer.Write(data)
}
