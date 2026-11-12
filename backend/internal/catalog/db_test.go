package catalog

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/joho/godotenv"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/db"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Reads the real views on the dev branch. It only reads and checks the shape of
// the answer, never counts, because the views may be empty or hold demo rows.
// Off unless NORAVE_DB_TESTS=1.
func TestReadsMissionControlViews(t *testing.T) {
	if os.Getenv("NORAVE_DB_TESTS") != "1" {
		t.Skip("database tests are off, set NORAVE_DB_TESTS=1 to run them on the dev branch")
	}
	_ = godotenv.Load(filepath.Join("..", "..", ".env"))
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Fatal("DATABASE_URL is empty: it is needed when NORAVE_DB_TESTS=1")
	}
	pool, err := db.Open(url, "norave-store-catalog-test")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	svc := NewService(dbq.New(pool), "https://media.example.test")
	page, err := svc.List(ctx, 48, "")
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if page.Products == nil {
		t.Fatal("products must be an empty list, not null")
	}
	for _, c := range page.Products {
		if !ValidSlug(c.Slug) || c.Name == "" || c.PricePaise <= 0 {
			t.Errorf("bad card: %+v", c)
		}
		if c.Stock != InStock && c.Stock != Low && c.Stock != SoldOut {
			t.Errorf("bad stock %q on %s", c.Stock, c.Slug)
		}
		if c.Image != nil && (len(c.Image.Sources) == 0 || c.Image.Sources[0].Src == "") {
			t.Errorf("image without sources on %s", c.Slug)
		}
	}
	if len(page.Products) > 0 {
		p, err := svc.Get(ctx, page.Products[0].Slug)
		if err != nil {
			t.Fatalf("get: %v", err)
		}
		if len(p.Variants) == 0 || p.Images == nil {
			t.Errorf("incomplete product: %+v", p)
		}
		for _, v := range p.Variants {
			if (v.Stock == Low) != (v.Left != nil) {
				t.Errorf("left must be set only when low: %+v", v)
			}
		}
	}
	if _, err := svc.Get(ctx, "no-such-product-zzz"); !errors.Is(err, ErrNotFound) {
		t.Errorf("missing slug: got %v, want ErrNotFound", err)
	}
}
