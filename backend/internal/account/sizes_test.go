package account

import (
	"context"
	"errors"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func (m *memStore) ShopperSizes(_ context.Context, customer string) (map[string]string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := map[string]string{}
	for k, v := range m.sizes[customer] {
		out[k] = v
	}
	return out, nil
}

func (m *memStore) SaveSize(_ context.Context, customer, kind, size string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.sizes == nil {
		m.sizes = map[string]map[string]string{}
	}
	if m.sizes[customer] == nil {
		m.sizes[customer] = map[string]string{}
	}
	m.sizes[customer][kind] = size
	return nil
}

func (m *memStore) ForgetSize(_ context.Context, customer, kind string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sizes[customer], kind)
	return nil
}

func (m *memStore) SizeChoices(context.Context) (map[string][]string, error) { return m.choices, nil }

func TestYourSizes(t *testing.T) {
	r := newRig(t)
	ctx := context.Background()
	r.mem.choices = map[string][]string{"hats": {"7", "7 1/4"}}
	f, err := r.signIn(t, "/", "")
	if err != nil {
		t.Fatal(err)
	}
	got, err := r.svc.SaveSize(ctx, f.Token, "hats", " 7 1/4 ")
	if err != nil || got.Mine["hats"] != "7 1/4" || len(got.Choices["hats"]) != 2 {
		t.Fatalf("save = %+v, %v", got, err)
	}
	if _, err := r.svc.SaveSize(ctx, f.Token, "hats", "8"); !errors.Is(err, ErrUnknownSize) {
		t.Errorf("a size no chart has = %v", err)
	}
	if _, err := r.svc.SaveSize(ctx, f.Token, "gloves", "M"); !errors.Is(err, ErrBadRequest) {
		t.Errorf("an unknown kind = %v", err)
	}
	if got, err := r.svc.SaveSize(ctx, f.Token, "hats", ""); err != nil || got.Mine["hats"] != "" {
		t.Errorf("forget = %+v, %v", got, err)
	}
	if _, err := r.svc.Sizes(ctx, "x"); !errors.Is(err, ErrSignedOut) {
		t.Errorf("no session = %v", err)
	}
}

func TestSizeChoicesFromCharts(t *testing.T) {
	got := sizeChoices([]dbq.SizeChartKindsRow{
		{Kind: "hats", ChartRows: []byte(`[["7","56"],["7 1/4","58"]]`)},
		{Kind: "hats", ChartRows: []byte(`[["7","56"],["7 1/2","60"]]`)},
		{Kind: "boots", ChartRows: []byte(`not json`)},
		{Kind: "other", ChartRows: []byte(`[["M"]]`)},
	})
	if want := []string{"7", "7 1/4", "7 1/2"}; len(got["hats"]) != 3 || got["hats"][2] != want[2] {
		t.Errorf("hats = %v, want %v (chart order, each once)", got["hats"], want)
	}
	if _, ok := got["boots"]; ok {
		t.Error("a broken chart gave sizes")
	}
	if _, ok := got["other"]; ok {
		t.Error("other is not a kind a shopper keeps")
	}
}
