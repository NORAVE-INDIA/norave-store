package site

import "testing"

func TestDecodeWomen(t *testing.T) {
	for name, c := range map[string]struct {
		payload, state, wall string
		menu                 int
	}{
		"a site from before her side":     {`{"brand":{"name":"NORAVÉ"}}`, WomenOff, WallMoving, 0},
		"open, still, a hidden menu link": {`{"brand":{"name":"NORAVÉ"},"women":{"state":"everyone","wall":"still","nav":[{"label":"Shop","href":"/women/shop"},{"label":"Lookbook","href":"/women/lookbook","hidden":true}]}}`, WomenEveryone, WallStill, 1},
		"team":                            {`{"brand":{"name":"NORAVÉ"},"women":{"state":"team"}}`, WomenTeam, WallMoving, 0},
		"a state nobody knows":            {`{"brand":{"name":"NORAVÉ"},"women":{"state":"open","wall":"fast"}}`, WomenOff, WallMoving, 0},
	} {
		t.Run(name, func(t *testing.T) {
			s, err := Decode([]byte(c.payload))
			if err != nil {
				t.Fatal(err)
			}
			if w := s.Women; w.State != c.state || w.Wall != c.wall || w.Nav == nil || len(w.Nav) != c.menu {
				t.Errorf("got %+v", w)
			}
		})
	}
}
