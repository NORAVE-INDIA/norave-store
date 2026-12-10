// Package voice turns a shopper's spoken search into words with Groq's Whisper (owner, 10 Dec 2026, the same
// transcription Velocity uses). The key is the Groq key saved in Mission Control's Vault, copied to the store as
// groq_api_key. The recording is passed straight on and never kept, and no transcript is logged.
package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

// Secrets is the part of the store secrets reader voice search needs.
type Secrets interface {
	Get(ctx context.Context, name string) (string, error)
}

const (
	secretName = "groq_api_key" //nolint:gosec // G101: a setting name, not a credential
	// GroqURL is Groq's speech to text address.
	GroqURL = "https://api.groq.com/openai/v1/audio/transcriptions"
	// A search is a few seconds of speech, far under this; the API's 1 MB body limit is the outer wall.
	maxAudio = 900 << 10
	// More than any search needs; Whisper sometimes runs on when the room is noisy.
	maxRunes = 200
	// Voice searches the whole store may send Groq a minute, under the about 20 its free plan allows.
	storeWidePerMin = 18
)

// kinds maps the recording types phones send to the file name Groq reads the format from.
var kinds = map[string]string{
	"audio/webm": "voice.webm", // Chrome, Firefox, Android
	"audio/ogg":  "voice.ogg",
	"audio/mp4":  "voice.mp4", // Safari and every browser on an iPhone
	"audio/aac":  "voice.m4a",
}

// Handler answers voice search. Client and URL default to a 10 second client and Groq; tests point them at a stand-in.
type Handler struct {
	Secrets Secrets // nil when STORE_SECRETS_KEY is not set
	Client  *http.Client
	URL     string
	// Until when Groq is left alone after it refused (Unix nanoseconds); meanwhile shoppers' browsers listen instead.
	// shortcut: kept per API process, fine while the store runs one.
	restUntil atomic.Int64
}

// resting is true while Groq is left alone after refusing.
func (h *Handler) resting() bool { return time.Now().UnixNano() < h.restUntil.Load() }

// Routes adds GET /v1/search/voice (whether voice search is on) and POST /v1/search/voice (a recording in, words out).
func Routes(r chi.Router, h *Handler) {
	r.With(httpapi.RateLimitNetwork(30)).Get("/search/voice", h.ready)
	// One store wide allowance too, under Groq's free minute, so many shoppers at once never run it out for the rest
	// of the hour. shortcut: counted per API process, fine while the store runs one; share it in Redis past that.
	r.With(httpapi.RateLimitNetwork(12), httpapi.RateLimitBy(storeWidePerMin, func(*http.Request) string { return "voice" })).
		Post("/search/voice", h.transcribe)
}

// key is the Groq key, or "" when none is saved or it cannot be read.
func (h *Handler) key(ctx context.Context) string {
	if h.Secrets == nil {
		return ""
	}
	k, err := h.Secrets.Get(ctx, secretName)
	if err != nil && !errors.Is(err, storesecrets.ErrNotSet) {
		slog.WarnContext(ctx, "Could not read the Groq key for voice search", "error", err)
	}
	return strings.TrimSpace(k)
}

func (h *Handler) ready(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	httpapi.JSON(w, http.StatusOK, map[string]bool{"ready": !h.resting() && h.key(r.Context()) != ""})
}

const notHeard = "We could not hear that. Please try again."

