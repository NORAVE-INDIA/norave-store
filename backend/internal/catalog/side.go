package catalog

import (
	"context"
	"fmt"
	"net/url"
	"slices"

	"github.com/jackc/pgx/v5/pgtype"
)

// Side is the half of the store a list is for (WOMENS-STORE-PLAN.md): his, hers, or neither, which is the whole store
// as it was before her side opened.
type Side string

// The two sides. The website names one only while her side is open.
const (
	SideAll   Side = ""
	SideMen   Side = "men"
	SideWomen Side = "women"
)

// ParseSide reads for= from the address. Anything unknown is the whole store.
func ParseSide(v url.Values) Side {
	if s := Side(v.Get("for")); s == SideMen || s == SideWomen {
		return s
	}
	return SideAll
}

// other is the half across the store; the whole store has none.
func (s Side) other() Side {
	switch s {
	case SideMen:
		return SideWomen
	case SideWomen:
		return SideMen
	}
	return SideAll
}

// shows reports whether a piece made for men, women or everyone belongs on this side.
func (s Side) shows(madeFor string) bool {
	return s == SideAll || madeFor != string(s.other())
}

// rail is the side whose rail and looks to read: the whole store shows his, as before her side opened.
func (s Side) rail() string {
	if s == SideWomen {
		return string(SideWomen)
	}
	return string(SideMen)
}

// key is a cache key of its own for each side, under the same tags, so one change clears them together.
func (s Side) key(base string) string {
	if s == SideAll {
		return base
	}
	return base + ":" + string(s)
}

// saidSide is the side the shopper's own words name ("boots for women"), else the one they are on. Only while the
// store has two sides, and never when both are named.
func saidSide(q string, on Side) Side {
	if on == SideAll {
		return on
	}
	said := SideAll
	words := wordsOf(q)
	for i, w := range words {
		s := sideWords[w]
		if i > 0 && words[i-1] == "cow" {
			continue // "cow boy hat" is a kind of hat, whoever wears it
		}
		if s != SideAll && said != SideAll && s != said {
			return on
		}
		if s != SideAll {
			said = s
		}
	}
	if said == SideAll {
		return on
	}
	return said
}

var sideWords = map[string]Side{"women": SideWomen, "womens": SideWomen, "woman": SideWomen, "ladies": SideWomen, "lady": SideWomen,
	"girl": SideWomen, "girls": SideWomen, "men": SideMen, "mens": SideMen, "man": SideMen, "gents": SideMen, "boy": SideMen, "boys": SideMen}

// audiences is who every live piece is made for, by id.
func (s *Service) audiences(ctx context.Context) (map[pgtype.UUID]string, error) {
	rows, err := s.store.ListProductAudiences(ctx)
	if err != nil {
		return nil, fmt.Errorf("list who the pieces are made for: %w", err)
	}
	out := make(map[pgtype.UUID]string, len(rows))
	for _, r := range rows {
		out[r.ID] = str(r.MadeFor)
	}
	return out, nil
}

// forAll puts a piece for everyone (1) after one made for the side (0).
func forAll(it item) int {
	if it.madeFor == string(SideWomen) {
		return 0
	}
	return 1
}

// split parts found pieces into the ones this side shows and the ones only the other side does, in the order given.
func (s Side) split(items []item) (mine, theirs []item) {
	if s == SideAll {
		return items, nil
	}
	for _, it := range items {
		if s.shows(it.madeFor) {
			mine = append(mine, it)
		} else {
			theirs = append(theirs, it)
		}
	}
	return mine, theirs
}

// forSide is the collection as one side sees it: hers opens with the pieces made for women and the ones for everyone
// follow, each in the owner's order. It never changes d.
func (d *collectionData) forSide(s Side) (mine *collectionData, theirs []item) {
	if s == SideAll {
		return d, nil
	}
	out := &collectionData{id: d.id, head: d.head}
	out.items, theirs = s.split(d.items)
	if s == SideWomen {
		slices.SortStableFunc(out.items, func(a, b item) int { return forAll(a) - forAll(b) })
		for i := range out.items {
			out.items[i].pos = i
		}
	}
	out.sum()
	return out, theirs
}
