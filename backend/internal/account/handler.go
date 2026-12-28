package account

import (
	"encoding/hex"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
)

// SessionHeader carries the shopper's session token from the website's server. The browser never sends it here:
// the Worker refuses /v1/account from the internet, and the website reads the token from its own HttpOnly cookie.
const SessionHeader = "X-Norave-Session"

// MaxBodyBytes is the largest account request accepted.
const MaxBodyBytes = 4 << 10

// Limits. Starting and finishing a sign in are each limited per shopper's network. The signed in routes are limited
// per session, with a wide cap per network on top, so shoppers sharing one mobile address never look signed out.
const (
	signInPerMinute         = 10
	accountPerSession       = 60
	accountPerNetworkMinute = 600
	maxAgentChars           = 512
)

// sessionKey keys the signed in routes' limit on the session the request carries, never the token itself.
func sessionKey(r *http.Request) string {
	t := r.Header.Get(SessionHeader)
	if !tokenRe.MatchString(t) {
		return "no-session"
	}
	return "s:" + hex.EncodeToString(HashToken(t)[:12])
}

// Handler answers the account routes under /v1/account.
type Handler struct{ Service *Service }

// Routes registers the account routes under /v1.
func Routes(r chi.Router, h *Handler) {
	r.Route("/account", func(r chi.Router) {
		r.With(httpapi.RateLimitNetwork(accountPerNetworkMinute)).Get("/status", h.status)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/google/start", h.start)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/google/finish", h.finish)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/email/start", h.codeStart)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/email/finish", h.codeFinish)
		r.With(httpapi.RateLimitNetwork(signInPerMinute)).Post("/password/sign-in", h.passwordSignIn)
		r.Group(func(r chi.Router) {
			r.Use(httpapi.RateLimitNetwork(accountPerNetworkMinute), httpapi.RateLimitBy(accountPerSession, sessionKey))
			r.Get("/me", h.me)
			r.Patch("/me", h.update)
			r.Delete("/me", h.remove)
			r.Get("/devices", h.devices)
			r.Get("/lists", h.lists)
			r.Delete("/lists/{id}", h.leave)
			r.Put("/me/about", h.saveAbout)
			r.Put("/me/picture", h.savePicture)
			r.Put("/me/photo", h.savePhoto)
			r.Get("/me/photo", h.photo)
			r.Get("/app", h.homeApp)
			r.Put("/app", h.openedHomeApp)
			r.Get("/sizes", h.sizes)
			r.Put("/sizes", h.saveSize)
			r.Get("/saved", h.saved)
			r.Get("/codes", h.codes)
			r.Put("/saved/{slug}", h.savePiece(true))
			r.Delete("/saved/{slug}", h.savePiece(false))
			r.Post("/sign-out", h.signOut)
			r.Post("/password", h.setPassword)
		})
	})
}

type startBody struct {
	Next string `json:"next" validate:"max=1000"`
}

type finishBody struct {
	Flow  string `json:"flow" validate:"required,max=64"`
	Code  string `json:"code" validate:"required,max=1024"`
	State string `json:"state" validate:"required,max=128"`
	Agent string `json:"agent"` // cut to maxAgentChars, never refused: some app browsers send very long ones
	Visit string `json:"visit" validate:"max=40"`
}

type updateBody struct {
	Name         *string `json:"name" validate:"omitempty,max=200"`
	BatchEmails  *bool   `json:"batch_emails"`
	OffersEmails *bool   `json:"offers_emails"`
	ReviewEmails *bool   `json:"review_emails"`
	// Where a batches, offers or review requests choice was made and the exact words shown beside it (Phase 6a).
	Place string `json:"place" validate:"omitempty,oneof=account welcome order"`
	Words string `json:"words" validate:"max=1000"`
}

type aboutBody struct {
	BirthDay   int    `json:"birth_day" validate:"min=0,max=31"`
	BirthMonth int    `json:"birth_month" validate:"min=0,max=12"`
	AgeRange   string `json:"age_range" validate:"max=10"`
	Gender     string `json:"gender" validate:"max=20"`
}

