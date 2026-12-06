package account

import (
	"context"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// shareMem adds one share link and one viewer's opening to the stand-in store.
type shareMem struct {
	*memStore
	gate   bool
	viewer dbq.ShareViewerRow
}

func (m *shareMem) ShareLinkByHash(context.Context, []byte) (dbq.ShareLinkByHashRow, error) {
	kind := "lookbook"
	return dbq.ShareLinkByHashRow{ID: "7a5471ef-b291-4904-b4fc-cf3781e37c81", Kind: &kind, Gate: &m.gate}, nil
}
func (m *shareMem) ShareCodePut(context.Context, dbq.ShareCodePutParams) (bool, error) { return true, nil }
func (m *shareMem) ShareCodeDrop(context.Context, []byte) error                         { return nil }
func (m *shareMem) ShareOpen(context.Context, dbq.ShareOpenParams) (string, error)      { return "ok", nil }
func (m *shareMem) ShareViewer(context.Context, dbq.ShareViewerParams) (dbq.ShareViewerRow, error) {
	return m.viewer, nil
}
func (m *shareMem) ShareSeen(context.Context, dbq.ShareSeenParams) error { return nil }

func TestShareViewOpen(t *testing.T) {
	const key = "nBARJwOt1IcsnGw-MSTOsg71zfWs29Eo"
	viewer, _ := randomToken()
	tests := []struct {
		name   string
		gate   bool
		viewer dbq.ShareViewerRow
		cookie string
		want   bool
	}{
		{"no gate, came in", false, dbq.ShareViewerRow{Found: true}, viewer, true},
		{"gate, came in with an email", true, dbq.ShareViewerRow{Found: true, Email: "asha@example.com"}, viewer, true},
		{"gate switched on after coming in without an email", true, dbq.ShareViewerRow{Found: true}, viewer, false},
		{"no opening", false, dbq.ShareViewerRow{}, viewer, false},
		{"no cookie", false, dbq.ShareViewerRow{Found: true}, "", false},
	}
	for _, c := range tests {
		t.Run(c.name, func(t *testing.T) {
			svc := &Service{Store: &shareMem{memStore: newMem(), gate: c.gate, viewer: c.viewer}}
			got, err := svc.ShareView(context.Background(), key, c.cookie)
			if err != nil {
				t.Fatal(err)
			}
			if got.Open != c.want {
				t.Errorf("open = %v, want %v", got.Open, c.want)
			}
		})
	}
}
