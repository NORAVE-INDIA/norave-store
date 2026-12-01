package parcels

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestStepOf(t *testing.T) {
	for status, want := range map[int]string{23: StepAttention, 6: StepLeftUs, 42: StepLeftUs, 18: StepOnTheRoad, 38: StepOnTheRoad, 17: StepOutForDelivery,
		7: StepDelivered, 21: StepAttention, 9: StepAttention, 12: StepAttention, 19: "", 0: "", 999: ""} {
		if got := StepOf(status); got != want {
			t.Errorf("StepOf(%d) = %q, want %q", status, got, want)
		}
	}
}

// Only the town reaches a shopper: never a hub code, a courier's place code or a state.
func TestCity(t *testing.T) {
	for in, want := range map[string]string{
		"Jaipur_Sez_GW (Rajasthan)":               "Jaipur",
		"Mumbai_MiraRdIndEstate_I (Maharashtra)":  "Mumbai",
		"MADANPALLI, Madanapalli, ANDHRA PRADESH": "Madanapalli",
		"BLR/FC1, BANGALORE, KARNATAKA":           "Bangalore",
		"NA":                                      "",
		"":                                        "",
		"FC123 (Delhi)":                           "",
		"new delhi":                               "New Delhi",
		"Jaipur, Rajasthan, India":                "Jaipur",
		",":                                       "",
		"_":                                       "",
		"()":                                      "",
	} {
		if got := City(in); got != want {
			t.Errorf("City(%q) = %q, want %q", in, got, want)
		}
	}
}

// The webhook body from Shiprocket's docs (2 Dec 2026), trimmed: times in IST, sr-status as text, a number or NA.
const webhookSample = `{"awb":"19041424751540","courier_name":"Delhivery Surface","current_status":"IN TRANSIT","current_status_id":20,
"shipment_status":"IN TRANSIT","shipment_status_id":18,"current_timestamp":"23 05 2023 11:43:52","etd":"2023-05-23 15:40:19",
"scans":[{"date":"2023-05-19 15:32:17","status":"X-PPOM","activity":"In Transit - Shipment picked up","location":"Chomu_SamodRd_D (Rajasthan)","sr-status":"42","sr-status-label":"PICKED UP"},
{"date":"2023-05-19 17:19:14","status":"X-DBL1F","activity":"In Transit - Added to Bag","location":"Chomu_SamodRd_D (Rajasthan)","sr-status":"NA","sr-status-label":"NA"},
{"date":"2023-05-20 12:23:44","status":"X-ILL2F","activity":"In Transit - Trip Arrived","location":"Jaipur_Sez_GW (Rajasthan)","sr-status":18,"sr-status-label":"IN TRANSIT"}]}`

func TestWebhookBody(t *testing.T) {
	var w Webhook
	if err := json.Unmarshal([]byte(webhookSample), &w); err != nil {
		t.Fatal(err)
	}
	tr, ok := w.Tracking()
	if !ok || tr.AWB != "19041424751540" || tr.Status != 18 || StepOf(tr.Status) != StepOnTheRoad || len(tr.Scans) != 3 {
		t.Fatalf("tracking %+v", tr)
	}
	if tr.ExpectedBy == nil || tr.ExpectedBy.UTC().Format(time.RFC3339) != "2023-05-23T10:10:19Z" {
		t.Errorf("expected day is read in IST: %v", tr.ExpectedBy)
	}
	if tr.Scans[0].Status != 42 || tr.Scans[1].Status != 0 || tr.Scans[2].Status != 18 || City(tr.Scans[2].Location) != "Jaipur" {
		t.Errorf("scans %+v", tr.Scans)
	}
}

// The client signs in once, tracks many parcels in one call, and signs in again when Shiprocket refuses the token.
func TestClient(t *testing.T) {
	var logins, tracks atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/auth/login":
			n := logins.Add(1)
			_, _ = io.WriteString(w, `{"token":"t`+strconv.Itoa(int(n))+`"}`)
		case "/courier/track/awbs":
			if tracks.Add(1) == 2 && r.Header.Get("Authorization") == "Bearer t1" {
				w.WriteHeader(http.StatusUnauthorized) // the first token has run out
				return
			}
			raw, _ := io.ReadAll(r.Body)
			if !strings.Contains(string(raw), `"AWB1"`) {
				t.Errorf("body %s", raw)
			}
			_, _ = io.WriteString(w, `{"AWB1":{"tracking_data":{"shipment_status":7,"etd":"2026-12-05 18:00:00",
				"shipment_track_activities":[{"date":"2026-12-04 11:37:00","activity":"Delivered","location":"MADANPALLI, Madanapalli, ANDHRA PRADESH","sr-status":"7"}]}}}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()
	c := NewClient("api@example.invalid", "secret")
	c.Base = srv.URL
	for i := 0; i < 2; i++ {
		got, err := c.Track(context.Background(), []string{"AWB1"})
		if err != nil || len(got) != 1 || StepOf(got[0].Status) != StepDelivered || len(got[0].Scans) != 1 {
			t.Fatalf("track %d: %+v %v", i, got, err)
		}
	}
	if logins.Load() != 2 {
		t.Errorf("signs in once, then again after a refused token: %d logins", logins.Load())
	}
}

type fakeSecrets map[string]string

func (f fakeSecrets) Get(_ context.Context, name string) (string, error) { return f[name], nil }

// The webhook address takes scans only with the token saved in Mission Control; without one saved, nobody's.
func TestWebhookToken(t *testing.T) {
	s := &Service{Secrets: fakeSecrets{secretWebhook: "right-token"}}
	ctx := context.Background()
	if !s.WebhookTokenOK(ctx, "right-token") || s.WebhookTokenOK(ctx, "wrong") || s.WebhookTokenOK(ctx, "") {
		t.Error("only the saved token passes")
	}
	if (&Service{Secrets: fakeSecrets{}}).WebhookTokenOK(ctx, "") || (&Service{}).WebhookTokenOK(ctx, "x") {
		t.Error("no saved token refuses every call")
	}
}
