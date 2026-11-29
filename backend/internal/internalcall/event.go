package internalcall

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"regexp"
)

// Event is the body of a change notice. The same names are used by the
// Mission Control outbox.
type Event struct {
	EventID       string   `json:"event_id"`
	Event         string   `json:"event"`
	Entity        string   `json:"entity"`
	EntityID      string   `json:"entity_id"`
	EntityVersion *int32   `json:"entity_version"`
	Tags          []string `json:"tags"`
}

const maxTags = 50

// EventStoreHourly is not a change: Mission Control's scheduled tick asks the store to run its hourly clean up.
const EventStoreHourly = "store.hourly"

// allowedEvents and allowedEntities are the allowlists. To accept a new kind
// of change, add it here and in the Mission Control outbox CHECK.
var allowedEvents = map[string]bool{
	"product.published": true, "product.unpublished": true, "product.archived": true,
	"product.changed": true, "product.deleted": true,
	"collection.published": true, "collection.unpublished": true, "collection.archived": true,
	"collection.changed": true, "price.changed": true, "site.published": true, "trending.changed": true,
	// Not a change: Mission Control's scheduled tick asks the store to run its hourly clean up (jobs.Hourly).
	EventStoreHourly: true,
	// An order moved in Mission Control (S10a1-1): the store sends the shopper's email for it.
	"order.shipped": true, "order.delivered": true, "order.tracking": true, "order.address": true, "order.new_date": true,
}

var allowedEntities = map[string]bool{"product": true, "collection": true, "site": true, "trending": true, "store": true, "order": true}

var (
	tagPattern      = regexp.MustCompile(`^[a-z_]+(:[a-z0-9-]{1,120})?$`)
	entityIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,120}$`)
)

var errBadEvent = errors.New("event body is not valid")

// ParseEvent decodes the raw body, refusing unknown fields and trailing data,
// then checks every value. Any problem is errBadEvent (the caller answers 400).
func ParseEvent(body []byte) (Event, error) {
	var ev Event
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&ev); err != nil {
		return Event{}, errBadEvent
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return Event{}, errBadEvent
	}
	switch {
	case !eventIDPattern.MatchString(ev.EventID),
		!allowedEvents[ev.Event],
		!allowedEntities[ev.Entity],
		!entityIDPattern.MatchString(ev.EntityID),
		ev.EntityVersion != nil && *ev.EntityVersion < 0,
		len(ev.Tags) < 1 || len(ev.Tags) > maxTags:
		return Event{}, errBadEvent
	}
	for _, t := range ev.Tags {
		if !tagPattern.MatchString(t) {
			return Event{}, errBadEvent
		}
	}
	return ev, nil
}