type pictureBody struct {
	Picture string `json:"picture" validate:"max=50"`
}

type photoBody struct {
	Photo string `json:"photo" validate:"required"`
}

type signOutBody struct {
	Device     string `json:"device" validate:"max=40"`
	Everywhere bool   `json:"everywhere"`
	Visit      string `json:"visit" validate:"max=40"`
}

type codeStartBody struct {
	Email string `json:"email" validate:"max=320"`
	Next  string `json:"next" validate:"max=1000"`
}

type codeFinishBody struct {
	Flow  string `json:"flow" validate:"required,max=64"`
	Code  string `json:"code" validate:"max=20"`
	Agent string `json:"agent"`
	Visit string `json:"visit" validate:"max=40"`
}

type passwordSignInBody struct {
	Email    string `json:"email" validate:"max=320"`
	Password string `json:"password" validate:"max=600"`
	Agent    string `json:"agent"`
	Visit    string `json:"visit" validate:"max=40"`
}

type setPasswordBody struct {
	Password string `json:"password" validate:"max=600"`
	Visit    string `json:"visit" validate:"max=40"`
}

type deleteBody struct {
	Email string `json:"email" validate:"max=320"`
	Visit string `json:"visit" validate:"max=40"`
}

func noStore(w http.ResponseWriter) { w.Header().Set("Cache-Control", "no-store") }

// status says which ways in are open: Google (its keys are saved) and email codes (a way to send email is set up).
func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	google, email := h.Service.Enabled(r.Context()), h.Service.MailEnabled(r.Context())
	httpapi.JSON(w, http.StatusOK, map[string]bool{"enabled": google || email, "google": google, "email": email})
}

func cutAgent(a string) string {
	if len(a) > maxAgentChars {
		return a[:maxAgentChars]
	}
	return a
}

func (h *Handler) codeStart(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in codeStartBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.CodeStart(r.Context(), in.Email, in.Next, httpapi.NetworkOf(r))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) codeFinish(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in codeFinishBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.CodeFinish(r.Context(), CodeFinishIn{FlowSecret: in.Flow, Code: in.Code,
		OldToken: r.Header.Get(SessionHeader), UserAgent: cutAgent(in.Agent), Visit: in.Visit})
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) passwordSignIn(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in passwordSignInBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.PasswordSignIn(r.Context(), PasswordIn{Email: in.Email, Password: in.Password, Network: httpapi.NetworkOf(r),
		OldToken: r.Header.Get(SessionHeader), UserAgent: cutAgent(in.Agent), Visit: in.Visit})
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) setPassword(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in setPasswordBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if err := h.Service.SetPassword(r.Context(), r.Header.Get(SessionHeader), in.Password, in.Visit); err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]bool{"set": true})
}

func (h *Handler) start(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in startBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Start(r.Context(), in.Next)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) finish(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in finishBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.Finish(r.Context(), FinishIn{FlowSecret: in.Flow, Code: in.Code, State: in.State,
		OldToken: r.Header.Get(SessionHeader), UserAgent: cutAgent(in.Agent), Visit: in.Visit})
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	me, err := h.Service.Me(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, me)
}

func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in updateBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	me, err := h.Service.Update(r.Context(), r.Header.Get(SessionHeader), in.Name,
		Choice{Batches: in.BatchEmails, Offers: in.OffersEmails, Reviews: in.ReviewEmails, Place: in.Place, Words: in.Words})
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, me)
}

func (h *Handler) saveAbout(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in aboutBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	h.answerMe(w, r)(h.Service.SaveAbout(r.Context(), r.Header.Get(SessionHeader),
		About(in)))
}

func (h *Handler) savePicture(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in pictureBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	h.answerMe(w, r)(h.Service.SavePicture(r.Context(), r.Header.Get(SessionHeader), in.Picture))
}

