package account

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Share links (Phase 17, step 17b): Mission Control shares the lookbook or a collection at /s/<key>. A link that asks
// for an email sends a six digit code first, under the sign in code limits; each opening is noted for Mission Control.
// The pieces themselves are the store's public pages, so the gate is about who is looking, not hiding them.
// Plan: norave-workspace/08-strategy/tech/PHASE-17-SHARE-TOOLS-PLAN.md.

// ShareViewerHeader carries the viewer's key (kept in an HttpOnly cookie by the website) to the API.
const ShareViewerHeader = "X-Norave-Share-Viewer"

// Refusals for share links. A link that is not there, ended, switched off or shares a collection no longer live all
// read the same, so nothing can be learnt by trying keys.
var (
	ErrShareGone     = errors.New("share link not here")
	ErrShareNoGate   = errors.New("this link asks for no email")
	ErrShareNotOpen  = errors.New("not opened in this browser")
	ErrShareCodeGone = errors.New("share code ran out or had too many tries")
)

var shareKeyRe = regexp.MustCompile(`^[A-Za-z0-9_-]{32}$`)

// ShareLink is a live link as the page needs it.
type ShareLink struct {
	ID             string `json:"-"`
	Kind           string `json:"kind"` // lookbook or collection
	CollectionSlug string `json:"collection_slug"`
	CollectionName string `json:"collection_name"`
	Gate           bool   `json:"gate"`
}

// ShareView is a link with the viewer's opening, when this browser has one: Email is the checked email ("" without a
// gate), for the watermark.
type ShareView struct {
	ShareLink
	Open  bool   `json:"open"`
	Email string `json:"email"`
}

// ShareStore is the database side of share links; PGStore is the one the store runs.
type ShareStore interface {
	ShareLinkByHash(ctx context.Context, keyHash []byte) (dbq.ShareLinkByHashRow, error)
	ShareCodePut(ctx context.Context, arg dbq.ShareCodePutParams) (bool, error)
	ShareCodeDrop(ctx context.Context, secretHash []byte) error
	ShareOpen(ctx context.Context, arg dbq.ShareOpenParams) (string, error)
	ShareViewer(ctx context.Context, arg dbq.ShareViewerParams) (dbq.ShareViewerRow, error)
	ShareSeen(ctx context.Context, arg dbq.ShareSeenParams) error
}

// ShareLinkByHash reads a live link by the hash of its key.
func (s PGStore) ShareLinkByHash(ctx context.Context, h []byte) (dbq.ShareLinkByHashRow, error) {
	return s.q().ShareLinkByHash(ctx, h)
}

// ShareCodePut keeps a share code, false past the email's hourly limits.
func (s PGStore) ShareCodePut(ctx context.Context, a dbq.ShareCodePutParams) (bool, error) {
	return s.q().ShareCodePut(ctx, a)
}

// ShareCodeDrop takes back a code whose email could not be sent.
func (s PGStore) ShareCodeDrop(ctx context.Context, h []byte) error {
	return s.q().ShareCodeDrop(ctx, h)
}

// ShareOpen lets a viewer in: ok, wrong or gone.
func (s PGStore) ShareOpen(ctx context.Context, a dbq.ShareOpenParams) (string, error) {
	return s.q().ShareOpen(ctx, a)
}

// ShareViewer reads a viewer's opening of a link.
func (s PGStore) ShareViewer(ctx context.Context, a dbq.ShareViewerParams) (dbq.ShareViewerRow, error) {
	return s.q().ShareViewer(ctx, a)
}

// ShareSeen notes time on the page and a look seen.
func (s PGStore) ShareSeen(ctx context.Context, a dbq.ShareSeenParams) error {
	return s.q().ShareSeen(ctx, a)
}

func (s *Service) shares() (ShareStore, error) {
	st, ok := s.Store.(ShareStore)
	if !ok {
		return nil, ErrOff
	}
	return st, nil
}

