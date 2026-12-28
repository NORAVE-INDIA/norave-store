package contract

import (
	"os"
	"path/filepath"
	"testing"
)

// mcPublicColumns is Mission Control's _v1 contract, column order as agreed.
func mcPublicColumns() []Column {
	var cols []Column
	add := func(schema, table string, pairs ...string) {
		for i := 0; i < len(pairs); i += 2 {
			cols = append(cols, Column{Schema: schema, Table: table, Name: pairs[i], Type: pairs[i+1]})
		}
	}
	add("catalog_public", "batches_v1",
		"id", "uuid", "product_id", "uuid", "number", "integer", "pieces", "integer", "go_ahead", "integer",
		"closes_at", "timestamp with time zone", "dispatch_by", "date", "extended", "boolean", "held", "integer", "taking", "boolean")
	add("catalog_public", "clothing_rail_v1",
		"product_id", "uuid", "position", "integer", "hang", "text", "front_variants", "jsonb", "front_width", "integer",
		"front_height", "integer", "back_variants", "jsonb", "side_variants", "jsonb", "model_key", "text", "model_credit", "text")
	add("catalog_public", "collection_products_v1", "collection_id", "uuid", "product_id", "uuid", "position", "integer")
	add("catalog_public", "collections_v1",
		"id", "uuid", "slug", "text", "name", "text", "description", "text", "position", "integer",
		"seo_title", "text", "seo_description", "text", "cover_asset_id", "uuid", "cover_alt", "text",
		"cover_width", "integer", "cover_height", "integer", "cover_variants", "jsonb")
	add("catalog_public", "product_legal_v1",
		"id", "uuid", "country_of_origin", "text", "maker_kind", "text", "maker_name", "text", "maker_address", "text",
		"net_quantity_count", "integer", "net_quantity_unit", "text", "made_on", "date", "made_kind", "text",
		"care_name", "text", "care_phone", "text", "care_email", "text")
	add("catalog_public", "products_v1",
		"id", "uuid", "slug", "text", "name", "text", "description", "text",
		"updated_at", "timestamp with time zone", "sell_state", "text")
	add("catalog_public", "variants_v1",
		"id", "uuid", "product_id", "uuid", "sku", "text", "size", "text", "colour", "text",
		"price_paise", "bigint", "mrp_paise", "bigint", "position", "integer", "available", "integer")
	add("catalog_public", "variants_v2",
		"id", "uuid", "product_id", "uuid", "sku", "text", "size", "text", "colour", "text",
		"price_paise", "bigint", "mrp_paise", "bigint", "position", "integer", "available", "integer",
		"low_stock_threshold", "integer")
	// Store issue #2: the price in force when read, and the end of a live sale.
	add("catalog_public", "variants_v3",
		"id", "uuid", "product_id", "uuid", "sku", "text", "size", "text", "colour", "text",
		"price_paise", "bigint", "mrp_paise", "bigint", "position", "integer", "available", "integer",
		"low_stock_threshold", "integer", "offer_ends_at", "timestamp with time zone")
	add("catalog_public", "product_images_v1",
		"product_id", "uuid", "position", "integer", "asset_id", "uuid", "alt_text", "text",
		"width", "integer", "height", "integer", "variants", "jsonb")
	add("catalog_public", "looks_v1",
		"id", "uuid", "position", "integer", "title", "text", "asset_id", "uuid", "alt_text", "text",
		"width", "integer", "height", "integer", "variants", "jsonb", "pieces", "jsonb")
	// Women's side: looks of either side, whole scenes and the closer photos beside them, and a rail for each side.
	add("catalog_public", "looks_v2",
		"id", "uuid", "position", "integer", "side", "text", "kind", "text", "title", "text", "line", "text",
		"focus_x", "integer", "focus_y", "integer", "asset_id", "uuid", "alt_text", "text",
		"width", "integer", "height", "integer", "variants", "jsonb", "pieces", "jsonb", "shots", "jsonb")
	add("catalog_public", "product_looks_v1",
		"product_id", "uuid", "position", "integer", "asset_id", "uuid", "alt_text", "text",
		"width", "integer", "height", "integer", "variants", "jsonb", "piece_product_ids", "uuid[]")
	add("catalog_public", "product_pairs_v1", "product_id", "uuid", "pair_id", "uuid", "position", "integer")
	add("catalog_public", "product_seo_v1", "id", "uuid", "seo_title", "text", "seo_description", "text")
	add("catalog_public", "product_story_v1", "id", "uuid", "details", "jsonb", "questions", "jsonb")
	add("catalog_public", "product_audience_v1", "id", "uuid", "made_for", "text")
	add("catalog_public", "product_cutouts_v1", "product_id", "uuid", "variants", "jsonb", "width", "integer", "height", "integer", "subject_box", "integer[]")
	add("catalog_public", "product_fit_v1", "id", "uuid", "fit_note", "text", "chart_kind", "text", "chart_columns", "jsonb",
		"chart_rows", "jsonb", "chart_note", "text")
	add("catalog_public", "trending_v1", "product_id", "uuid", "position", "integer")
	add("catalog_public", "trending_v2", "side", "text", "product_id", "uuid", "position", "integer", "made_for", "text")
	add("content_public", "delivery_v1", "version", "integer", "ready_min_days", "integer", "ready_max_days", "integer", "courier_min_days", "integer", "courier_max_days", "integer")
	add("content_public", "order_invoices_v1", "order_number", "text", "number", "text", "pdf", "bytea")
	add("content_public", "seller_v1",
		"version", "integer", "legal_name", "text", "trade_name", "text", "gstin", "text", "state_code", "text",
		"address_line1", "text", "address_line2", "text", "city", "text", "pincode", "text", "signatory_name", "text",
		"signatory_title", "text")
	// Redeem codes (Phase 7): the active codes and what each covers.
	add("catalog_public", "discount_code_targets_v1", "code_id", "uuid", "product_id", "uuid", "variant_id", "uuid", "kind", "text", "value", "integer")
	add("catalog_public", "discount_codes_v1",
		"id", "uuid", "code", "text", "kind", "text", "value", "integer", "applies_to", "text", "min_order_paise", "bigint",
		"max_uses", "integer", "max_per_person", "integer", "starts_at", "timestamp with time zone",
		"ends_at", "timestamp with time zone", "first_order_only", "boolean", "for_customer_id", "uuid", "offered", "boolean")
	// Share links (Phase 17b): only a live link's key hash, never the key.
	add("catalog_public", "share_links_v1",
		"id", "uuid", "key_hash", "bytea", "kind", "text", "collection_id", "uuid", "gate", "boolean", "ends_at", "timestamp with time zone")
	add("content_public", "search_bot_v1", "prompt", "text", "enabled", "boolean", "model", "text")
	add("content_public", "site_v1",
		"version", "integer", "payload", "jsonb", "published_at", "timestamp with time zone")
	add("content_public", "trending_rail_v1", "enabled", "boolean", "eyebrow", "text", "heading", "text")
	add("content_public", "trending_rail_v2", "enabled", "boolean", "eyebrow", "text", "heading", "text", "style", "text")
	add("content_public", "trending_rail_v3", "side", "text", "enabled", "boolean", "eyebrow", "text", "heading", "text", "style", "text")
	add("vault", "store_secrets",
		"id", "uuid", "name", "text", "ciphertext", "bytea", "nonce", "bytea",
		"key_version", "integer", "updated_by", "uuid",
		"created_at", "timestamp with time zone", "updated_at", "timestamp with time zone")
	return cols
}

