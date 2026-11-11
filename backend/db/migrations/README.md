# Store migrations

Goose SQL files, named `NNNNN_what_it_does.sql`, each with `-- +goose Up` and `-- +goose Down`.

## Ownership

- This repo owns the schemas `commerce` and `analytics`, and nothing else. Never write a migration that touches a Mission Control schema.
- The roles are created once by `norave-workspace/08-strategy/tech/infra/neon-bootstrap.sh`. `store_migrator` owns the schemas and tables and runs migrations. `store_api` reads and writes rows. `mc_api` (Mission Control) can only read. `backup_reader` can only read, for backups.
- `order_owner` (no login) owns `commerce.transition_order`. It is a SECURITY DEFINER function that calls Mission Control's stock functions. Every such function sets `search_path = pg_catalog, pg_temp`, revokes execute from PUBLIC, then grants execute to named roles only.
- Orders and order lines are never deleted, and order events are append only for `store_api`. Status changes go through `commerce.transition_order`.

## Version table

Goose keeps its bookkeeping in `commerce.store_goose_db_version` (Mission Control uses `ops.mc_goose_db_version`), so the two apps never clash in the shared database.

## Running

`cmd/migrate` reads only `MIGRATION_DATABASE_URL`, the migrator role's direct URL. It never falls back to `DATABASE_URL`, because the app role cannot migrate.

```
go run ./cmd/migrate up | down | status | version | reset
```

`down` undoes one migration, `reset` undoes all of them. Run Mission Control's migrations first on a fresh database, because `transition_order` calls its stock functions when it runs.

## Reading Mission Control's data

The store reads only the `_v1` views in `catalog_public` and `content_public`. To change a view column, add a `_v2` view next to `_v1` (expand then contract), never edit `_v1`. `db/contract/mc_public_v1.sql` is a generated snapshot of those views. Refresh it with `go run ./cmd/contract` after Mission Control changes them.

## Database tests

They run on the shared Neon dev branch and are off unless asked:

```
NORAVE_DB_TESTS=1 go test ./db/...
```

They need `DATABASE_URL`, `MIGRATION_DATABASE_URL` and `PEER_DATABASE_URL` in `backend/.env`. Fixtures use random `test-` names and are removed afterwards. The stock lifecycle that writes stock movements is tested in the Mission Control repo, which can clean those up.

`NORAVE_DB_MIGRATION_CYCLE=1` also runs up, down to zero, up. That wipes this app's tables on dev, so seed again afterwards.
