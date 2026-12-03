package catalog

import "testing"

func TestJSONListReadsDetailsAndNeverNull(t *testing.T) {
	got := jsonList[Detail]([]byte(`[{"label":"Material","value":"Felt"}]`))
	if len(got) != 1 || got[0] != (Detail{Label: "Material", Value: "Felt"}) {
		t.Errorf("details = %v", got)
	}
	for _, raw := range [][]byte{nil, []byte("null"), []byte("not json")} {
		if got := jsonList[Question](raw); got == nil || len(got) != 0 {
			t.Errorf("%q should read as an empty list, got %v", raw, got)
		}
	}
}
