// Command devmail runs the stand-in inbox on this computer, so sign in by email code can be walked in a browser
// without sending real email. It listens only on 127.0.0.1 and refuses to start outside development. Point the store
// at it with DEV_MAIL_ADDR=127.0.0.1:8191 in backend/.env, then read the codes at http://127.0.0.1:8192.
//
//	go run ./cmd/devmail
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/account/fakemail"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/config"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

const (
	smtpAddr = "127.0.0.1:8191"
	webAddr  = "127.0.0.1:8192"
)

func main() {
	if err := config.LoadDotEnv(".env"); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	logging.Init(logging.OptionsFromEnv("MAIL", "36", os.Getenv))
	env := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENV")))
	if env != "" && env != config.EnvDevelopment {
		slog.Error("The stand-in inbox only runs in development", "app_env", env)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// Each email also shows in the npm run norave terminal; the code is in the subject, so it can be read right there.
	inbox := &fakemail.Inbox{OnMail: func(m fakemail.Message) {
		slog.Info("mail caught", "to", m.To, "subject", m.Subject, "page", "http://"+webAddr)
	}}
	l, err := (&net.ListenConfig{}).Listen(ctx, "tcp", smtpAddr)
	if err != nil {
		slog.Error("Stand-in inbox could not listen", "err", err)
		os.Exit(1)
	}
	go func() {
		if err := inbox.Serve(ctx, l); err != nil {
			slog.Error("Stand-in inbox stopped", "err", err)
			stop()
		}
	}()
	srv := &http.Server{Addr: webAddr, Handler: inbox.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		<-ctx.Done()
		_ = srv.Close()
	}()
	slog.Info("server started", "name", "Stand-in inbox", "smtp", smtpAddr, "page", "http://"+webAddr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("Stand-in inbox page stopped", "err", err)
		os.Exit(1)
	}
}
