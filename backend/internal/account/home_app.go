package account

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/httpapi"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// The store on a Home Screen (HS5, migration 00058, plan HOME-SCREEN-APP-PLAN.md): the kinds of device a signed in
// shopper opens the store on as an app, so the card that offers to add it stays away there.

// HomeSystems are the kinds of device kept, the same names as the website's lib/home-screen.ts.
var HomeSystems = []string{"iphone", "ipad", "android", "mac", "windows"}

type homeAppBody struct {
	System string `json:"system" validate:"required,max=20"`
}

type homeAppAnswer struct {
	Systems []string `json:"systems"`
}

// OpenedHomeApp keeps today as the last day the store was opened as an app on this kind of device.
func (s *Service) OpenedHomeApp(ctx context.Context, token, system string) error {
	if !slices.Contains(HomeSystems, system) {
		return ErrBadRequest
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return err
	}
	if err := s.Store.SaveHomeApp(ctx, ses.CustomerID, system); err != nil {
		return fmt.Errorf("save the home app: %w", err)
	}
	return nil
}

// HomeApp lists the kinds of device the store was opened on as an app in the last 90 days.
func (s *Service) HomeApp(ctx context.Context, token string) ([]string, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return nil, err
	}
	systems, err := s.Store.HomeAppSystems(ctx, ses.CustomerID)
	if err != nil {
		return nil, fmt.Errorf("read the home app: %w", err)
	}
	return systems, nil
}

func (h *Handler) homeApp(w http.ResponseWriter, r *http.Request) {
	systems, err := h.Service.HomeApp(r.Context(), r.Header.Get(SessionHeader))
	if err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	httpapi.JSON(w, http.StatusOK, homeAppAnswer{Systems: systems})
}

func (h *Handler) openedHomeApp(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	var in homeAppBody
	if !httpapi.Decode(w, r, &in) {
		return
	}
	if err := h.Service.OpenedHomeApp(r.Context(), r.Header.Get(SessionHeader), in.System); err != nil {
		fail(w, r, err)
		return
	}
	noStore(w)
	w.WriteHeader(http.StatusNoContent)
}

// SaveHomeApp keeps today for this kind of device.
func (s PGStore) SaveHomeApp(ctx context.Context, customerID, system string) error {
	return s.q().SaveHomeApp(ctx, dbq.SaveHomeAppParams{CustomerID: uid(customerID), System: system})
}

// HomeAppSystems lists the kinds of device kept in the last 90 days.
func (s PGStore) HomeAppSystems(ctx context.Context, customerID string) ([]string, error) {
	return s.q().HomeAppSystems(ctx, uid(customerID))
}
