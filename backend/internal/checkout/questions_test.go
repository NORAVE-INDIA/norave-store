package checkout

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

func TestQuestionCheck(t *testing.T) {
	ok := QuestionRequest{Name: " Harpreet   Kaur ", Email: " Harpreet@Example.com ", Body: "Hello\r\nthere"}
	name, email, body, err := ok.check()
	if err != nil || name != "Harpreet Kaur" || email != "harpreet@example.com" || body != "Hello\nthere" {
		t.Fatalf("got %q %q %q %v", name, email, body, err)
	}
	for field, q := range map[string]QuestionRequest{
		"name":  {Name: " \t ", Email: "a@example.com", Body: "Hi"},
		"email": {Name: "A", Email: "9876543210", Body: "Hi"},
		"body":  {Name: "A", Email: "a@example.com", Body: strings.Repeat("a", MaxTicketWords+1)},
	} {
		_, _, _, err := q.check()
		var bad QuestionFields
		if !errors.As(err, &bad) || len(bad) != 1 || bad[field] == "" {
			t.Errorf("%s: got %v", field, err)
		}
	}
	if _, _, _, err := (QuestionRequest{Name: strings.Repeat("a", 101), Email: "x", Body: ""}).check(); err == nil {
		t.Error("everything wrong is refused")
	}
}

func TestQuestionLetters(t *testing.T) {
	q := dbq.QuestionForMailRow{Number: "T-1001", Name: "Visit bad.example", Email: "a@example.com", Reply: "Yes.\nFrom <b>February</b>.", Outcome: "Told."}
	site := []byte(`{"brand":{"name":"NORAVÉ","tagline":"T"},"contact":{"email":"care@example.com"},"emails":{"order_question_opened":{"subject":"Hello {customer_name}","body":"Hi {customer_name}"}}}`)
	for kind, want := range map[string]string{
		MailQuestionOpened: "We reply within 48 hours",
		MailQuestionReply:  "From &lt;b&gt;February&lt;/b&gt;.",
		MailQuestionClosed: "Told.",
	} {
		l := questionLetter(context.Background(), q, kind, publishedWords(site, kind))
		if l.To != q.Email || l.ReplyTo != "care@example.com" || !strings.Contains(l.HTML, want) || !strings.Contains(l.HTML+l.Subject, "T-1001") {
			t.Errorf("%s: %+v", kind, l)
		}
		// Nobody proved the address is theirs, so the first email never carries what was typed, even if asked to.
		if kind == MailQuestionOpened && strings.Contains(l.HTML+l.Subject+l.Text, "bad.example") {
			t.Errorf("the first email repeats the name typed: %s", l.Text)
		}
	}
}
