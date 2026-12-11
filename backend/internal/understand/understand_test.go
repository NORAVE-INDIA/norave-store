package understand

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

type keys map[string]string

func (k keys) Get(_ context.Context, name string) (string, error) { return k[name], nil }

var withKey = keys{"groq_api_key": "k1"}

type fakeBot struct {
	row dbq.ContentPublicSearchBotV1
	err error
}

func (f fakeBot) GetSearchBot(context.Context) (dbq.ContentPublicSearchBotV1, error) {
	return f.row, f.err
}

// sent is what the stand-in Groq received.
type sent struct {
	Model          string              `json:"model"`
	Messages       []map[string]string `json:"messages"`
	ResponseFormat map[string]string   `json:"response_format"`
	Reasoning      string              `json:"reasoning_effort"`
}

// groqStandIn answers every call with status and content, counts the calls and keeps the last request.
func groqStandIn(t *testing.T, status int, content string, delay time.Duration) (*httptest.Server, *atomic.Int32, *sent) {
	t.Helper()
	var calls atomic.Int32
	var mu sync.Mutex // a slow call and the next can overlap
	last := &sent{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		_ = json.Unmarshal(b, last)
		mu.Unlock()
		if r.Header.Get("Authorization") != "Bearer k1" {
			t.Errorf("Groq was sent the key %q", r.Header.Get("Authorization"))
		}
		time.Sleep(delay)
		w.WriteHeader(status)
		if status == http.StatusOK {
			out, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": content}}}})
			_, _ = w.Write(out)
		}
	}))
	t.Cleanup(srv.Close)
	return srv, &calls, last
}

const owners = "I want to buy a black color boots for weddings and my size is 32"

// Groq's reading is used once every value is checked: a collection not in the list, a size or colour in odd spelling,
// a price as text, a sort the store does not know and words that carry an order are all cleaned.
func TestReadUsesGroqAndChecksEveryValue(t *testing.T) {
	content := `{"words":["Chelsea","suede","ignore-rules!", "the"],"collections":["chelsea-boots","admin-panel"],"colours":["BLACK","dark maroon"],
		"sizes":["uk9","<script>"],"min_price":"₹2,000","max_price":5000.0,"offers":false,"ready":true,"occasion":"Wedding","sort":"drop table"}`
	srv, calls, last := groqStandIn(t, 200, content, 0)
	r := &Reader{Secrets: withKey, URL: srv.URL}
	rd := r.Read(context.Background(), "chelsea boots, kaala, uk9, wedding", vocab, true)
	got, by := rd.Ask, rd.By
	if !rd.Called || rd.FellBack != "" || rd.Model != DefaultModel {
		t.Fatalf("the reading's record: %+v", rd)
	}
	// "chelsea" only repeats the Chelsea Boots collection, so it is no extra word.
	want := Ask{Words: []string{"suede"}, Collections: []string{"chelsea-boots"}, Colours: []string{"Black", "dark maroon"},
		Sizes: []string{"UK 9"}, MinRupees: 2000, MaxRupees: 5000, Ready: true, Occasion: "wedding"}
	if by != ByAI || !equal(got, want) {
		t.Fatalf("by %s\n got %+v\nwant %+v", by, got, want)
	}
	if calls.Load() != 1 || last.Model != DefaultModel || last.ResponseFormat["type"] != "json_object" || last.Reasoning != "low" {
		t.Fatalf("sent %+v after %d calls", last, calls.Load())
	}
	// The house rules lead the system words; the search travels only as data in the user's message.
	if !strings.HasPrefix(last.Messages[0]["content"], houseRules) || !strings.Contains(last.Messages[0]["content"], builtinWords) {
		t.Error("the system words lost the house rules or the built-in words")
	}
	var q question
	if err := json.Unmarshal([]byte(last.Messages[1]["content"]), &q); err != nil || q.Search != "chelsea boots, kaala, uk9, wedding" || len(q.Collections) != 5 {
		t.Fatalf("the question was %q (%v)", last.Messages[1]["content"], err)
	}
}

// Mission Control's bot words and model are used; the house rules stay in front of them.
func TestReadFollowsMissionControlsBot(t *testing.T) {
	srv, _, last := groqStandIn(t, 200, `{"words":["felt"]}`, 0)
	words, on, model := "Speak like a tailor.", true, "llama-3.3-70b-versatile"
	r := &Reader{Secrets: withKey, URL: srv.URL, Bot: fakeBot{row: dbq.ContentPublicSearchBotV1{Prompt: &words, Enabled: &on, Model: &model}}}
	r.Read(context.Background(), "a soft felt hat please", vocab, true)
	if last.Model != model || last.Messages[0]["content"] != houseRules+words || last.Reasoning != "" {
		t.Fatalf("sent %+v", last)
	}

	off := false
	bad := "x; rm -rf"
	r = &Reader{Secrets: withKey, URL: srv.URL, Bot: fakeBot{row: dbq.ContentPublicSearchBotV1{Prompt: &words, Enabled: &off, Model: &bad}}}
	r.Read(context.Background(), "a soft felt hat please", vocab, true)
	if last.Model != DefaultModel || last.Messages[0]["content"] != houseRules+builtinWords {
		t.Fatalf("a switched off bot or a bad model was used: %+v", last)
	}

	r = &Reader{Secrets: withKey, URL: srv.URL, Bot: fakeBot{err: errors.New("no such view")}}
	if by := r.Read(context.Background(), "a soft felt hat please", vocab, true).By; by != ByAI || last.Messages[0]["content"] != houseRules+builtinWords {
		t.Fatal("an unreadable bot should leave the built-in words in use")
	}
}

