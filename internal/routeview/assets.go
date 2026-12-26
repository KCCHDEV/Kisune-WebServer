package routeview

import "context"

type ImageSource struct {
	Src, Srcset   string
	Width, Height int
}

type ImageLookup func(string, ...int) (ImageSource, error)

type imageLookupKey struct{}

func WithImageLookup(ctx context.Context, lookup ImageLookup) context.Context {
	return context.WithValue(ctx, imageLookupKey{}, lookup)
}

func ImageLookupFrom(ctx context.Context) ImageLookup {
	lookup, _ := ctx.Value(imageLookupKey{}).(ImageLookup)
	return lookup
}
