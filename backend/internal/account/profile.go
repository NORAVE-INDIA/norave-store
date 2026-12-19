package account

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image/jpeg"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Onboarding (O1 to O3, plan ONBOARDING-PLAN.md): the name every account must have before its own features work, and
// the profile a shopper may add, every part optional: the birthday as day and month only, an age range from 18 up, a
// gender and a picture. No full date of birth is kept.

var (
	// ErrNameNeeded means the account has no name yet, so its own features wait for the welcome.
	ErrNameNeeded = errors.New("the account needs a name first")
	// ErrBadPhoto is a photo the store cannot keep (not a square picture, or too large).
	ErrBadPhoto = errors.New("photo cannot be kept")
	// ErrNoPhoto means the shopper has not chosen a photo of their own.
	ErrNoPhoto = errors.New("no photo of their own")
)

// The choices the profile takes, the same lists as the database checks.
var (
	AgeRanges = []string{"18-24", "25-34", "35-44", "45-54", "55+"}
	Genders   = []string{"woman", "man", "another", "rather_not_say"}
	// PictureSet names the NORAVÉ pictures, each served by the website at /avatars/<name>.webp.
	PictureSet = []string{"hat", "buckle", "spur", "saddle", "horizon", "lasso", "boot", "leather", "feather", "concho", "cactus", "diamond"}
)

// Picture choices beside the NORAVÉ set: their own photo, or the first letter of their name. None chosen ("") means
// Google's photo when there is one, else the initial.
const (
	PictureUpload  = "upload"
	PictureInitial = "initial"
	pictureSetMark = "set:"
)

// Photo limits: the page sends a square JPEG it made small; the store keeps it saved again from its pixels.
const (
	MaxPhotoBytes = 180 << 10
	minPhotoSide  = 128
	maxPhotoSide  = 1024
	// MaxPhotoBody bounds the photo request: the base64 of MaxPhotoBytes and the JSON around it.
	MaxPhotoBody = 256 << 10
)

// Profile is what the shopper told us beyond the name. Zero values mean not given.
type Profile struct {
	BirthDay   int    `json:"birth_day"`
	BirthMonth int    `json:"birth_month"`
	AgeRange   string `json:"age_range"`
	Gender     string `json:"gender"`
	Picture    string `json:"picture"`
}

// About is the About you step: the birthday, age range and gender, each empty when not given.
type About struct {
	BirthDay   int
	BirthMonth int
	AgeRange   string
	Gender     string
}

// check says the answers are ones the store keeps: a real day of that month (29 February allowed) or no birthday at
// all, and a range and gender from the lists.
func (a About) check() bool {
	if (a.BirthDay == 0) != (a.BirthMonth == 0) {
		return false
	}
	if a.BirthMonth != 0 && (a.BirthMonth < 1 || a.BirthMonth > 12 || a.BirthDay < 1 || a.BirthDay > daysIn(a.BirthMonth)) {
		return false
	}
	return (a.AgeRange == "" || slices.Contains(AgeRanges, a.AgeRange)) && (a.Gender == "" || slices.Contains(Genders, a.Gender))
}

func daysIn(month int) int {
	switch month {
	case 2:
		return 29
	case 4, 6, 9, 11:
		return 30
	}
	return 31
}

// pictureOK says the picture is one the shopper may choose by name: none (Google's photo or the initial), the
// initial, or a NORAVÉ picture. Their own photo is chosen by sending it.
func pictureOK(p string) bool {
	if p == "" || p == PictureInitial {
		return true
	}
	name, ok := strings.CutPrefix(p, pictureSetMark)
	return ok && slices.Contains(PictureSet, name)
}

// profilePhoto is the photo as kept: base64 of a square JPEG between 128 and 1024 wide that really decodes, saved
// again from its pixels so nothing hidden in the file (where it was taken, the phone) is kept.
func profilePhoto(s string) ([]byte, bool) {
	b, err := base64.StdEncoding.DecodeString(s)
	if err != nil || len(b) < 100 || len(b) > MaxPhotoBytes {
		return nil, false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width != cfg.Height || cfg.Width < minPhotoSide || cfg.Width > maxPhotoSide {
		return nil, false
	}
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, false
	}
	// Down to 40, so a busy photo the page squeezed to fit still fits after it is saved again here.
	for _, quality := range []int{85, 72, 60, 50, 40} {
		var out bytes.Buffer
		if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: quality}); err != nil {
			return nil, false
		}
		if out.Len() <= MaxPhotoBytes {
			return out.Bytes(), out.Len() >= 100
		}
	}
	return nil, false
}

// named is session for the account's own features: ErrNameNeeded until the account has a name, so a page left open
// from before, another tab or a direct call cannot use them before the welcome is done.
func (s *Service) named(ctx context.Context, token string) (Session, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return Session{}, err
	}
	ok, err := s.Store.HasName(ctx, ses.CustomerID)
	if errors.Is(err, errNoSuchPerson) {
		return Session{}, ErrSignedOut
	}
	if err != nil {
		return Session{}, fmt.Errorf("read the name: %w", err)
	}
	if !ok {
		return Session{}, ErrNameNeeded
	}
	return ses, nil
}