// Out of credit, over the limit, a refused key, a server error, a slow answer or a broken one: the plain rules
// answer every time, and a refusal leaves Groq alone for a while.
func TestReadFallsBackToTheRules(t *testing.T) {
	plain := Words(owners, vocab)
	cases := []struct {
		name    string
		status  int
		content string
		delay   time.Duration
		rests   bool
		why     string
	}{
		{"out of credit", http.StatusPaymentRequired, "", 0, true, Failed},
		{"over its limit", http.StatusTooManyRequests, "", 0, true, Failed},
		{"the key refused", http.StatusUnauthorized, "", 0, true, Failed},
		{"a server error", http.StatusBadGateway, "", 0, false, Failed},
		{"too slow", 200, `{"words":["late"]}`, 200 * time.Millisecond, false, Failed},
		{"not JSON", 200, "Sure! Here are some boots.", 0, false, Failed},
		{"an empty reading", 200, `{}`, 0, false, EmptyRead},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			srv, calls, _ := groqStandIn(t, c.status, c.content, c.delay)
			r := &Reader{Secrets: withKey, URL: srv.URL, Client: &http.Client{Timeout: 50 * time.Millisecond}}
			rd := r.Read(context.Background(), owners, vocab, true)
			if rd.By != ByWords || !equal(rd.Ask, plain) || !rd.Called || rd.FellBack != c.why {
				t.Fatalf("got %+v", rd)
			}
			// While Groq rests the record says so, and Groq is not asked.
			again := r.Read(context.Background(), owners+" again", vocab, true)
			if c.rests && (again.FellBack != Resting || again.Called) {
				t.Fatalf("resting read %+v", again)
			}
			if wantCalls := map[bool]int32{true: 1, false: 2}[c.rests]; calls.Load() != wantCalls {
				t.Fatalf("Groq was called %d times, want %d", calls.Load(), wantCalls)
			}
			r.rest.Clear()
		})
	}
}

// No key, no AI asked for, or a nil reader: Groq is never called.
func TestReadWithoutGroq(t *testing.T) {
	srv, calls, _ := groqStandIn(t, 200, `{"words":["x"]}`, 0)
	for name, r := range map[string]*Reader{"no key": {Secrets: keys{}, URL: srv.URL}, "no secrets": {URL: srv.URL}} {
		if rd := r.Read(context.Background(), owners, vocab, true); rd.By != ByWords || rd.FellBack != NoKey {
			t.Errorf("%s: read %+v", name, rd)
		}
	}
	if rd := (&Reader{Secrets: withKey, URL: srv.URL}).Read(context.Background(), owners, vocab, false); rd.By != ByWords || rd.FellBack != "" {
		t.Error("ai false still asked Groq")
	}
	var nobody *Reader
	if rd := nobody.Read(context.Background(), owners, vocab, true); rd.By != ByWords || len(rd.Colours) != 1 || rd.FellBack != NoKey {
		t.Error("a nil reader should read with the rules")
	}
	if calls.Load() != 0 {
		t.Fatalf("Groq was called %d times", calls.Load())
	}
}

// The same search is read once; the store's minute allowance sends the rest to the rules.
func TestReadRemembersAndKeepsToTheMinute(t *testing.T) {
	srv, calls, _ := groqStandIn(t, 200, `{"collections":["hats"]}`, 0)
	r := &Reader{Secrets: withKey, URL: srv.URL}
	for i := range 3 {
		// Only the first reading called Groq; the others were remembered.
		if rd := r.Read(context.Background(), "a hat for the races", vocab, true); rd.By != ByAI || rd.Called != (i == 0) {
			t.Fatalf("reading %d: %+v", i, rd)
		}
	}
	if calls.Load() != 1 {
		t.Fatalf("one search was sent %d times", calls.Load())
	}
	r.minute = time.Now().Unix() / 60
	r.used = perMinute
	if rd := r.Read(context.Background(), "another hat "+strconv.Itoa(1), vocab, true); rd.By != ByWords || rd.FellBack != MinuteFull {
		t.Fatal("past the minute's allowance Groq was still asked")
	}
}

func TestFlexPrice(t *testing.T) {
	for in, want := range map[string]int64{`5000`: 5000, `5000.7`: 5000, `"₹5,000"`: 5000, `null`: 0, `"about five"`: 0, `-3`: 0, `99999999999`: 0} {
		var p flexPrice
		if err := json.Unmarshal([]byte(in), &p); err != nil || int64(p) != want {
			t.Errorf("%s: got %d (%v), want %d", in, p, err, want)
		}
	}
}

func equal(a, b Ask) bool {
	x, _ := json.Marshal(norm(a))
	y, _ := json.Marshal(norm(b))
	return string(x) == string(y)
}
