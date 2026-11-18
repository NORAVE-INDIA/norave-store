// Command devgoogle runs the stand-in Google on this computer, so sign in can be walked in a browser without a
// real Google account. It listens only on 127.0.0.1, refuses to start outside development, and uses the
// development sign in keys from backend/.env (GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET, any values).
// Point the store at it with GOOGLE_ISSUER=http://localhost:8190.
//
//	go run ./cmd/devgoogle
package main

import (
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account/fakegoogle"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/config"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

const addr = "127.0.0.1:8190"

func main() {
	if err := config.LoadDotEnv(".env"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	logging.Init(logging.OptionsFromEnv("GOOGLE", "35", os.Getenv))
	env := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	if env != "" && env != config.EnvDevelopment {
		slog.Error("The stand-in Google only runs in development", "app_env", env)
		os.Exit(1)
	}
	id, secret := strings.TrimSpace(os.Getenv("GOOGLE_OAUTH_CLIENT_ID")), strings.TrimSpace(os.Getenv("GOOGLE_OAUTH_CLIENT_SECRET"))
	if id == "" || secret == "" {
		slog.Error("Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env (any values) first")
		os.Exit(1)
	}
	fg := &fakegoogle.Server{Issuer: "http://localhost:8190", ClientID: id, ClientSecret: secret}
	srv := &http.Server{Addr: addr, Handler: fg, ReadHeaderTimeout: 5 * time.Second}
	slog.Info("server started", "name", "Stand-in Google", "addr", "http://localhost:8190")
	if err := srv.ListenAndServe(); err != nil {
		slog.Error("Stand-in Google stopped", "err", err)
		os.Exit(1)
	}
}
