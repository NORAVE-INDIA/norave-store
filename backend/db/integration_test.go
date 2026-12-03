package db

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/pressly/goose/v3"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/contract"
)

// Database tests for the store. They run on the shared Neon dev branch, so
// they only touch rows they create (random test- names) and remove them again.
//
// Off unless NORAVE_DB_TESTS=1. NORAVE_DB_MIGRATION_CYCLE=1 also runs the
// up, down to zero, up cycle, which wipes the store's tables on dev.
//
// Cleanup limits: the store migrator owns commerce, so it removes orders.
// Catalog fixtures (products and variants with stock) are made and removed
// with Mission Control's migrator, PEER_MIGRATION_DATABASE_URL, because the
// peer app role mc_api may not write stock or delete them. When that variable
// is unset, the tests that need a fixture skip. The paid path of
// transition_order is not run here. The full stock lifecycle is tested in
// Mission Control.

const (
	opTimeout = 30 * time.Second
)

var mcSchemaList = []string{"catalog", "catalog_public", "content", "content_public", "admin", "ops", "finance", "vault"}

// dbEnv holds one connection per role.
type dbEnv struct {
	api      *pgx.Conn // store_api, the app role
	migrator *pgx.Conn // store_migrator, owns commerce and analytics
	peer     *pgx.Conn // mc_api, the other app's role
	// peerMig is Mission Control's migrator, which owns catalog. It makes and removes test products and variants,
	// because mc_api may not write stock or delete them. Nil when PEER_MIGRATION_DATABASE_URL is not set.
	peerMig *pgx.Conn
}

func TestDatabase(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1 to run them on the dev branch")
	}
	// Does not override variables already set.
	_ = godotenv.Load(filepath.Join("..", ".env"))
	env := connectAll(t)

	if !relationExists(t, env.api, "commerce", "orders") {
		t.Fatal("the store tables are missing: run go run ./cmd/migrate up first")
	}
	if !relationExists(t, env.api, "catalog", "variants") || !relationExists(t, env.api, "catalog_public", "variants_v1") {
		t.Skip("Mission Control tables are missing: run the other repo's migrations first")
	}

	t.Run("store_api_privileges", func(t *testing.T) { testAPIPrivileges(t, env) })
	t.Run("site_draft_function", func(t *testing.T) { testSiteDraftFunction(t, env) })
	t.Run("no_function_open_to_everyone", func(t *testing.T) { testNoPublicFunctions(t, env) })
	t.Run("store_api_cannot_read_vault_items", func(t *testing.T) { testVaultItemsDenied(t, env) })
	t.Run("store_migrator_privileges", func(t *testing.T) { testMigratorPrivileges(t, env) })
	t.Run("mission_control_cannot_read_bag_keys", func(t *testing.T) { testBagKeysHidden(t, env) })
	t.Run("append_only", func(t *testing.T) { testAppendOnly(t, env) })
	t.Run("transition_order", func(t *testing.T) { testTransitionOrder(t, env) })
	t.Run("contract_snapshot", func(t *testing.T) { testContract(t, env) })
	if os.Getenv("NORAVE_DB_MIGRATION_CYCLE") == "1" {
		t.Run("migrations_cycle", func(t *testing.T) { testMigrationCycle(t) })
	}
}

// connectAll opens one simple protocol connection per role (simple protocol
// works through the pooler and keeps error codes intact).
func connectAll(t *testing.T) dbEnv {
	t.Helper()
	open := func(name string) *pgx.Conn {
		url := os.Getenv(name)
		if url == "" {
			if name == "PEER_MIGRATION_DATABASE_URL" {
				return nil // optional, the tests that need it skip
			}
			t.Fatalf("%s is empty: it is needed when NORAVE_DB_TESTS=1", name)
		}
		cfg, err := pgx.ParseConfig(url)
		if err != nil {
			t.Fatalf("%s is not a valid database url", name)
		}
		cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
		ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
		defer cancel()
		conn, err := pgx.ConnectConfig(ctx, cfg)
		if err != nil {
			t.Fatalf("connect with %s: %v", name, err)
		}
		t.Cleanup(func() { _ = conn.Close(context.Background()) })
		return conn
	}
	return dbEnv{api: open("DATABASE_URL"), migrator: open("MIGRATION_DATABASE_URL"), peer: open("PEER_DATABASE_URL"), peerMig: open("PEER_MIGRATION_DATABASE_URL")}
}

