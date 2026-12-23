package main

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func makeImageAsset(t testing.TB, width, height int, format string) staticAsset {
	t.Helper()
	canvas := image.NewNRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			alpha := uint8(255)
			if format == "png" && x < width/2 {
				alpha = 0
			}
			canvas.SetNRGBA(x, y, color.NRGBA{
				R: uint8(x%128 + y%128), G: uint8(x / 8), B: uint8(y / 4), A: alpha,
			})
		}
	}
	var buffer bytes.Buffer
	var err error
	if format == "jpeg" {
		err = jpeg.Encode(&buffer, canvas, &jpeg.Options{Quality: 92})
	} else {
		err = png.Encode(&buffer, canvas)
	}
	if err != nil {
		t.Fatal(err)
	}
	return newStaticAsset("asset."+format, buffer.Bytes())
}

func imageHandler(t testing.TB, name string, asset staticAsset) (*imageOptimizer, http.Handler) {
	t.Helper()
	o := newImageOptimizer(context.Background(), func() staticCatalog {
		return staticCatalog{name: func() staticAsset { return asset }}
	})
	mux := http.NewServeMux()
	mux.HandleFunc("GET "+imageEndpoint+"{asset...}", o.serve)
	return o, mux
}

func TestOptimizedImageHTTP(t *testing.T) {
	asset := makeImageAsset(t, 800, 400, "png")
	name := "media/test.png"
	_, handler := imageHandler(t, name, asset)
	url := imageURL(name, 320, asset.version)
	miss := request(t, handler, "GET", url, "", nil, 200)
	if miss.Header().Get("Content-Type") != "image/png" || miss.Header().Get("X-Cache") != "MISS" ||
		!strings.Contains(miss.Header().Get("Cache-Control"), "immutable") {
		t.Fatalf("unexpected image headers %v", miss.Header())
	}
	output, format, err := image.Decode(bytes.NewReader(miss.Body.Bytes()))
	if err != nil || format != "png" || output.Bounds().Dx() != 320 || output.Bounds().Dy() != 160 {
		t.Fatalf("unexpected decoded image: %s, %v", format, err)
	}
	if _, _, _, alpha := output.At(20, 20).RGBA(); alpha != 0 {
		t.Fatalf("PNG variant did not retain transparency: %d", alpha)
	}
	jpg := request(t, handler, "GET", url+"&f=jpeg", "", nil, 200)
	opaque, format, err := image.Decode(bytes.NewReader(jpg.Body.Bytes()))
	if err != nil || format != "jpeg" || opaque.Bounds() != output.Bounds() || jpg.Header().Get("ETag") == miss.Header().Get("ETag") {
		t.Fatalf("unexpected JPEG conversion: %s, %v", format, err)
	}
	if red, _, _, _ := opaque.At(20, 20).RGBA(); red < 65000 {
		t.Fatalf("JPEG conversion did not use a white background: red=%d", red)
	}
	hit := request(t, handler, "GET", url, "", nil, 200)
	if hit.Header().Get("X-Cache") != "HIT" || !bytes.Equal(hit.Body.Bytes(), miss.Body.Bytes()) {
		t.Fatal("identical request did not reuse the encoded image")
	}
	request(t, handler, "GET", url, "", map[string]string{"If-None-Match": hit.Header().Get("ETag")}, 304)
	request(t, handler, "GET", imageEndpoint+"media/test.png?w=321", "", nil, 400)
	request(t, handler, "GET", imageEndpoint+"..%2fgo.mod?w=320", "", nil, 404)
	unscaled := request(t, handler, "GET", imageURL(name, 960, asset.version), "", nil, 200)
	if !bytes.Equal(unscaled.Body.Bytes(), asset.content.identity.body) {
		t.Fatal("an oversized requested width should return the original image")
	}
}

func TestResponsiveImageUsesActualWidths(t *testing.T) {
	asset := makeImageAsset(t, 800, 400, "jpeg")
	name := "art/a,b c.jpg"
	props, err := imageVariants(staticCatalog{name: func() staticAsset { return asset }}, name, []int{960, 320, 640, 320})
	if err != nil {
		t.Fatal(err)
	}
	if props.Width != 800 || props.Height != 400 || !strings.HasPrefix(props.Src, imageEndpoint+"art/a%2Cb%20c.jpg?w=320") {
		t.Fatalf("unexpected image props: %+v", props)
	}
	if strings.Count(props.Srcset, "320w") != 1 || !strings.Contains(props.Srcset, "640w") ||
		!strings.Contains(props.Srcset, "800w") || strings.Contains(props.Srcset, "960w") {
		t.Fatalf("unexpected responsive candidates: %s", props.Srcset)
	}
}

func TestImageQueueFallsBackWithoutCachingRedirect(t *testing.T) {
	asset := makeImageAsset(t, 800, 400, "jpeg")
	o, handler := imageHandler(t, "photo.jpg", asset)
	for range cap(o.pending) {
		o.pending <- struct{}{}
	}
	url := imageURL("photo.jpg", 320, asset.version)
	fallback := request(t, handler, "GET", url, "", nil, 307)
	if fallback.Header().Get("Cache-Control") != "no-store" || !strings.HasPrefix(fallback.Header().Get("Location"), "/public/photo.jpg?v=") {
		t.Fatalf("unexpected overload fallback %v", fallback.Header())
	}
	<-o.pending
	request(t, handler, "GET", url, "", nil, 200)
}

func BenchmarkImageVariant(b *testing.B) {
	asset := makeImageAsset(b, 1600, 1000, "jpeg")
	o, handler := imageHandler(b, "photo.jpg", asset)
	ctx := context.Background()
	b.Run("ResizeAndEncode", func(b *testing.B) {
		b.ReportAllocs()
		for b.Loop() {
			body, err := o.resize(ctx, asset.content.identity.body, 640, 400, "jpeg")
			if err != nil {
				b.Fatal(err)
			}
			if len(body) >= len(asset.content.identity.body) {
				b.Fatal("variant is larger than source fixture")
			}
		}
	})
	b.Run("CachedHTTP", func(b *testing.B) {
		req := httptest.NewRequest("GET", imageURL("photo.jpg", 640, asset.version), nil)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, req)
		if response.Code != 200 {
			b.Fatalf("image status: %d", response.Code)
		}
		b.ReportAllocs()
		for b.Loop() {
			handler.ServeHTTP(httptest.NewRecorder(), req)
		}
		b.ReportMetric(float64(response.Body.Len()), "variant-bytes")
		b.ReportMetric(float64(len(asset.content.identity.body)), "source-bytes")
	})
}
