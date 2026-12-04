package catalog

import "testing"

func TestSizeChartOf(t *testing.T) {
	if c := sizeChartOf("", []byte(`[]`), []byte(`[]`), ""); c != nil {
		t.Errorf("no chart: %+v", c)
	}
	if c := sizeChartOf("hats", []byte(`not json`), []byte(`[]`), ""); c != nil {
		t.Errorf("a broken chart is left out: %+v", c)
	}
	c := sizeChartOf("hats", []byte(`["Hat size","Head (cm)"]`), []byte(`[["7","56"]]`), "Measure.")
	if c == nil || c.Kind != "hats" || len(c.Columns) != 2 || len(c.Rows) != 1 || c.Rows[0][1] != "56" || c.Note != "Measure." {
		t.Fatalf("chart: %+v", c)
	}
	if c := sizeChartOf("boots", []byte(`["UK"]`), []byte(`null`), ""); c == nil || c.Rows == nil {
		t.Errorf("a chart with no rows has an empty list, never null: %+v", c)
	}
}
