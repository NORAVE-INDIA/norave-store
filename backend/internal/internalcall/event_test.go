package internalcall

import (
	"fmt"
	"strings"
	"testing"
)

func eventJSON(mutate func(m map[string]string)) []byte {
	m := map[string]string{
		"event_id":  `"` + vectorEventID + `"`,
		"event":     `"product.published"`,
		"entity":    `"product"`,
		"entity_id": `"018f0000-0000-7000-8000-000000000002"`,
		"version":   `1`,
		"tags":      `["product:018f0000-0000-7000-8000-000000000002","products"]`,
	}
	if mutate != nil {
		mutate(m)
	}
	return []byte(fmt.Sprintf(`{"event_id":%s,"event":%s,"entity":%s,"entity_id":%s,"entity_version":%s,"tags":%s}`,
		m["event_id"], m["event"], m["entity"], m["entity_id"], m["version"], m["tags"]))
}

func TestParseEvent(t *testing.T) {
	tagN := func(n int) string {
		parts := make([]string, n)
		for i := range parts {
			parts[i] = `"product:a` + fmt.Sprint(i) + `"`
		}
		return "[" + strings.Join(parts, ",") + "]"
	}
	cases := []struct {
		name    string
		mutate  func(m map[string]string)
		raw     string
		wantErr bool
	}{
		{"valid", nil, "", false},
		{"null version", func(m map[string]string) { m["version"] = "null" }, "", false},
		{"site event", func(m map[string]string) {
			m["event"], m["entity"], m["entity_id"], m["tags"] = `"site.published"`, `"site"`, `"site"`, `["site"]`
		}, "", false},
		{"bad event", func(m map[string]string) { m["event"] = `"product.exploded"` }, "", true},
		{"bad entity", func(m map[string]string) { m["entity"] = `"invoice"` }, "", true},
		{"bad event id", func(m map[string]string) { m["event_id"] = `"not-a-uuid"` }, "", true},
		{"bad entity id", func(m map[string]string) { m["entity_id"] = `"a b"` }, "", true},
		{"negative version", func(m map[string]string) { m["version"] = "-1" }, "", true},
		{"tag with upper case", func(m map[string]string) { m["tags"] = `["Products"]` }, "", true},
		{"tag with two colons", func(m map[string]string) { m["tags"] = `["product:a:b"]` }, "", true},
		{"tag with space", func(m map[string]string) { m["tags"] = `["product:a b"]` }, "", true},
		{"tag value 121 chars", func(m map[string]string) { m["tags"] = `["product:` + strings.Repeat("a", 121) + `"]` }, "", true},
		{"tag value 120 chars", func(m map[string]string) { m["tags"] = `["product:` + strings.Repeat("a", 120) + `"]` }, "", false},
		{"no tags", func(m map[string]string) { m["tags"] = `[]` }, "", true},
		{"null tags", func(m map[string]string) { m["tags"] = `null` }, "", true},
		{"50 tags", func(m map[string]string) { m["tags"] = tagN(50) }, "", false},
		{"51 tags", func(m map[string]string) { m["tags"] = tagN(51) }, "", true},
		{"unknown field", nil, strings.Replace(string(eventJSON(nil)), `"tags"`, `"extra":1,"tags"`, 1), true},
		{"trailing data", nil, string(eventJSON(nil)) + `{}`, true},
		{"not json", nil, `nope`, true},
		{"empty", nil, ``, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			body := []byte(tc.raw)
			if tc.raw == "" && tc.name != "empty" {
				body = eventJSON(tc.mutate)
			}
			_, err := ParseEvent(body)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tc.wantErr)
			}
		})
	}
}

func TestVectorBodyIsAValidEvent(t *testing.T) {
	if _, err := ParseEvent([]byte(vectorBody)); err != nil {
		t.Fatal(err)
	}
}
