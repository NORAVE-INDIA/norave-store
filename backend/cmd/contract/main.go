// Command contract writes the snapshot of Mission Control's public views as
// the store sees them: go run ./cmd/contract
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/config"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/contract"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/logging"
)

func main() {
	if err := run(); err != nil {
		slog.Error("contract snapshot failed", "error", err)
		os.Exit(1)
	}
}

func run() error {
	if err := config.LoadDotEnv(".env"); err != nil {
		return err
	}
	logging.Init(logging.OptionsFromEnv("STORE", "36", os.Getenv))
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is empty")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return fmt.Errorf("parse database url: %w", err)
	}
	// Plain protocol so the pooled URL works too.
	cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer func() { _ = conn.Close(context.Background()) }()

	text, err := contract.Snapshot(ctx, conn, contract.MCPublicSchemas, contract.MCPublicHeader)
	if err != nil {
		return err
	}
	if err := os.WriteFile(contract.MCPublicFile, []byte(text), 0o644); err != nil { //nolint:gosec // a committed text file
		return fmt.Errorf("write %s: %w", contract.MCPublicFile, err)
	}
	slog.Info("Contract snapshot written", "file", contract.MCPublicFile)
	return nil
}
