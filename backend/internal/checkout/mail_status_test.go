package checkout

import (
	"errors"
	"testing"
)

func TestEmailStatus(t *testing.T) {
	off := errors.New("email sending is not set up")
	isOff := func(err error) bool { return errors.Is(err, off) }
	tests := []struct {
		name string
		err  error
		want string
	}{
		{"sent", nil, "sent"},
		{"email not set up", off, "not_set_up"},
		{"email not set up, wrapped", errors.Join(errors.New("send"), off), "not_set_up"},
		{"the sender refused it", errors.New("resend said no"), "failed"},
	}
	for _, tt := range tests {
		if got := emailStatus(tt.err, isOff); got != tt.want {
			t.Errorf("%s: emailStatus = %q, want %q", tt.name, got, tt.want)
		}
	}
	if emailStatus(off, nil) != "failed" {
		t.Error("without a way to tell, a failure is a failure")
	}
}
