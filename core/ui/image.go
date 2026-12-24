package ui

import (
	"context"
	"errors"
	"io"

	"github.com/KCCHDEV/Kisune-WebServer/internal/routeview"
	"github.com/a-h/templ"
)

// ImageOptions describes an image in public/. Use an empty Alt for decorative images.
type ImageOptions struct {
	Src      string
	Alt      string
	Sizes    string
	Class    string
	Widths   []int
	Priority bool
}

// Image renders a responsive local image in a Kitsune page or layout.
func Image(options ImageOptions) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		lookup := routeview.ImageLookupFrom(ctx)
		if lookup == nil {
			return errors.New("ui.Image needs a Kitsune page or layout render context")
		}
		image, err := lookup(options.Src, options.Widths...)
		if err != nil {
			return err
		}
		sizes := options.Sizes
		if sizes == "" {
			sizes = "100vw"
		}
		loading, priority := "lazy", "auto"
		if options.Priority {
			loading, priority = "eager", "high"
		}
		return imageElement(image, options.Alt, sizes, options.Class, loading, priority).Render(ctx, w)
	})
}