func (h *Handler) savePhoto(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxPhotoBody)
	var in photoBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	h.answerMe(w, r)(h.Service.SavePhoto(r.Context(), r.Header.Get(SessionHeader), in.Photo))
}

// answerMe answers the account as it is after a profile save, or the refusal.
func (h *Handler) answerMe(w http.ResponseWriter, r *http.Request) func(Shopper, error) {
	return func(me Shopper, err error) {
		if err != nil {
			fail(w, r, err)
			return
		}
		noStore(w)
		httpapi.JSON(w, http.StatusOK, me)
	}
}

// photo is the shopper's own photo, only ever to the shopper; 404 when they have not chosen one.
func (h *Handler) photo(w http.ResponseWriter, r *http.Request) {
	b, err := h.Service.Photo(r.Context(), r.Header.Get(SessionHeader))
	if errors.Is(err, ErrNoPhoto) {
		noStore(w)
		httpapi.Error(w, r, http.StatusNotFound, "NO_PHOTO", "No photo.", nil)
		return
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(b) //nolint:gosec // a JPEG the server itself re-encoded (profilePhoto), sent as image/jpeg with nosniff
}

func (h *Handler) devices(w http.ResponseWriter, r *http.Request) {
	list, err := h.Service.Devices(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]any{"devices": list})
}

func (h *Handler) lists(w http.ResponseWriter, r *http.Request) {
	list, err := h.Service.Lists(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]any{"lists": list})
}

func (h *Handler) leave(w http.ResponseWriter, r *http.Request) {
	if err := h.Service.Leave(r.Context(), r.Header.Get(SessionHeader), chi.URLParam(r, "id")); err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) sizes(w http.ResponseWriter, r *http.Request) {
	out, err := h.Service.Sizes(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) codes(w http.ResponseWriter, r *http.Request) {
	out, err := h.Service.KeptCodes(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]any{"codes": out})
}

type sizeBody struct {
	Kind string `json:"kind" validate:"required,max=20"`
	Size string `json:"size" validate:"max=40"`
}

func (h *Handler) saveSize(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in sizeBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	out, err := h.Service.SaveSize(r.Context(), r.Header.Get(SessionHeader), in.Kind, in.Size)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, out)
}

func (h *Handler) saved(w http.ResponseWriter, r *http.Request) {
	list, err := h.Service.Saved(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]any{"pieces": list})
}

// savePiece keeps (on) or lets go of a saved piece, named by its web address.
func (h *Handler) savePiece(on bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := h.Service.Save(r.Context(), r.Header.Get(SessionHeader), chi.URLParam(r, "slug"), on); err != nil {
			fail(w, r, err)
			return
		}
		noStore(w)
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) signOut(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in signOutBody
	if r.ContentLength != 0 && !httpapi.Decode(w, r, &in) {
		return
	}
	n, err := h.Service.SignOut(r.Context(), r.Header.Get(SessionHeader), in.Device, in.Everywhere, in.Visit)
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]int{"ended": n})
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in deleteBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if err := h.Service.Delete(r.Context(), r.Header.Get(SessionHeader), in.Email, in.Visit); err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