// shareLink reads a live link by its key; ErrShareGone for anything else, said the same way.
func (s *Service) shareLink(ctx context.Context, st ShareStore, key string) (ShareLink, error) {
	if !shareKeyRe.MatchString(key) {
		return ShareLink{}, ErrShareGone
	}
	h := sha256.Sum256([]byte(key))
	r, err := st.ShareLinkByHash(ctx, h[:])
	if errors.Is(err, pgx.ErrNoRows) {
		return ShareLink{}, ErrShareGone
	}
	if err != nil {
		return ShareLink{}, fmt.Errorf("read share link: %w", err)
	}
	if r.Kind == nil || r.Gate == nil {
		return ShareLink{}, ErrShareGone
	}
	return ShareLink{ID: r.ID, Kind: *r.Kind, CollectionSlug: r.CollectionSlug, CollectionName: r.CollectionName, Gate: *r.Gate}, nil
}

// ShareView is the link for the page, with this browser's opening when its viewer key is still good.
func (s *Service) ShareView(ctx context.Context, key, viewer string) (ShareView, error) {
	st, err := s.shares()
	if err != nil {
		return ShareView{}, err
	}
	l, err := s.shareLink(ctx, st, key)
	if err != nil {
		return ShareView{}, err
	}
	out := ShareView{ShareLink: l}
	if tokenRe.MatchString(viewer) {
		v, err := st.ShareViewer(ctx, dbq.ShareViewerParams{LinkID: uid(l.ID), TokenHash: HashToken(viewer)})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return ShareView{}, fmt.Errorf("read share viewer: %w", err)
		}
		// A link that starts asking for an email after this viewer came in without one asks them too.
		out.Open, out.Email = v.Found && (!l.Gate || v.Email != ""), v.Email
	}
	return out, nil
}

// ShareCodeStart sends a code for a link that asks for an email. Like sign in, every email is treated alike and past
// the hourly limits nothing more is sent, with the same answer.
func (s *Service) ShareCodeStart(ctx context.Context, key, rawEmail, network string) (CodeStarted, error) {
	st, err := s.shares()
	if err != nil {
		return CodeStarted{}, err
	}
	l, err := s.shareLink(ctx, st, key)
	if err != nil {
		return CodeStarted{}, err
	}
	if !l.Gate {
		return CodeStarted{}, ErrShareNoGate
	}
	email, err := CleanEmail(rawEmail)
	if err != nil {
		return CodeStarted{}, err
	}
	m, err := s.mailer(ctx)
	if err != nil {
		return CodeStarted{}, err
	}
	secret, err := randomToken()
	if err != nil {
		return CodeStarted{}, err
	}
	code, err := randomCode()
	if err != nil {
		return CodeStarted{}, err
	}
	send, err := st.ShareCodePut(ctx, dbq.ShareCodePutParams{SecretHash: HashToken(secret), LinkID: uid(l.ID), Email: email,
		CodeHash: CodeHash(secret, code), Network: NetworkTag(network)})
	if err != nil {
		return CodeStarted{}, fmt.Errorf("keep share code: %w", err)
	}
	if !send {
		slog.InfoContext(ctx, "Share code not sent: three already went to this email in the last hour")
		return CodeStarted{FlowSecret: secret}, nil
	}
	if err := m.Send(ctx, shareCodeMail(email, code)); err != nil {
		slog.WarnContext(ctx, "Share code email failed", "err", err)
		if derr := st.ShareCodeDrop(context.WithoutCancel(ctx), HashToken(secret)); derr != nil {
			slog.WarnContext(ctx, "Could not take back an unsent share code", "err", derr)
		}
		return CodeStarted{}, ErrMailFailed
	}
	slog.InfoContext(ctx, "Share code sent")
	return CodeStarted{FlowSecret: secret}, nil
}

// ShareOpened is the viewer's key, kept by the website in an HttpOnly cookie for this link.
type ShareOpened struct {
	Viewer string `json:"viewer"`
}

// ShareOpen lets a viewer in: with a gate, by the code sent to their email; without, straight away.
func (s *Service) ShareOpen(ctx context.Context, key, flow, code string) (ShareOpened, error) {
	st, err := s.shares()
	if err != nil {
		return ShareOpened{}, err
	}
	l, err := s.shareLink(ctx, st, key)
	if err != nil {
		return ShareOpened{}, err
	}
	token, err := randomToken()
	if err != nil {
		return ShareOpened{}, err
	}
	p := dbq.ShareOpenParams{LinkID: uid(l.ID), TokenHash: HashToken(token)}
	if l.Gate {
		code = strings.TrimSpace(code)
		if !tokenRe.MatchString(flow) {
			return ShareOpened{}, ErrShareCodeGone
		}
		if !codeRe.MatchString(code) {
			return ShareOpened{}, ErrCodeWrong
		}
		p.SecretHash, p.CodeHash = HashToken(flow), CodeHash(flow, code)
	}
	res, err := st.ShareOpen(ctx, p)
	if err != nil {
		return ShareOpened{}, fmt.Errorf("open share link: %w", err)
	}
	switch res {
	case "ok":
		slog.InfoContext(ctx, "Share link opened", "kind", l.Kind, "gate", l.Gate)
		return ShareOpened{Viewer: token}, nil
	case "wrong":
		return ShareOpened{}, ErrCodeWrong
	default:
		return ShareOpened{}, ErrShareCodeGone
	}
}