func tctx(t *testing.T) context.Context {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
	t.Cleanup(cancel)
	return ctx
}

func randHex(t *testing.T, n int) string {
	t.Helper()
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		t.Fatalf("random: %v", err)
	}
	return hex.EncodeToString(b)
}

// relationExists reads pg_class, which needs no privileges on the relation.
func relationExists(t *testing.T, c *pgx.Conn, schema, name string) bool {
	t.Helper()
	var ok bool
	err := c.QueryRow(tctx(t), `SELECT EXISTS (
		SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = $1 AND c.relname = $2)`, schema, name).Scan(&ok)
	if err != nil {
		t.Fatalf("look up %s.%s: %v", schema, name, err)
	}
	return ok
}

// pgCode returns the SQLSTATE of err, or "" when err is nil or not a database error.
func pgCode(err error) string {
	var pe *pgconn.PgError
	if errors.As(err, &pe) {
		return pe.Code
	}
	return ""
}

func wantCode(t *testing.T, err error, code string) {
	t.Helper()
	if got := pgCode(err); got != code {
		t.Fatalf("want SQLSTATE %s, got %q (error: %v)", code, got, err)
	}
}

// listPrivs returns "schema.table (PRIV)" for every table in schemas where the
// current role holds one of privs.
func listPrivs(t *testing.T, c *pgx.Conn, schemas []string, privs []string, relkinds string) []string {
	t.Helper()
	rows, err := c.Query(tctx(t), fmt.Sprintf(`
		SELECT n.nspname || '.' || c.relname, p
		FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		CROSS JOIN unnest($2::text[]) AS p
		WHERE n.nspname = ANY($1::text[]) AND c.relkind IN (%s)
		  AND pg_catalog.has_table_privilege(current_user, c.oid, p)
		ORDER BY 1, 2`, relkinds), schemas, privs)
	if err != nil {
		t.Fatalf("list privileges: %v", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var tbl, p string
		if err := rows.Scan(&tbl, &p); err != nil {
			t.Fatalf("scan: %v", err)
		}
		out = append(out, fmt.Sprintf("%s (%s)", tbl, p))
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read privileges: %v", err)
	}
	return out
}

func noSchemaCreate(t *testing.T, c *pgx.Conn, schemas []string) {
	t.Helper()
	var bad []string
	err := c.QueryRow(tctx(t), `
		SELECT coalesce(array_agg(nspname ORDER BY nspname), '{}')
		FROM pg_catalog.pg_namespace
		WHERE nspname = ANY($1::text[])
		  AND pg_catalog.has_schema_privilege(current_user, oid, 'CREATE')`, schemas).Scan(&bad)
	if err != nil {
		t.Fatalf("check schema create: %v", err)
	}
	if len(bad) > 0 {
		t.Errorf("should not be able to create in: %s", strings.Join(bad, ", "))
	}
}

func allSchemas(t *testing.T, c *pgx.Conn) []string {
	t.Helper()
	var out []string
	err := c.QueryRow(tctx(t), `
		SELECT array_agg(nspname ORDER BY nspname) FROM pg_catalog.pg_namespace
		WHERE nspname NOT LIKE 'pg\_%' AND nspname <> 'information_schema'`).Scan(&out)
	if err != nil {
		t.Fatalf("list schemas: %v", err)
	}
	return out
}

// execInTx runs sql in a transaction that is always rolled back.
func execInTx(t *testing.T, c *pgx.Conn, sqlText string) error {
	t.Helper()
	ctx := tctx(t)
	tx, err := c.Begin(ctx)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	_, err = tx.Exec(ctx, sqlText)
	return err
}

func testAPIPrivileges(t *testing.T, env dbEnv) {
	const tableKinds = "'r', 'p', 'v', 'm', 'f'"
	if got := listPrivs(t, env.api, mcSchemaList, []string{"INSERT", "UPDATE", "DELETE", "TRUNCATE"}, tableKinds); len(got) > 0 {
		t.Errorf("store_api can write Mission Control tables: %v", got)
	}

	// SELECT is allowed on vault.store_secrets and the public views only.
	got := listPrivs(t, env.api, []string{"catalog", "content", "admin", "ops", "finance", "vault"}, []string{"SELECT"}, tableKinds)
	for _, g := range got {
		if g != "vault.store_secrets (SELECT)" {
			t.Errorf("store_api can read a private table: %s", g)
		}
	}
	if len(got) != 1 {
		t.Errorf("store_api should read exactly vault.store_secrets among private tables, got %v", got)
	}

	for _, view := range []string{"catalog_public.products_v1", "catalog_public.variants_v1", "content_public.site_v1"} {
		var n int
		if err := env.api.QueryRow(tctx(t), "SELECT count(*) FROM "+view).Scan(&n); err != nil {
			t.Errorf("store_api cannot read %s: %v", view, err)
		}
	}
	// Every view in the public schemas must be readable.
	pub := listPrivs(t, env.api, []string{"catalog_public", "content_public"}, []string{"SELECT"}, "'v'")
	var views int
	if err := env.api.QueryRow(tctx(t), `SELECT count(*) FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname IN ('catalog_public', 'content_public') AND c.relkind = 'v'`).Scan(&views); err != nil {
		t.Fatalf("count views: %v", err)
	}
	if len(pub) != views || views == 0 {
		t.Errorf("store_api can read %d of %d public views", len(pub), views)
	}

	wantCode(t, execInTx(t, env.api,
		"INSERT INTO catalog.products (slug, name) VALUES ('test-denied', 'denied')"), "42501")
	_, err := env.api.Exec(tctx(t), "SELECT 1 FROM admin.staff_users")
	wantCode(t, err, "42501")

	noSchemaCreate(t, env.api, allSchemas(t, env.api))
}

// testVaultItemsDenied checks the business records table directly. The generic
// check above would also catch it, but this one names the table and says why.
func testVaultItemsDenied(t *testing.T, env dbEnv) {
	if !relationExists(t, env.api, "vault", "items") {
		t.Skip("vault.items does not exist yet: run Mission Control's migrations (step S4b) and rerun")
	}
	_, err := env.api.Exec(tctx(t), "SELECT 1 FROM vault.items LIMIT 1")
	wantCode(t, err, "42501")
	_, err = env.api.Exec(tctx(t), "SELECT value_ciphertext, wrapped_key FROM vault.items LIMIT 1")
	wantCode(t, err, "42501")
	var can bool
	if err := env.api.QueryRow(tctx(t),
		"SELECT has_table_privilege(current_user, 'vault.items', 'SELECT')").Scan(&can); err != nil {
		t.Fatalf("privilege check: %v", err)
	}
	if can {
		t.Error("store_api must not hold SELECT on vault.items")
	}
}

// testBagKeysHidden: Mission Control reads bags for Bags left behind, but never the key that opens one. It is granted
// the other columns one by one, so a whole-table grant added later would show up here.
func testBagKeysHidden(t *testing.T, env dbEnv) {
	var tableRead, keyRead, ageRead bool
	if err := env.api.QueryRow(tctx(t), `SELECT
		has_table_privilege('mc_api', 'commerce.bags', 'SELECT'),
		has_column_privilege('mc_api', 'commerce.bags', 'key_hash', 'SELECT'),
		has_column_privilege('mc_api', 'commerce.bags', 'expires_at', 'SELECT')`).Scan(&tableRead, &keyRead, &ageRead); err != nil {
		t.Fatalf("privilege check: %v", err)
	}
	if tableRead || keyRead {
		t.Errorf("mc_api can read the bag keys (table %v, key_hash %v)", tableRead, keyRead)
	}
	if !ageRead {
		t.Error("mc_api lost the bag columns Bags left behind needs")
	}
	if env.peer != nil {
		wantCode(t, execInTx(t, env.peer, "SELECT key_hash FROM commerce.bags LIMIT 1"), "42501")
	}
}

func testMigratorPrivileges(t *testing.T, env dbEnv) {
	noSchemaCreate(t, env.migrator, mcSchemaList)
	wantCode(t, execInTx(t, env.migrator, "CREATE TABLE catalog.x (id int)"), "42501")
	wantCode(t, execInTx(t, env.migrator, "ALTER TABLE catalog.products ADD COLUMN x int"), "42501")
}

func testAppendOnly(t *testing.T, env dbEnv) {
	// Privilege is checked before any row is touched, so WHERE false is enough.
	wantCode(t, execInTx(t, env.api, "UPDATE commerce.order_events SET note = 'x' WHERE false"), "42501")
	wantCode(t, execInTx(t, env.api, "DELETE FROM commerce.order_events WHERE false"), "42501")
	wantCode(t, execInTx(t, env.api, "DELETE FROM commerce.orders WHERE false"), "42501")
	wantCode(t, execInTx(t, env.api, "DELETE FROM commerce.order_lines WHERE false"), "42501")
	// Status, version, timestamps and fulfilment change only through
	// transition_order, which also writes the order history.
	for _, col := range []string{"status = 'paid'", "version = 99", "paid_at = now()", "courier = 'x'", "number = 'x'"} {
		wantCode(t, execInTx(t, env.api, "UPDATE commerce.orders SET "+col+" WHERE false"), "42501")
	}
	wantCode(t, execInTx(t, env.api, "UPDATE commerce.order_lines SET unit_price_paise = 1 WHERE false"), "42501")
	wantCode(t, execInTx(t, env.api,
		"INSERT INTO commerce.order_events (order_id, to_status, actor) VALUES ('00000000-0000-7000-8000-000000000001', 'paid', 'store')"), "42501")
	// What checkout fills in before payment stays editable.
	if err := execInTx(t, env.api, "UPDATE commerce.orders SET total_paise = total_paise, email = email WHERE false"); err != nil {
		t.Errorf("store_api should update checkout columns: %v", err)
	}
	if err := execInTx(t, env.api, "UPDATE commerce.order_lines SET reservation_id = reservation_id WHERE false"); err != nil {
		t.Errorf("store_api should update order_lines.reservation_id: %v", err)
	}
}

// catalogFixture is an active product with one variant, made through Mission Control's migrator, because the
// peer app role may not write stock or delete products and variants.
type catalogFixture struct{ productID, variantID string }

func newCatalogFixture(t *testing.T, env dbEnv, stock int) catalogFixture {
	t.Helper()
	if env.peerMig == nil {
		t.Skip("PEER_MIGRATION_DATABASE_URL is not set: it is Mission Control's migrator url, needed to create and remove test products with stock")
	}
	r := randHex(t, 6)
	var f catalogFixture
	err := env.peerMig.QueryRow(tctx(t),
		"INSERT INTO catalog.products (slug, name, status) VALUES ($1, $2, 'active') RETURNING id::text",
		"test-"+r, "Test product "+r).Scan(&f.productID)
	if err != nil {
		t.Fatalf("create test product: %v", err)
	}
	err = env.peerMig.QueryRow(tctx(t),
		"INSERT INTO catalog.variants (product_id, sku, price_paise, stock_on_hand) VALUES ($1::uuid, $2, 149900, $3) RETURNING id::text",
		f.productID, "TEST-"+strings.ToUpper(r), stock).Scan(&f.variantID)
	if err != nil {
		t.Fatalf("create test variant: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
		defer cancel()
		for _, q := range []string{
			"DELETE FROM catalog.stock_movements WHERE variant_id = $1::uuid",
			"DELETE FROM catalog.stock_reservations WHERE variant_id = $1::uuid",
			"DELETE FROM catalog.variants WHERE id = $1::uuid",
		} {
			if _, err := env.peerMig.Exec(ctx, q, f.variantID); err != nil {
				t.Errorf("clean up test variant (%s): %v", q, err)
			}
		}
		if _, err := env.peerMig.Exec(ctx, "DELETE FROM catalog.products WHERE id = $1::uuid", f.productID); err != nil {
			t.Errorf("clean up test product: %v", err)
		}
	})
	return f
}

// newOrder creates a pending order with one reserved line through store_api
// and removes it as the store migrator when the test ends.
func newOrder(t *testing.T, env dbEnv, f catalogFixture) (orderID, reservationID string) {
	t.Helper()
	err := env.api.QueryRow(tctx(t),
		`INSERT INTO commerce.orders (email, subtotal_paise, total_paise) VALUES ($1, 149900, 149900) RETURNING id::text`,
		"test-"+randHex(t, 6)+"@example.invalid").Scan(&orderID)
	if err != nil {
		t.Fatalf("create test order: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), opTimeout)
		defer cancel()
		for _, q := range []string{
			"DELETE FROM commerce.order_events WHERE order_id = $1::uuid",
			"DELETE FROM commerce.order_lines WHERE order_id = $1::uuid",
			"DELETE FROM commerce.orders WHERE id = $1::uuid",
		} {
			if _, err := env.migrator.Exec(ctx, q, orderID); err != nil {
				t.Errorf("clean up test order (%s): %v", q, err)
			}
		}
	})
	err = env.api.QueryRow(tctx(t), "SELECT catalog.reserve_stock($1::uuid, $2::uuid, 1, $3, 15)::text",
		orderID, f.variantID, "test-"+randHex(t, 6)).Scan(&reservationID)
	if err != nil {
		t.Fatalf("reserve stock for test order: %v", err)
	}
	_, err = env.api.Exec(tctx(t), `INSERT INTO commerce.order_lines
		(order_id, variant_id, reservation_id, product_name, sku, unit_price_paise, quantity, line_total_paise)
		VALUES ($1::uuid, $2::uuid, $3::uuid, 'Test product', 'TEST-LINE', 149900, 1, 149900)`,
		orderID, f.variantID, reservationID)
	if err != nil {
		t.Fatalf("create test order line: %v", err)
	}
	return orderID, reservationID
}

func transition(t *testing.T, c *pgx.Conn, order, to, actor string, expected any) (int, error) {
	t.Helper()
	var v int
	err := c.QueryRow(tctx(t),
		"SELECT commerce.transition_order($1::uuid, $2, $3, NULL, NULL, NULL, $4::integer)", order, to, actor, expected).Scan(&v)
	return v, err
}

const (
	storeActor = "store"
	mcActor    = "mc:00000000-0000-7000-8000-000000000001"
)

func testTransitionOrder(t *testing.T, env dbEnv) {
	f := newCatalogFixture(t, env, 5)
	order, reservation := newOrder(t, env, f)

	t.Run("bad_move", func(t *testing.T) {
		_, err := transition(t, env.api, order, "shipped", storeActor, nil)
		wantCode(t, err, "NR005")
		_, err = transition(t, env.api, order, "no_such_status", storeActor, nil)
		wantCode(t, err, "NR005")
	})
	t.Run("stale_version", func(t *testing.T) {
		_, err := transition(t, env.api, order, "cancelled", storeActor, 99)
		wantCode(t, err, "NR006")
	})
	t.Run("store_cannot_pose_as_staff", func(t *testing.T) {
		// The caller is the real login, so the store's role cannot claim to be staff.
		_, err := transition(t, env.api, order, "paid", mcActor, nil)
		wantCode(t, err, "42501")
	})
	t.Run("bad_arguments", func(t *testing.T) {
		_, err := transition(t, env.api, order, "cancelled", "somebody", nil)
		wantCode(t, err, "22023")
		_, err = transition(t, env.api, "00000000-0000-7000-8000-0000000000ff", "cancelled", storeActor, nil)
		wantCode(t, err, "NR007")
	})
	t.Run("order_untouched_by_failures", func(t *testing.T) {
		var status string
		var version int
		if err := env.api.QueryRow(tctx(t), "SELECT status, version FROM commerce.orders WHERE id = $1::uuid", order).Scan(&status, &version); err != nil {
			t.Fatalf("read order: %v", err)
		}
		if status != "pending_payment" || version != 1 {
			t.Fatalf("failed moves changed the order: status %s, version %d", status, version)
		}
	})
	t.Run("cancel_releases_reservation_and_repeat_is_a_noop", func(t *testing.T) {
		v, err := transition(t, env.api, order, "cancelled", storeActor, 1)
		if err != nil || v != 2 {
			t.Fatalf("cancel: version %d, error %v", v, err)
		}
		v, err = transition(t, env.api, order, "cancelled", storeActor, nil)
		if err != nil || v != 2 {
			t.Fatalf("repeat cancel should return version 2 unchanged: version %d, error %v", v, err)
		}
		var status string
		err = env.peer.QueryRow(tctx(t), "SELECT status FROM catalog.stock_reservations WHERE id = $1::uuid", reservation).Scan(&status)
		if err != nil || status != "released" {
			t.Fatalf("reservation should be released: status %q, error %v", status, err)
		}
		var events int
		if err := env.api.QueryRow(tctx(t), "SELECT count(*) FROM commerce.order_events WHERE order_id = $1::uuid", order).Scan(&events); err != nil {
			t.Fatalf("count events: %v", err)
		}
		if events != 1 {
			t.Fatalf("want one order event, got %d", events)
		}
	})
	// The paid path commits stock and writes a stock movement that no role
	// here may delete, so it lives in the Mission Control tests.
}

func testContract(t *testing.T, env dbEnv) {
	got, err := contract.Snapshot(tctx(t), env.api, contract.MCPublicSchemas, contract.MCPublicHeader)
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	want, err := os.ReadFile(filepath.FromSlash(strings.TrimPrefix(contract.MCPublicFile, "db/")))
	if err != nil {
		t.Fatalf("read %s: %v", contract.MCPublicFile, err)
	}
	if got != string(want) {
		t.Fatalf("the other app changed its contract: rerun go run ./cmd/contract and review.\nlive:\n%s\ncommitted:\n%s", got, want)
	}
}

func testMigrationCycle(t *testing.T) {
	conn, err := sql.Open("pgx", os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer func() { _ = conn.Close() }()
	goose.SetBaseFS(Migrations)
	goose.SetTableName(VersionTable)
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatalf("dialect: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	for _, step := range []string{"up", "reset", "up"} {
		if err := goose.RunContext(ctx, step, conn, "migrations"); err != nil {
			t.Fatalf("goose %s: %v", step, err)
		}
	}
}

// testSiteDraftFunction checks the one door to the unpublished site: the preview function exists, the store can
// run it, it hands back nothing for a draft that does not exist, and nobody else can run it by default.
func testSiteDraftFunction(t *testing.T, env dbEnv) {
	var exists bool
	if err := env.api.QueryRow(tctx(t), `SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p
		JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname = 'content_public' AND p.proname = 'site_draft_v1')`).Scan(&exists); err != nil {
		t.Fatalf("look up site_draft_v1: %v", err)
	}
	if !exists {
		t.Skip("Mission Control migration 00026 is not applied here, so there is no preview function yet")
	}
	var canRun, publicCanRun bool
	if err := env.api.QueryRow(tctx(t), `SELECT
		has_function_privilege('content_public.site_draft_v1(integer, integer)', 'EXECUTE'),
		EXISTS (SELECT 1 FROM pg_catalog.pg_proc p, aclexplode(p.proacl) a
			WHERE p.oid = 'content_public.site_draft_v1(integer, integer)'::regprocedure
			AND a.grantee = 0 AND a.privilege_type = 'EXECUTE')`).Scan(&canRun, &publicCanRun); err != nil {
		t.Fatalf("check privileges: %v", err)
	}
	if !canRun {
		t.Error("store_api cannot run content_public.site_draft_v1")
	}
	if publicCanRun {
		t.Error("PUBLIC can run content_public.site_draft_v1")
	}
	var n int
	if err := env.api.QueryRow(tctx(t), `SELECT count(*) FROM content_public.site_draft_v1(-1, -1)`).Scan(&n); err != nil {
		t.Fatalf("call site_draft_v1: %v", err)
	}
	if n != 0 {
		t.Errorf("a draft that does not exist returned %d rows", n)
	}
}

// testNoPublicFunctions (opening check 2, S14b): no function in the shop's schemas may be run by every database
// role, and Mission Control's order steps run for Mission Control only, never for the store. On 3 Dec 2026 six
// were open to all: their REVOKE had run as the migrator, which cannot take back a right their owner gave.
func testNoPublicFunctions(t *testing.T, env dbEnv) {
	rows, err := env.api.Query(tctx(t), `SELECT n.nspname || '.' || p.proname
		FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname IN ('catalog', 'catalog_public', 'commerce', 'content', 'content_public', 'admin', 'ops', 'finance', 'vault', 'analytics')
		AND p.prokind = 'f'
		AND (p.proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(p.proacl) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'))
		ORDER BY 1`)
	if err != nil {
		t.Fatalf("list functions: %v", err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatal(err)
		}
		t.Errorf("%s can be run by every database role", name)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for _, fn := range []string{
		"commerce.mc_ship_order(uuid, text, text, text, text, integer)",
		"commerce.mc_deliver_order(uuid, text, date, integer)",
		"commerce.mc_correct_tracking(uuid, text, text, text, text, text, integer)",
		"commerce.mc_change_address(uuid, text, text, text, text, text, text, text, text, text, text, text, integer)",
		"commerce.mc_batch_new_date(uuid, text, date)",
	} {
		var store, mc bool
		if err := env.api.QueryRow(tctx(t), `SELECT has_function_privilege('store_api', $1::regprocedure, 'EXECUTE'),
			has_function_privilege('mc_api', $1::regprocedure, 'EXECUTE')`, fn).Scan(&store, &mc); err != nil {
			t.Fatalf("check %s: %v", fn, err)
		}
		if store {
			t.Errorf("the store can run %s, a Mission Control step", fn)
		}
		if !mc {
			t.Errorf("Mission Control cannot run %s", fn)
		}
	}
}