func (h *Handler) transcribe(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	key := h.key(r.Context())
	if key == "" {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "VOICE_OFF", "Voice search is resting just now. Please type your search.", nil)
		return
	}
	if h.resting() {
		httpapi.Error(w, r, http.StatusServiceUnavailable, "VOICE_BUSY", busy, nil)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAudio)
	if err := r.ParseMultipartForm(maxAudio); err != nil { //nolint:gosec // G120: bounded by the MaxBytesReader just above
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			httpapi.Error(w, r, http.StatusRequestEntityTooLarge, "TOO_LONG", "That was a little long. Please say just what you are looking for.", nil)
			return
		}
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", notHeard, nil)
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	file, header, err := r.FormFile("audio")
	if err != nil {
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", notHeard, nil)
		return
	}
	defer func() { _ = file.Close() }()
	// "audio/webm;codecs=opus" counts as audio/webm.
	kind, _, _ := strings.Cut(header.Header.Get("Content-Type"), ";")
	name, ok := kinds[strings.TrimSpace(strings.ToLower(kind))]
	if !ok {
		httpapi.Error(w, r, http.StatusUnsupportedMediaType, "BAD_AUDIO", notHeard, nil)
		return
	}
	audio, err := io.ReadAll(file)
	if err != nil || len(audio) == 0 {
		httpapi.Error(w, r, http.StatusBadRequest, "BAD_REQUEST", notHeard, nil)
		return
	}

	text, err := h.ask(r.Context(), key, name, audio)
	if err != nil {
		var status errStatus
		if errors.As(err, &status) {
			if rest := restFor(int(status)); rest > 0 {
				// Out of credit, over its limit or the key refused: shoppers' browsers listen instead for a while.
				h.restUntil.Store(time.Now().Add(rest).UnixNano())
				slog.WarnContext(r.Context(), "Groq refused voice search, so shoppers' browsers listen instead for a while. If it repeats, check the Groq key and plan in Mission Control",
					"status", int(status), "rest_minutes", int(rest.Minutes()))
				httpapi.Error(w, r, http.StatusServiceUnavailable, "VOICE_BUSY", busy, nil)
				return
			}
		}
		slog.WarnContext(r.Context(), "Groq could not turn a voice search into words", "error", err, "audio_bytes", len(audio))
		httpapi.Error(w, r, http.StatusServiceUnavailable, "UNAVAILABLE", "We could not hear that just now. Please try again or type your search.", nil)
		return
	}
	httpapi.JSON(w, http.StatusOK, map[string]string{"text": text})
}

const busy = "Voice search is resting just now. Tap the mic once more."

// restFor is how long Groq is left alone after this answer: a minute past its limit (429), ten when the key is
// refused (401, 403) or the plan has no credit left (402), none for anything else, such as a moment's server error.
func restFor(status int) time.Duration {
	switch status {
	case http.StatusTooManyRequests:
		return time.Minute
	case http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden:
		return 10 * time.Minute
	}
	return 0
}

// errStatus is Groq answering with something other than 200; only the status is kept, never the body.
type errStatus int

func (e errStatus) Error() string { return "groq answered " + http.StatusText(int(e)) }

// ask sends the recording to Whisper and returns the words, trimmed and capped.
func (h *Handler) ask(ctx context.Context, key, name string, audio []byte) (string, error) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, err := mw.CreateFormFile("file", name)
	if err != nil {
		return "", err
	}
	if _, err := fw.Write(audio); err != nil {
		return "", err
	}
	// English on purpose: the pieces have English names, and Whisper left to guess writes Hindi in Devanagari, which
	// matches nothing in the store. Plain JSON back, and no guessing at the edges.
	for _, f := range [][2]string{{"model", "whisper-large-v3"}, {"language", "en"}, {"response_format", "json"}, {"temperature", "0"}} {
		if err := mw.WriteField(f[0], f[1]); err != nil {
			return "", err
		}
	}
	if err := mw.Close(); err != nil {
		return "", err
	}

	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	url := h.URL
	if url == "" {
		url = GroqURL
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+key)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	client := h.Client
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
		return "", errStatus(res.StatusCode)
	}
	var out struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&out); err != nil {
		return "", err
	}
	text := strings.TrimSpace(out.Text)
	if utf8.RuneCountInString(text) > maxRunes {
		text = string([]rune(text)[:maxRunes])
	}
	return text, nil
}