// ShareSeen notes a minute at most of time on the page and a look seen.
func (s *Service) ShareSeen(ctx context.Context, key, viewer string, seconds int, look string) error {
	st, err := s.shares()
	if err != nil {
		return err
	}
	l, err := s.shareLink(ctx, st, key)
	if err != nil {
		return err
	}
	if !tokenRe.MatchString(viewer) {
		return ErrShareNotOpen
	}
	if len(look) > 80 {
		look = ""
	}
	return st.ShareSeen(ctx, dbq.ShareSeenParams{LinkID: uid(l.ID), TokenHash: HashToken(viewer), Seconds: int32(min(max(seconds, 0), 60)), Look: look}) //nolint:gosec // bounded just here
}

// shareCodeMail is the code email in the house look, worded for a shared link.
func shareCodeMail(to, code string) Mail {
	return codeMailWith(to, code, "Here is your code to see the pieces shared with you.", "If you did not ask for this code, there is nothing you need to do. No one can open the link without it.")
}

// ShareRoutes registers the share link routes under /v1/share, each limited per shopper's network.
func ShareRoutes(r chi.Router, h *Handler) {
	r.Route("/share/{key}", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(accountPerNetworkMinute)).Get("/", h.shareView)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/code", h.shareCode)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/open", h.shareOpen)
		r.With(httpapi.RateLimitNetwork(accountPerNetworkMinute)).Post("/seen", h.shareSeen)
	})
}

func (h *Handler) shareView(w http.ResponseWriter, r *http.Request) {
	out, err := h.Service.ShareView(r.Context(), chi.URLParam(r, "key"), r.Header.Get(ShareViewerHeader))
	if err != nil {
		shareFail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) shareCode(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in struct {
		Email string `json:"email" validate:"max=320"`
	}
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.ShareCodeStart(r.Context(), chi.URLParam(r, "key"), in.Email, httpapi.NetworkOf(r))
	if err != nil {
		shareFail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) shareOpen(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in struct {
		Flow string `json:"flow" validate:"max=200"`
		Code string `json:"code" validate:"max=20"`
	}
	if r.ContentLength != 0 && !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.ShareOpen(r.Context(), chi.URLParam(r, "key"), in.Flow, in.Code)
	if err != nil {
		shareFail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) shareSeen(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in struct {
		Seconds int    `json:"seconds"`
		Look    string `json:"look" validate:"max=80"`
	}
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if err := h.Service.ShareSeen(r.Context(), chi.URLParam(r, "key"), r.Header.Get(ShareViewerHeader), in.Seconds, in.Look); err != nil {
		shareFail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// shareFail answers a share refusal in the shopper's words; anything else goes to the account answers.
func shareFail(w http.ResponseWriter, r *http.Request, err error) {
	noStore(w)
	switch {
	case errors.Is(err, ErrShareGone):
		httpapi.Error(w, r, http.StatusNotFound, "SHARE_GONE", "This link has ended. Ask the person who sent it for a new one.", nil)
	case errors.Is(err, ErrShareNoGate):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "This link opens without an email.", nil)
	case errors.Is(err, ErrShareNotOpen):
		httpapi.Error(w, r, http.StatusForbidden, "SHARE_NOT_OPEN", "Please open the link again.", nil)
	case errors.Is(err, ErrShareCodeGone):
		httpapi.Error(w, r, http.StatusBadRequest, "CODE_GONE", "That code has run out. Ask for a new one.", nil)
	case errors.Is(err, ErrCodeWrong):
		httpapi.Error(w, r, http.StatusBadRequest, "CODE_WRONG", "That code does not match. Check the six digits in the email.", nil)
	default:
		fail(w, r, err)
	}
}