// fail answers a refusal in plain words. Anything unexpected is logged and answered as our own fault.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	noStore(w)
	switch {
	case errors.Is(err, ErrOff):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "SIGN_IN_OFF", "Signing in is not open yet.", nil)
	case errors.Is(err, ErrBadRequest):
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", "Something in that was not right.", nil)
	case errors.Is(err, ErrFlowGone):
		httpapi.Error(w, r, http.StatusBadRequest, "SIGN_IN_EXPIRED", "That sign in took too long or was opened twice. Please try again.", nil)
	case errors.Is(err, ErrGoogle):
		// 503, never 502: Cloudflare puts its own page over a 502, and the shopper would lose these words.
		httpapi.Error(w, r, http.StatusServiceUnavailable, "GOOGLE_UNAVAILABLE", "Google did not answer just now. Please try again.", nil)
	case errors.Is(err, ErrUnverified):
		httpapi.Error(w, r, http.StatusForbidden, "EMAIL_NOT_VERIFIED", "Google has not confirmed this email yet, so it cannot be used to sign in.", nil)
	case errors.Is(err, ErrBlocked):
		httpapi.Error(w, r, http.StatusForbidden, "SIGN_IN_BLOCKED", "This account cannot sign in. Please write to us from the contact page.", nil)
	case errors.Is(err, ErrEmailTaken):
		httpapi.Error(w, r, http.StatusConflict, "EMAIL_TAKEN", "This email is already used by another Google account here. Please write to us from the contact page.", nil)
	case errors.Is(err, ErrTooManySaved):
		httpapi.Error(w, r, http.StatusConflict, "TOO_MANY_SAVED", "You can keep up to 200 saved pieces. Let one go to save another.", nil)
	case errors.Is(err, ErrNoSuchPiece):
		httpapi.Error(w, r, http.StatusNotFound, "NO_SUCH_PIECE", "That piece is not on the store just now.", nil)
	case errors.Is(err, ErrUnknownSize):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "UNKNOWN_SIZE", "That size is not in our size charts. Pick one from the list.", nil)
	case errors.Is(err, ErrNotOnList):
		httpapi.Error(w, r, http.StatusNotFound, "NOT_ON_LIST", "You are not on that list any more.", nil)
	case errors.Is(err, ErrNameNeeded):
		httpapi.Error(w, r, http.StatusForbidden, "NAME_NEEDED", "Please add your name to your account first.", nil)
	case errors.Is(err, ErrBadPhoto):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "PHOTO_INVALID", "That photo could not be used. Please choose another picture.", nil)
	case errors.Is(err, ErrSignedOut):
		httpapi.Error(w, r, http.StatusUnauthorized, "SIGNED_OUT", "You are signed out.", nil)
	case errors.Is(err, ErrWrongEmail):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "WRONG_EMAIL", "That is not this account's email. Type it exactly as shown to delete the account.", nil)
	case errors.Is(err, ErrMailOff):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "EMAIL_OFF", "Signing in by email is not open yet.", nil)
	case errors.Is(err, ErrMailFailed):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "EMAIL_FAILED", "We could not send the email just now. Please try again in a moment.", nil)
	case errors.Is(err, ErrBadEmail):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "EMAIL_INVALID", "Please check the email address.", nil)
	case errors.Is(err, ErrCodeGone):
		httpapi.Error(w, r, http.StatusGone, "CODE_EXPIRED", "That code has run out or was tried too many times. Please ask for a new one.", nil)
	case errors.Is(err, ErrCodeWrong):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "CODE_WRONG", "That code is not right. Please check it and try again.", nil)
	case errors.Is(err, ErrBadLogin):
		httpapi.Error(w, r, http.StatusUnauthorized, "PASSWORD_WRONG", "That email and password don't match. Email me a code to sign in.", nil)
	case errors.Is(err, ErrTooMany):
		httpapi.Error(w, r, http.StatusTooManyRequests, "TOO_MANY_TRIES", "Too many tries with a password. Please sign in with a code sent to your email.", nil)
	case errors.Is(err, ErrWeakPass):
		httpapi.Error(w, r, http.StatusUnprocessableEntity, "PASSWORD_WEAK", "Please choose a password of at least 10 characters that is not easy to guess.", nil)
	case errors.Is(err, ErrNotFresh):
		httpapi.Error(w, r, http.StatusForbidden, "CONFIRM_FIRST", "For your safety, please confirm it is you with a code first.", nil)
	case errors.Is(err, ErrBusy):
		httpapi.Error(w, r, http.StatusServiceUnavailable, "BUSY", "A lot of people are signing in right now. Please try again in a moment.", nil)
	default:
		httpapi.Internal(w, r, err)
	}
}
