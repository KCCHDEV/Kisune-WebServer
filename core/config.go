package core

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type configuration struct {
	host, port, dbFile, adminKey                   string
	production, logRequests, serverTiming, metrics bool
	trustProxy, jobs                               bool
	maxBody                                        int64
	dbReaders                                      int
	sessionTTL, shutdownTimeout                    time.Duration
	allowedOrigins, corsOrigins                    []string
	corsCredentials                                bool
	rateLimit                                      *rateSpec
}

type rateSpec struct {
	max      int
	windowMs int64
}

func loadConfig() (configuration, error) {
	cfg := configuration{
		host: os.Getenv("HOST"), port: env("PORT", "3000"),
		dbFile: env("DB_FILE", "data.sqlite"), adminKey: os.Getenv("ADMIN_KEY"),
		production:  os.Getenv("NODE_ENV") == "production",
		logRequests: os.Getenv("LOG") != "0", serverTiming: os.Getenv("SERVER_TIMING") != "0",
		metrics:         os.Getenv("METRICS") == "1",
		trustProxy:      os.Getenv("TRUST_PROXY") == "1",
		jobs:            os.Getenv("JOBS") != "0",
		corsCredentials: os.Getenv("CORS_CREDENTIALS") == "1",
		allowedOrigins:  splitOrigins(os.Getenv("ALLOWED_ORIGINS")),
		corsOrigins:     splitOrigins(os.Getenv("CORS_ORIGINS")),
	}
	port, err := strconv.Atoi(cfg.port)
	if err != nil || port < 0 || port > 65535 {
		return cfg, errors.New("PORT is out of range")
	}
	bodyMB, err := positiveInt("MAX_BODY_MB", 16, 1024)
	if err != nil {
		return cfg, err
	}
	cfg.maxBody = int64(bodyMB) * 1024 * 1024
	cfg.dbReaders, err = strconv.Atoi(env("DB_READERS", "4"))
	if err != nil || cfg.dbReaders < 0 || cfg.dbReaders > 32 {
		return cfg, errors.New("DB_READERS is out of range")
	}
	ttl, err := positiveInt("SESSION_TTL", 604800, 31536000)
	if err != nil {
		return cfg, err
	}
	cfg.sessionTTL = time.Duration(ttl) * time.Second
	shutdown, err := positiveInt("SHUTDOWN_TIMEOUT_MS", 10000, 3600000)
	if err != nil {
		return cfg, err
	}
	cfg.shutdownTimeout = time.Duration(shutdown) * time.Millisecond
	if spec := os.Getenv("RATE_LIMIT"); spec != "" {
		parsed, ok := parseRate(spec)
		if !ok {
			return cfg, errors.New("RATE_LIMIT must look like 120/60")
		}
		cfg.rateLimit = &parsed
	}
	if !cfg.production && cfg.adminKey == "" {
		cfg.adminKey = "dev-secret"
	}
	if cfg.production && cfg.adminKey == "dev-secret" {
		return cfg, errors.New("set a distinct ADMIN_KEY in production")
	}
	return cfg, nil
}

func splitOrigins(value string) []string {
	var origins []string
	for _, origin := range strings.Split(value, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func positiveInt(name string, fallback, max int) (int, error) {
	value, err := strconv.Atoi(env(name, strconv.Itoa(fallback)))
	if err != nil || value < 1 || value > max {
		return 0, errors.New(name + " is out of range")
	}
	return value, nil
}
