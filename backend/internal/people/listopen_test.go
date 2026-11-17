package people

import "testing"

func TestListOpen(t *testing.T) {
	cases := []struct {
		state  string
		taking bool
		want   bool
	}{
		{"notify", false, true},
		{"preorder", false, true},
		{"preorder", true, false},
		{"ready", false, false},
	}
	for _, c := range cases {
		if got := listOpen(c.state, c.taking); got != c.want {
			t.Errorf("listOpen(%s, %v) = %v", c.state, c.taking, got)
		}
	}
}
