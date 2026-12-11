package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"strconv"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/storesecrets"
)

// groqKey is the store secret Groq's key is saved as.
const groqKey = "groq_api_key"

type fakeSecrets map[string]string

func (f fakeSecrets) Get(_ context.Context, name string) (string, error) {
	v, ok := f[name]
	if !ok {
		return "", storesecrets.ErrNotSet
	}
	return v, nil
}

// recording is a multipart body with one audio part of the given type.
func recording(t *testing.T, kind string, audio []byte) (*bytes.Buffer, string) {
	t.Helper()
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="audio"; filename="voice"`)
	h.Set("Content-Type", kind)
	pw, err := mw.CreatePart(h)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = pw.Write(audio)
	_ = mw.Close()
	return &b, mw.FormDataContentType()
}

func TestTranscribe(t *testing.T) {
	type seen struct{ auth, file, model string }
	tests := []struct {
		name     string
		secrets  Secrets
		kind     string
		audio    []byte
		groq     int    // Groq's status; 0 means Groq must not be called
		groqText string // Groq's words
		want     int
		wantCode string
		wantText string
		wantFile string
	}{
		{name: "heard", secrets: fakeSecrets{groqKey: " k1 "}, kind: "audio/webm;codecs=opus", audio: []byte("opus"), groq: 200, groqText: "  brown felt hat ", want: 200, wantText: "brown felt hat", wantFile: "voice.webm"},
		{name: "an iPhone recording", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/mp4", audio: []byte("aac"), groq: 200, groqText: "boots", want: 200, wantText: "boots", wantFile: "voice.mp4"},
		{name: "long words are capped", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: []byte("x"), groq: 200, groqText: strings.Repeat("é", 300), want: 200, wantText: strings.Repeat("é", maxRunes)},
		{name: "no key saved", secrets: fakeSecrets{}, kind: "audio/webm", audio: []byte("x"), want: 503},
		{name: "no secrets reader", secrets: nil, kind: "audio/webm", audio: []byte("x"), want: 503},
		{name: "not audio", secrets: fakeSecrets{groqKey: "k1"}, kind: "text/html", audio: []byte("<p>"), want: 415},
		{name: "empty recording", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: nil, want: 400},
		{name: "too long", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: bytes.Repeat([]byte("x"), maxAudio+1), want: 413},
		{name: "Groq over its limit", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: []byte("x"), groq: 429, want: 503, wantCode: "VOICE_BUSY"},
		{name: "Groq out of credit", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: []byte("x"), groq: 402, want: 503, wantCode: "VOICE_BUSY"},
		{name: "Groq key refused", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: []byte("x"), groq: 401, want: 503, wantCode: "VOICE_BUSY"},
		{name: "Groq down a moment", secrets: fakeSecrets{groqKey: "k1"}, kind: "audio/webm", audio: []byte("x"), groq: 502, want: 503, wantCode: "UNAVAILABLE"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var got seen
			called := false
			groq := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				called = true
				got.auth = r.Header.Get("Authorization")
				if f, h, err := r.FormFile("file"); err == nil {
					got.file = h.Filename
					_, _ = io.Copy(io.Discard, f)
				}
				got.model = r.FormValue("model")
				w.WriteHeader(tt.groq)
				_ = json.NewEncoder(w).Encode(map[string]string{"text": tt.groqText})
			}))
			defer groq.Close()

			r := chi.NewRouter()
			Routes(r, &Handler{Secrets: tt.secrets, Client: groq.Client(), URL: groq.URL})
			body, ct := recording(t, tt.kind, tt.audio)
			req := httptest.NewRequest(http.MethodPost, "/search/voice", body)
			req.Header.Set("Content-Type", ct)
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)

			if rec.Code != tt.want {
				t.Fatalf("status %d, want %d: %s", rec.Code, tt.want, rec.Body)
			}
			if called != (tt.groq != 0) {
				t.Fatalf("Groq called %v, want %v", called, tt.groq != 0)
			}
			if tt.want != 200 {
				var e struct{ Error struct{ Code string } }
				_ = json.Unmarshal(rec.Body.Bytes(), &e)
				if tt.wantCode != "" && e.Error.Code != tt.wantCode {
					t.Errorf("code %q, want %q", e.Error.Code, tt.wantCode)
				}
				return
			}
			var out struct{ Text string }
			_ = json.Unmarshal(rec.Body.Bytes(), &out)
			if out.Text != tt.wantText {
				t.Errorf("text %q, want %q", out.Text, tt.wantText)
			}
			if got.auth != "Bearer k1" || got.model != "whisper-large-v3" {
				t.Errorf("Groq got auth %q model %q", got.auth, got.model)
			}
			if tt.wantFile != "" && got.file != tt.wantFile {
				t.Errorf("file %q, want %q", got.file, tt.wantFile)
			}
		})
	}
}

func TestReady(t *testing.T) {
	for _, tt := range []struct {
		name    string
		secrets Secrets
		want    string
	}{
		{"key saved", fakeSecrets{groqKey: "k1"}, `{"ready":true}`},
		{"blank key", fakeSecrets{groqKey: "  "}, `{"ready":false}`},
		{"no key", fakeSecrets{}, `{"ready":false}`},
		{"no reader", nil, `{"ready":false}`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			r := chi.NewRouter()
			Routes(r, &Handler{Secrets: tt.secrets})
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/search/voice", nil))
			if got := strings.TrimSpace(rec.Body.String()); rec.Code != 200 || got != tt.want {
				t.Fatalf("got %d %s, want %s", rec.Code, got, tt.want)
			}
		})
	}
}

func TestStoreWideAllowance(t *testing.T) {
	groq := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"text": "boots"})
	}))
	defer groq.Close()
	r := chi.NewRouter()
	Routes(r, &Handler{Secrets: fakeSecrets{groqKey: "k1"}, Client: groq.Client(), URL: groq.URL})
	// Each shopper from their own address, well inside their own allowance: the store's own still runs out.
	limited := 0
	for i := range storeWidePerMin + 2 {
		body, ct := recording(t, "audio/webm", []byte("x"))
		req := httptest.NewRequest(http.MethodPost, "/search/voice", body)
		req.Header.Set("Content-Type", ct)
		req.RemoteAddr = "203.0.113." + strconv.Itoa(i+1) + ":4000"
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			limited++
		}
	}
	if limited != 2 {
		t.Fatalf("%d refused, want 2", limited)
	}
}

func TestRestsAfterGroqRefuses(t *testing.T) {
	calls := 0
	groq := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		w.WriteHeader(http.StatusPaymentRequired)
	}))
	defer groq.Close()
	r := chi.NewRouter()
	h := &Handler{Secrets: fakeSecrets{groqKey: "k1"}, Client: groq.Client(), URL: groq.URL}
	Routes(r, h)
	say := func() int {
		body, ct := recording(t, "audio/webm", []byte("x"))
		req := httptest.NewRequest(http.MethodPost, "/search/voice", body)
		req.Header.Set("Content-Type", ct)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	ready := func() bool {
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/search/voice", nil))
		var out struct{ Ready bool }
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return out.Ready
	}
	if !ready() {
		t.Fatal("not ready before Groq refused")
	}
	say()
	if ready() {
		t.Error("still ready while Groq rests")
	}
	if code := say(); code != http.StatusServiceUnavailable || calls != 1 {
		t.Errorf("while resting: status %d, Groq asked %d times, want 503 and once", code, calls)
	}
	// The rest over, Groq is asked again.
	h.rest.Clear()
	if !ready() {
		t.Error("not ready after the rest")
	}
}
