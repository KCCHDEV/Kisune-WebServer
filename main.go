package main

import (
	"context"
	"embed"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/KCCHDEV/Kisune-WebServer/core"
)

//go:embed public templates src/pages src/components
//go:generate go tool templ generate -path ./src
//go:generate go tool templ generate -path ./core
//go:generate go run ./cmd/routes
var assets embed.FS

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := core.Run(ctx, os.Args[1:], project(assets)); err != nil {
		log.Fatal(err)
	}
}
