package account

import (
	"context"
	"crypto/rand"
	"fmt"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Database tests for migrations 00040 and 00041 (share link codes and openings), on the shared Neon dev branch, off unless
// NORAVE_DB_TESTS=1. The functions take a link's id, so a made up one stands for a link Mission Control made; reading a
// link by its key is walked in the browser with a real link. Openings are read back through Mission Control's login,
// as 17c will. Codes and openings left behind run out (10 minutes) or are cleared by the hourly job.

// linkID is a made up link id (a random UUID).
func linkID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6], b[8] = (b[6]&0x0f)|0x40, (b[8]&0x3f)|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

func (r *dbRig) shareCode(t *testing.T, link, email, code string) (string, bool) {
	t.Helper()
	secret, h := r.token(t)
	send, err := r.store.ShareCodePut(context.Background(), dbq.ShareCodePutParams{SecretHash: h, LinkID: uid(link), Email: email,
		CodeHash: CodeHash(secret, code), Network: "net-share"})
	if err != nil {
		t.Fatal(err)
	}
	return secret, send
}

func (r *dbRig) shareOpen(t *testing.T, link, secret, code string) (string, string) {
	t.Helper()
	tok, th := r.token(t)
	p := dbq.ShareOpenParams{LinkID: uid(link), TokenHash: th}
	if secret != "" {
		p.SecretHash, p.CodeHash = HashToken(secret), CodeHash(secret, code)
	}
	res, err := r.store.ShareOpen(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	return res, tok
}

func TestDBShareCodeOpensOnceForItsLink(t *testing.T) {
	r := newDBRig(t)
	ctx := context.Background()
	link, other := linkID(), linkID()
	email := r.email("share")
	secret, send := r.shareCode(t, link, email, "123456")
	if !send {
		t.Fatal("the first code was not sent")
	}
	if res, _ := r.shareOpen(t, other, secret, "123456"); res != "gone" {
		t.Errorf("a code opens only its own link: %s", res)
	}
	secret, _ = r.shareCode(t, link, email, "123456")
	if res, _ := r.shareOpen(t, link, secret, "000000"); res != "wrong" {
		t.Errorf("a wrong code: %s", res)
	}
	res, tok := r.shareOpen(t, link, secret, "123456")
	if res != "ok" {
		t.Fatalf("the right code: %s", res)
	}
	if again, _ := r.shareOpen(t, link, secret, "123456"); again != "gone" {
		t.Errorf("a code works once: %s", again)
	}
	v, err := r.store.ShareViewer(ctx, dbq.ShareViewerParams{LinkID: uid(link), TokenHash: HashToken(tok)})
	if err != nil || !v.Found || v.Email != email {
		t.Fatalf("the viewer is found with the checked email: %+v %v", v, err)
	}
	if _, err := r.store.ShareViewer(ctx, dbq.ShareViewerParams{LinkID: uid(other), TokenHash: HashToken(tok)}); err == nil {
		t.Error("a viewer of one link is no viewer of another")
	}
	for _, look := range []string{"look-1", "look-1", "look-2"} {
		if err := r.store.ShareSeen(ctx, dbq.ShareSeenParams{LinkID: uid(link), TokenHash: HashToken(tok), Seconds: 500, Look: look}); err != nil {
			t.Fatal(err)
		}
	}
	var seconds int
	var looks []string
	if err := r.peer.QueryRow(ctx, `SELECT seconds, looks FROM commerce.share_views WHERE link_id = $1`, link).Scan(&seconds, &looks); err != nil {
		t.Fatal(err)
	}
	if seconds != 180 || len(looks) != 2 {
		t.Errorf("at most a minute a call, each look once: %d %v", seconds, looks)
	}
	// Mission Control reads the openings, never a code waiting to be typed or a viewer's key (00041).
	for _, q := range []string{`SELECT count(*) FROM commerce.share_codes`, `SELECT count(token_hash) FROM commerce.share_views`} {
		var n int
		if err := r.peer.QueryRow(ctx, q).Scan(&n); err == nil {
			t.Errorf("Mission Control could read %q", q)
		}
	}
}

func TestDBShareCodeEndsAfterFiveWrongTriesAndKeepsTheHourlyLimit(t *testing.T) {
	r := newDBRig(t)
	link := linkID()
	email := r.email("share-limit")
	secret, _ := r.shareCode(t, link, email, "123456")
	for i := 0; i < 5; i++ {
		if res, _ := r.shareOpen(t, link, secret, "000000"); res != "wrong" {
			t.Fatalf("wrong try %d: %s", i+1, res)
		}
	}
	if res, _ := r.shareOpen(t, link, secret, "123456"); res != "gone" {
		t.Errorf("after five wrong tries even the right code is refused: %s", res)
	}
	sent := 1
	for i := 0; i < 3; i++ {
		if _, send := r.shareCode(t, link, email, "123456"); send {
			sent++
		}
	}
	if sent != 3 {
		t.Errorf("three codes an hour to one email from one network, got %d", sent)
	}
}

func TestDBShareWithoutGateOpensStraightAway(t *testing.T) {
	r := newDBRig(t)
	link := linkID()
	res, tok := r.shareOpen(t, link, "", "")
	if res != "ok" {
		t.Fatalf("no gate: %s", res)
	}
	v, err := r.store.ShareViewer(context.Background(), dbq.ShareViewerParams{LinkID: uid(link), TokenHash: HashToken(tok)})
	if err != nil || !v.Found || v.Email != "" {
		t.Errorf("found, with no email: %+v %v", v, err)
	}
}