// SaveAbout keeps the About you answers (empty ones are forgotten) and answers the account as it is now.
func (s *Service) SaveAbout(ctx context.Context, token string, a About) (Shopper, error) {
	if !a.check() {
		return Shopper{}, ErrBadRequest
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return Shopper{}, err
	}
	if err := s.Store.SaveAbout(ctx, ses.CustomerID, a); err != nil {
		return Shopper{}, fmt.Errorf("save about you: %w", err)
	}
	return s.Me(ctx, token)
}

// SavePicture keeps a picture chosen by name (a NORAVÉ picture, the initial, or none for Google's photo) and forgets
// their own photo. Answers the account as it is now.
func (s *Service) SavePicture(ctx context.Context, token, picture string) (Shopper, error) {
	if !pictureOK(picture) {
		return Shopper{}, ErrBadRequest
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return Shopper{}, err
	}
	if err := s.Store.SavePicture(ctx, ses.CustomerID, picture); err != nil {
		return Shopper{}, fmt.Errorf("save the picture: %w", err)
	}
	return s.Me(ctx, token)
}

// SavePhoto keeps their own photo (base64 of a square JPEG) and chooses it. Answers the account as it is now.
func (s *Service) SavePhoto(ctx context.Context, token, data string) (Shopper, error) {
	photo, ok := profilePhoto(data)
	if !ok {
		return Shopper{}, ErrBadPhoto
	}
	ses, err := s.session(ctx, token)
	if err != nil {
		return Shopper{}, err
	}
	if err := s.Store.SavePhoto(ctx, ses.CustomerID, photo); err != nil {
		return Shopper{}, fmt.Errorf("save the photo: %w", err)
	}
	return s.Me(ctx, token)
}

// Photo is the shopper's own photo, ErrNoPhoto when they have not chosen one.
func (s *Service) Photo(ctx context.Context, token string) ([]byte, error) {
	ses, err := s.session(ctx, token)
	if err != nil {
		return nil, err
	}
	b, err := s.Store.Photo(ctx, ses.CustomerID)
	if err != nil && !errors.Is(err, ErrNoPhoto) {
		return nil, fmt.Errorf("read the photo: %w", err)
	}
	return b, err
}

// HasName says whether the person has a real name (NameOK); errNoSuchPerson when they are gone.
func (s PGStore) HasName(ctx context.Context, customerID string) (bool, error) {
	name, err := s.q().ShopperName(ctx, uid(customerID))
	if errors.Is(err, pgx.ErrNoRows) {
		return false, errNoSuchPerson
	}
	return NameOK(name), err
}

// Profile reads what the shopper told us; nothing told is the zero Profile.
func (s PGStore) Profile(ctx context.Context, customerID string) (Profile, error) {
	r, err := s.q().ShopperProfile(ctx, uid(customerID))
	if errors.Is(err, pgx.ErrNoRows) {
		return Profile{}, nil
	}
	if err != nil {
		return Profile{}, err
	}
	p := Profile{AgeRange: deref(r.AgeRange), Gender: deref(r.Gender), Picture: deref(r.Picture)}
	if r.BirthDay != nil && r.BirthMonth != nil {
		p.BirthDay, p.BirthMonth = int(*r.BirthDay), int(*r.BirthMonth)
	}
	return p, nil
}

// SaveAbout keeps the About you answers; empty ones are kept as not given.
func (s PGStore) SaveAbout(ctx context.Context, customerID string, a About) error {
	p := dbq.SaveShopperAboutParams{CustomerID: uid(customerID), AgeRange: orNil(a.AgeRange), Gender: orNil(a.Gender)}
	if a.BirthDay != 0 {
		d, m := int16(a.BirthDay), int16(a.BirthMonth) //nolint:gosec // checked 1 to 31 and 1 to 12 by About.check
		p.BirthDay, p.BirthMonth = &d, &m
	}
	return s.q().SaveShopperAbout(ctx, p)
}

// SavePicture keeps a picture chosen by name, "" for none, and forgets their own photo.
func (s PGStore) SavePicture(ctx context.Context, customerID, picture string) error {
	return s.q().SaveShopperPicture(ctx, dbq.SaveShopperPictureParams{CustomerID: uid(customerID), Picture: orNil(picture)})
}

// SavePhoto keeps their own photo and chooses it.
func (s PGStore) SavePhoto(ctx context.Context, customerID string, photo []byte) error {
	return s.q().SaveShopperPhoto(ctx, dbq.SaveShopperPhotoParams{CustomerID: uid(customerID), Photo: photo})
}

// Photo reads their own photo, ErrNoPhoto when they have not chosen one.
func (s PGStore) Photo(ctx context.Context, customerID string) ([]byte, error) {
	b, err := s.q().ShopperPhoto(ctx, uid(customerID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNoPhoto
	}
	return b, err
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func orNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
