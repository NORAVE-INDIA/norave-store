package checkout

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestCheckTeamReview(t *testing.T) {
	seen := time.Date(2026, 12, 10, 9, 0, 0, 123456000, time.UTC)
	actor := "mc:0190a5c4-0000-7000-8000-000000000001"
	cases := []struct {
		name   string
		action string
		d      ReviewDecision
		want   teamReview
		err    error
	}{
		{"approve", "approve", ReviewDecision{Actor: actor, Seen: seen}, teamReview{state: "shown", photos: true}, nil},
		{"approve without photos", "approve_words", ReviewDecision{Actor: actor, Seen: seen}, teamReview{state: "shown"}, nil},
		{"hide with a listed reason", "hide", ReviewDecision{Actor: actor, Seen: seen, Reason: "personal"}, teamReview{state: "hidden", reason: "personal"}, nil},
		{"hide with no reason", "hide", ReviewDecision{Actor: actor, Seen: seen}, teamReview{}, ErrBadRequest},
		{"hide with an unlisted reason", "hide", ReviewDecision{Actor: actor, Seen: seen, Reason: "rude"}, teamReview{}, ErrBadRequest},
		{"a decision without the version read", "approve", ReviewDecision{Actor: actor}, teamReview{}, ErrBadRequest},
		{"reply tidied", "reply", ReviewDecision{Actor: actor, Seen: seen, Reply: "  Thank you,   Aarav.  "}, teamReview{reply: "Thank you, Aarav.", isReply: true}, nil},
		{"reply removed", "reply", ReviewDecision{Actor: actor, Seen: seen, Reply: "   "}, teamReview{isReply: true}, nil},
		{"reply too long", "reply", ReviewDecision{Actor: actor, Seen: seen, Reply: strings.Repeat("a", 601)}, teamReview{}, ErrBadRequest},
		{"a reply without the version read", "reply", ReviewDecision{Actor: actor, Reply: "Thank you."}, teamReview{}, ErrBadRequest},
		{"not the team", "approve", ReviewDecision{Actor: "someone", Seen: seen}, teamReview{}, ErrBadRequest},
		{"an unknown action", "delete", ReviewDecision{Actor: actor, Seen: seen}, teamReview{}, ErrBadRequest},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := checkTeamReview(c.action, c.d)
			if !errors.Is(err, c.err) {
				t.Fatalf("error %v, want %v", err, c.err)
			}
			if err == nil && got != c.want {
				t.Fatalf("got %+v, want %+v", got, c.want)
			}
		})
	}
}
