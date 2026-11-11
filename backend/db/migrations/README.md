# Store migrations

Goose SQL files, named `NNNNN_what_it_does.sql`, each with `-- +goose Up` and `-- +goose Down`.
Only the `commerce` and `analytics` schemas belong here. Run with `go run ./cmd/migrate up|down|status`.
The first migrations arrive in step S2 (database foundation).