// The committed snapshot must be exactly what the generator prints for the
// agreed contract. The database test checks it against the live database.
func TestCommittedSnapshotMatchesRender(t *testing.T) {
	want := Render(mcPublicColumns(), MCPublicSchemas, MCPublicHeader)
	got, err := os.ReadFile(filepath.Join("..", "..", "..", filepath.FromSlash(MCPublicFile)))
	if err != nil {
		t.Fatalf("read snapshot: %v", err)
	}
	if string(got) != want {
		t.Fatalf("snapshot file differs from the generator output.\nwant:\n%s\ngot:\n%s", want, got)
	}
}

func TestQualifyType(t *testing.T) {
	tests := []struct{ name, formatted, schema, want string }{
		{"builtin", "text", "pg_catalog", "text"},
		{"extension", "citext", "public", "public.citext"},
		{"already qualified", "public.citext", "public", "public.citext"},
		{"array of extension", "citext[]", "public", "public.citext[]"},
		{"no schema", "uuid", "", "uuid"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := qualifyType(tt.formatted, tt.schema); got != tt.want {
				t.Errorf("qualifyType(%q, %q) = %q, want %q", tt.formatted, tt.schema, got, tt.want)
			}
		})
	}
}

func TestIdentQuotesOnlyWhenNeeded(t *testing.T) {
	tests := []struct{ in, want string }{
		{"position", "position"},
		{"price_paise", "price_paise"},
		{"Mixed", `"Mixed"`},
		{"has space", `"has space"`},
		{`q"uote`, `"q""uote"`},
	}
	for _, tt := range tests {
		if got := ident(tt.in); got != tt.want {
			t.Errorf("ident(%q) = %q, want %q", tt.in, got, tt.want)
		}
	}
}

func TestRenderIsSortedAndStable(t *testing.T) {
	cols := []Column{
		{Schema: "b", Table: "t2", Name: "x", Type: "text"},
		{Schema: "a", Table: "t1", Name: "y", Type: "uuid"},
		{Schema: "a", Table: "t1", Name: "x", Type: "text"},
	}
	got := Render(cols, []string{"b", "a"}, "-- h\n")
	want := "-- h\n\nCREATE SCHEMA a;\nCREATE SCHEMA b;\n\nCREATE TABLE a.t1 (\n  y uuid,\n  x text\n);\n\nCREATE TABLE b.t2 (\n  x text\n);\n"
	if got != want {
		t.Errorf("got:\n%q\nwant:\n%q", got, want)
	}
}
