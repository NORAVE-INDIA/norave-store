package checkout

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/NORAVE-INDIA/norave-store/backend/internal/catalog"
	"github.com/NORAVE-INDIA/norave-store/backend/internal/platform/dbq"
)

// Saved addresses, Your orders, the order page and Track your order (S9a-2).

// Records is what the address book and the order pages need from the database.
type Records interface {
	SaveAddress(ctx context.Context, tokenHash []byte, a Address, makeDefault bool) (string, error)
	DeleteAddress(ctx context.Context, tokenHash []byte, id string) (bool, error)
	Orders(ctx context.Context, customerID string) ([]OrderLine, error)
	// OpenTicket, ShopperMessage and TeamTicket are Help with this order (tickets.go).
	OpenTicket(ctx context.Context, customerID, orderID, topic, body string, since time.Time) (string, error)
	ShopperMessage(ctx context.Context, orderID, number, body string) error
	// TeamTicket answers no order for a question (questions.go).
	TeamTicket(ctx context.Context, ticketID, action, actor, text string) (orderID, number string, err error)
	// OpenQuestion is Ask us a question on the contact page.
	OpenQuestion(ctx context.Context, name, email, body string, since time.Time) (id, number string, err error)
	// OrderState finds one of the customer's own paid orders by number: its id and status. ErrNotFound otherwise.
	OrderState(ctx context.Context, number, customerID string) (id, status string, err error)
	// Order finds one order by number for its owner, or by the email it was placed with. ErrNotFound otherwise.
	Order(ctx context.Context, number, customerID, email string) (OrderPage, error)
	// OrderByLink finds one order by number and the key of its emailed tracking link. ErrNotFound otherwise.
	OrderByLink(ctx context.Context, number, key string) (OrderPage, error)
	// OrderIDByLink is the id of the order a tracking link opens, for its live room. ErrNotFound otherwise.
	OrderIDByLink(ctx context.Context, number, key string) (string, error)
	// Invoice is the tax invoice of one of the customer's own orders. ErrNoInvoice when there is none to give.
	Invoice(ctx context.Context, number, customerID string) (InvoiceFile, error)
	// AskReturn and CallOffReturn are Return or exchange (returns.go).
	AskReturn(ctx context.Context, orderID string, lines []returnLine, photos [][]byte) (number string, err error)
	CallOffReturn(ctx context.Context, orderID, number string) error
	// TeamReturn is Mission Control's approve or refuse (5b2).
	TeamReturn(ctx context.Context, orderID, number, action, actor, reason string) error
	// TeamReturnPickup is Mission Control's booked return pickup (5b3); true the first time.
	TeamReturnPickup(ctx context.Context, orderID, number string, p ReturnPickup) (bool, error)
	// SettleReturn settles a request that is back and checked (5b5), or answers what was settled before.
	SettleReturn(ctx context.Context, orderID, number, actor string, lines []SettleLine, reason string) (settleRecord, error)
	// WriteReview and RemoveReview are the buyer's review of a piece they kept (reviews.go, Phase 8).
	WriteReview(ctx context.Context, orderID, customerID, variant string, stars int16, body, fit string, photos [][]byte, keepPhotos bool) error
	RemoveReview(ctx context.Context, orderID, customerID, variant string) error
	// OpenReview, WriteOpenReview and RemoveOpenReview are a review of a piece from its page, without an order
	// (reviews_open.go, 00053).
	OpenReview(ctx context.Context, customerID, slug string) (OpenReviewPage, error)
	WriteOpenReview(ctx context.Context, customerID, slug string, stars int16, body string, photos [][]byte, keepPhotos bool) error
	RemoveOpenReview(ctx context.Context, customerID, slug string) error
	// TeamReview writes Mission Control's decision or reply on a review (8b) and answers the review's order.
	TeamReview(ctx context.Context, reviewID string, t teamReview, actor string, seen time.Time) (string, error)
}

// ErrNoInvoice means the order has no tax invoice to give yet: it is made when the order is packed, a test order
// never has one, and a cancelled one is no longer given.
var ErrNoInvoice = errors.New("checkout: no invoice")

// InvoiceFile is an order's tax invoice as Mission Control printed it (13c-3).
type InvoiceFile struct {
	Number string
	PDF    []byte
}

// FileName is the name the shopper's copy is saved under: the invoice number, with its slashes made dashes.
func (f InvoiceFile) FileName() string {
	return "Invoice-" + strings.ReplaceAll(f.Number, "/", "-") + ".pdf"
}

// FieldsError is an address that cannot be saved, with what to fix per field.
type FieldsError struct{ Fields map[string]string }

func (e FieldsError) Error() string { return "checkout: the address has mistakes" }

// errAddressLimit is the 21st address.
var errAddressLimit = errors.New("checkout: at most 20 addresses")

// states are the GST state and union territory codes a delivery address may name.
var states = map[string]string{
	"01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
	"06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
	"12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
	"18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
	"24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka",
	"30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
	"35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
}

// StateCodeOf is the GST state code of a state's name ("Andaman & Nicobar Islands" gives "35"), or "" when unknown.
func StateCodeOf(name string) string {
	n := strings.ToLower(strings.Join(strings.Fields(strings.ReplaceAll(name, "&", "and")), " "))
	// Old names the backup service still returns, for territories merged in 2020.
	if n == "dadra and nagar haveli" || n == "daman and diu" {
		return "26"
	}
	for code, s := range states {
		if strings.ToLower(s) == n {
			return code
		}
	}
	return ""
}

// State is one choice in the address form's state list.
type State struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

// States lists the states in name order.
func States() []State {
	out := make([]State, 0, len(states))
	for c, n := range states {
		out = append(out, State{Code: c, Name: n})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

var (
	printableRe = regexp.MustCompile(`^[ -~]+$`)
	pincodeRe   = regexp.MustCompile(`^[1-9][0-9]{5}$`)
	mobileRe    = regexp.MustCompile(`^[6-9][0-9]{9}$`)
	gstinRe     = regexp.MustCompile(`^[0-9]{2}[A-Z0-9]{13}$`)
	numberRe    = regexp.MustCompile(`^NRV-[0-9]{1,9}$`)
)

// AddressInput is the address form as typed.
type AddressInput struct {
	ID          string `json:"id" validate:"max=36"`
	FullName    string `json:"full_name" validate:"max=200"`
	Phone       string `json:"phone" validate:"max=30"`
	Line1       string `json:"line1" validate:"max=300"`
	Line2       string `json:"line2" validate:"max=300"`
	Landmark    string `json:"landmark" validate:"max=200"`
	City        string `json:"city" validate:"max=200"`
	StateCode   string `json:"state_code" validate:"max=2"`
	Pincode     string `json:"pincode" validate:"max=10"`
	Note        string `json:"note" validate:"max=400"`
	GSTIN       string `json:"gstin" validate:"max=20"`
	MakeDefault bool   `json:"make_default"`
}

// phoneOf turns a 10 digit mobile number as typed (spaces, dashes, +91 or a leading 0 allowed) into the +91 form kept.
func phoneOf(s string) (string, bool) {
	d := strings.Map(func(r rune) rune {
		switch {
		case r >= '0' && r <= '9':
			return r
		case r == ' ' || r == '-' || r == '+':
			return -1
		}
		return 'x'
	}, s)
	switch {
	case len(d) == 12 && strings.HasPrefix(d, "91"):
		d = d[2:]
	case len(d) == 11 && strings.HasPrefix(d, "0"):
		d = d[1:]
	}
	if !mobileRe.MatchString(d) {
		return "", false
	}
	return "+91" + d, true
}

// clean checks the form the way the database will, and says what to fix in plain words.
func (in AddressInput) clean() (Address, error) {
	t := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	a := Address{ID: strings.TrimSpace(in.ID), FullName: t(in.FullName), Line1: t(in.Line1), Line2: t(in.Line2),
		Landmark: t(in.Landmark), City: t(in.City), StateCode: strings.TrimSpace(in.StateCode),
		Pincode: strings.TrimSpace(in.Pincode), Note: t(in.Note), GSTIN: strings.ToUpper(strings.TrimSpace(in.GSTIN))}
	if a.ID != "" && !uuidRe.MatchString(a.ID) {
		return Address{}, ErrBadRequest
	}
	bad := map[string]string{}
	text := func(field, v string, max int, missing string) {
		switch {
		case v == "" && missing != "":
			bad[field] = missing
		case len(v) > max:
			bad[field] = fmt.Sprintf("Please keep this under %d letters.", max)
		case v != "" && !printableRe.MatchString(v):
			bad[field] = "Please write this in English letters."
		}
	}
	text("full_name", a.FullName, 80, "Please add the name for delivery.")
	text("line1", a.Line1, 120, "Please add the house and street.")
	text("line2", a.Line2, 120, "")
	text("landmark", a.Landmark, 80, "")
	text("city", a.City, 60, "Please add the city.")
	text("note", a.Note, 200, "")
	if p, ok := phoneOf(in.Phone); ok {
		a.Phone = p
	} else {
		bad["phone"] = "Please add a 10 digit mobile number."
	}
	if !pincodeRe.MatchString(a.Pincode) {
		bad["pincode"] = "Please add the 6 digit pin code."
	}
	// A pin code India Post lists in another state is only warned about on the form, never refused here: the list
	// is from 2019 and has known slips (Karaikal under Tamil Nadu), and a real address must always be able to pay.
	if _, ok := states[a.StateCode]; !ok {
		bad["state_code"] = "Please choose the state."
	}
	if a.GSTIN != "" {
		switch {
		case !gstinRe.MatchString(a.GSTIN):
			bad["gstin"] = "A GSTIN is 15 letters and numbers. Leave it empty if you do not have one."
		case a.GSTIN[:2] != a.StateCode:
			bad["gstin"] = "This GSTIN is for another state than the address."
		}
	}
	if len(bad) > 0 {
		return Address{}, FieldsError{Fields: bad}
	}
	return a, nil
}

// Book is the address book and the order pages, on top of checkout's Service.
type Book struct {
	*Service
	Records Records
}

// AddressList is the address book with the state list for its form.
type AddressList struct {
	Addresses []Address `json:"addresses"`
	States    []State   `json:"states"`
	// Saved names the address just saved.
	Saved string `json:"saved,omitempty"`
}

// Addresses lists the shopper's saved addresses.
func (b *Book) Addresses(ctx context.Context, token string) (AddressList, error) {
	_, hash, err := b.shopper(ctx, token)
	if err != nil {
		return AddressList{}, err
	}
	addrs, err := b.Store.Addresses(ctx, hash)
	if err != nil {
		return AddressList{}, err
	}
	return AddressList{Addresses: addrs, States: States()}, nil
}

// SaveAddress adds an address, or changes the one the input names, and answers the book.
func (b *Book) SaveAddress(ctx context.Context, token string, in AddressInput) (AddressList, error) {
	a, err := in.clean()
	if err != nil {
		return AddressList{}, err
	}
	_, hash, err := b.shopper(ctx, token)
	if err != nil {
		return AddressList{}, err
	}
	id, err := b.Records.SaveAddress(ctx, hash, a, in.MakeDefault)
	if err != nil {
		return AddressList{}, err
	}
	list, err := b.Addresses(ctx, token)
	list.Saved = id
	return list, err
}

// DeleteAddress removes one of the shopper's addresses. Orders keep their own copy.
func (b *Book) DeleteAddress(ctx context.Context, token, id string) (AddressList, error) {
	if !uuidRe.MatchString(id) {
		return AddressList{}, ErrNotFound
	}
	_, hash, err := b.shopper(ctx, token)
	if err != nil {
		return AddressList{}, err
	}
	ok, err := b.Records.DeleteAddress(ctx, hash, id)
	if err != nil {
		return AddressList{}, err
	}
	if !ok {
		return AddressList{}, ErrNotFound
	}
	return b.Addresses(ctx, token)
}

// OrderLine is one order in Your orders.
type OrderLine struct {
	Number   string    `json:"number"`
	Status   string    `json:"status"`
	Total    int64     `json:"total_paise"`
	Test     bool      `json:"test"`
	PlacedAt time.Time `json:"placed_at"`
	Pieces   int       `json:"pieces"`
	// Refund is "", pending, processed or failed.
	Refund      string     `json:"refund"`
	Tracking    string     `json:"tracking_number"`
	ShippedAt   *time.Time `json:"shipped_at"`
	DeliveredAt *time.Time `json:"delivered_at"`
	CancelledAt *time.Time `json:"cancelled_at"`
	// ExpectedBy is the day the courier expects to deliver, once it has said so.
	ExpectedBy *time.Time `json:"expected_by"`
	// Invoice is the tax invoice's number once the order is packed (13c-3); only its owner is told.
	Invoice string `json:"invoice_number,omitempty"`
	// CanCancel is true while the owner may ask to cancel: paid or packed (not yet left us), nothing refunded, nothing asked yet.
	CanCancel bool `json:"can_cancel"`
	// CancelRequestedAt is when the owner asked to cancel, while the request is open (S10a1-2).
	CancelRequestedAt *time.Time `json:"cancel_requested_at"`
	// Items are the order's pieces with their photos, on Your orders only.
	Items []ListPiece `json:"items,omitempty"`
	// Code and Discount are the redeem code the order was paid with and its saving (Phase 7), so the order page's lines
	// add up and Your account can list the codes the shopper used (7e3).
	Code     string `json:"code,omitempty"`
	Discount int64  `json:"discount_paise"`
	// ExchangeOf is the first order's number when this is an exchange order (5b5): nothing was paid for it, and it
	// can be neither cancelled nor returned here.
	ExchangeOf string `json:"exchange_of,omitempty"`
}

// ListPiece is one piece of an order on Your orders, with the piece's main photo today.
type ListPiece struct {
	Name     string         `json:"name"`
	Size     string         `json:"size"`
	Colour   string         `json:"colour"`
	Quantity int            `json:"quantity"`
	Image    *catalog.Image `json:"image,omitempty"`
}

// OrderPiece is one line of an order as the shopper sees it.
type OrderPiece struct {
	Name     string `json:"name"`
	Size     string `json:"size"`
	Colour   string `json:"colour"`
	Quantity int    `json:"quantity"`
	Price    int64  `json:"price_paise"`
	Total    int64  `json:"total_paise"`
	// Discount is what a redeem code took off this line in all (Phase 7); the line cost Total less it.
	Discount int64 `json:"discount_paise"`
	Preorder bool  `json:"preorder"`
	BatchNo  int   `json:"batch_number,omitempty"`
	Pieces   []int `json:"piece_numbers"`
	// Promise is when the line leaves us, as promised when it was bought.
	Promise string `json:"promise"`
	// VariantID, Slug and Buyable serve Buy again: the piece to add, its page, and whether the bag can take it now.
	VariantID string         `json:"variant_id"`
	Slug      string         `json:"slug"`
	Buyable   bool           `json:"buyable"`
	Image     *catalog.Image `json:"image,omitempty"`
	// InReturn says the piece is in a return or exchange already; Sizes are the sizes it can change to (5b1),
	// both only while the owner may still ask.
	InReturn bool         `json:"in_return"`
	Sizes    []SizeChoice `json:"sizes,omitempty"`
	// CanReview says the piece was kept (delivered, never went back), so its owner may write or change a review
	// (Phase 8); Review is the one written.
	CanReview bool        `json:"can_review"`
	Review    *LineReview `json:"review,omitempty"`
}

// OrderPage is one order in full. The address is only filled for its owner, never for Track your order.
type OrderPage struct {
	OrderLine
	Subtotal int64        `json:"subtotal_paise"`
	Delivery int64        `json:"delivery_paise"`
	Lines    []OrderPiece `json:"lines"`
	Address  *ShipTo      `json:"address,omitempty"`
	// PayMethod is how the order was paid as the payment engine names it (upi, card, netbanking, wallet, emi,
	// paylater, test); only its owner is told.
	PayMethod string `json:"payment_method,omitempty"`
	// Receipt and RefundVoucher are the GST vouchers for the money paid and paid back (13c-4), for the emails only.
	Receipt       *Voucher `json:"-"`
	RefundVoucher *Voucher `json:"-"`
	// Parcel is where the parcel is once Shiprocket has scanned it (tracking step T3), in NORAVÉ's own steps.
	Parcel *Parcel `json:"parcel,omitempty"`
	// TrackKey opens the parcel's progress from the emails without signing in; for the emails only.
	TrackKey string `json:"-"`
	// Tickets are Help with this order (S10a1-3), only for its owner, never on Track your order.
	Tickets []Ticket `json:"tickets"`
	// TicketMail is the ticket a ticket email is about; for the emails only.
	TicketMail *ticketMail `json:"-"`
	// Returns are Return or exchange (5b1), only for its owner: the requests, whether one can be made now and until when.
	Returns     []ReturnRequest `json:"returns"`
	CanReturn   bool            `json:"can_return"`
	ReturnUntil *time.Time      `json:"return_until,omitempty"`
	// ReturnsClosed says the 7 days after delivery are over.
	ReturnsClosed bool `json:"returns_closed"`
	// ReturnNumber is the request a return email is about; for the emails only.
	ReturnNumber string `json:"-"`
	// Gift is a gift order (U7): Track your order then shows no prices, so its link can be passed on. GiftNote is the
	// card's note, only for its owner.
	Gift     bool   `json:"gift"`
	GiftNote string `json:"gift_note,omitempty"`
}

// Parcel is a parcel's progress as a shopper sees it: our step, the day the courier expects to deliver, and each
// step with its town and time, the newest first. Never the courier's name, its words or a hub.
type Parcel struct {
	Step       string        `json:"step"`
	ExpectedBy *time.Time    `json:"expected_by"`
	Events     []ParcelEvent `json:"events"`
}

// ParcelEvent is one step of the parcel on its way.
type ParcelEvent struct {
	ID   int64     `json:"id"`
	At   time.Time `json:"at"`
	Step string    `json:"step"`
	City string    `json:"city"`
}

// Voucher is a receipt or refund voucher: its number, the day it was made and the amount.
type Voucher struct {
	Number string
	On     time.Time
	Amount int64
}

// ShipTo is the address copy kept on the order.
type ShipTo struct {
	Name     string `json:"name"`
	Line1    string `json:"line1"`
	Line2    string `json:"line2"`
	Landmark string `json:"landmark"`
	City     string `json:"city"`
	State    string `json:"state"`
	Pincode  string `json:"pincode"`
	// StateCode is the GST state code, the place of supply on a receipt voucher.
	StateCode string `json:"-"`
}

// Orders lists the shopper's orders, newest first.
func (b *Book) Orders(ctx context.Context, token string) ([]OrderLine, error) {
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return nil, err
	}
	return b.Records.Orders(ctx, sh.CustomerID)
}

// Order is one of the shopper's own orders.
func (b *Book) Order(ctx context.Context, token, number string) (OrderPage, error) {
	number = strings.ToUpper(strings.TrimSpace(number))
	if !numberRe.MatchString(number) {
		return OrderPage{}, ErrNotFound
	}
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return OrderPage{}, err
	}
	return b.Records.Order(ctx, number, sh.CustomerID, "")
}

// Invoice is the tax invoice of one of the shopper's own orders, for Download invoice.
func (b *Book) Invoice(ctx context.Context, token, number string) (InvoiceFile, error) {
	number = strings.ToUpper(strings.TrimSpace(number))
	if !numberRe.MatchString(number) {
		return InvoiceFile{}, ErrNotFound
	}
	sh, _, err := b.shopper(ctx, token)
	if err != nil {
		return InvoiceFile{}, err
	}
	return b.Records.Invoice(ctx, number, sh.CustomerID)
}

// TrackRequest is Track your order: the order number and the email it was placed with.
type TrackRequest struct {
	Number string `json:"number" validate:"required,max=20"`
	Email  string `json:"email" validate:"required,max=320"`
}

// Track finds an order by number and email, without its address: anyone who knows both may see where it is, so
// nothing private is shown.
func (b *Book) Track(ctx context.Context, req TrackRequest) (OrderPage, error) {
	number := strings.ToUpper(strings.TrimSpace(req.Number))
	email := strings.TrimSpace(req.Email)
	if !numberRe.MatchString(number) || !strings.Contains(email, "@") {
		return OrderPage{}, ErrNotFound
	}
	o, err := b.Records.Order(ctx, number, "", email)
	if err != nil {
		return OrderPage{}, err
	}
	o.hidePrivate()
	return o, nil
}

// TrackByLink opens an order from the link in its On its way email: the number and the order's own random key.
// It shows the same as Track your order, never the address.
func (b *Book) TrackByLink(ctx context.Context, number, key string) (OrderPage, error) {
	number = strings.ToUpper(strings.TrimSpace(number))
	if !numberRe.MatchString(number) || !trackKeyRe.MatchString(key) {
		return OrderPage{}, ErrNotFound
	}
	o, err := b.Records.OrderByLink(ctx, number, key)
	if err != nil {
		return OrderPage{}, err
	}
	o.hidePrivate()
	return o, nil
}

var trackKeyRe = regexp.MustCompile(`^[A-Za-z0-9_-]{32,64}$`)

// OrderByLink implements Records.
func (s PGStore) OrderByLink(ctx context.Context, number, key string) (OrderPage, error) {
	email, err := s.q().OrderEmailByTrackLink(ctx, dbq.OrderEmailByTrackLinkParams{Number: number, Token: key})
	if errors.Is(err, pgx.ErrNoRows) {
		return OrderPage{}, ErrNotFound
	}
	if err != nil {
		return OrderPage{}, fmt.Errorf("read tracking link: %w", err)
	}
	return s.Order(ctx, number, "", email)
}

// OrderIDByLink implements Records.
func (s PGStore) OrderIDByLink(ctx context.Context, number, key string) (string, error) {
	id, err := s.q().OrderIDByTrackLink(ctx, dbq.OrderIDByTrackLinkParams{Number: number, Token: key})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("read tracking link: %w", err)
	}
	return id, nil
}

// TrackKey is the order's tracking link key, made the first time it is asked for.
func (s PGStore) TrackKey(ctx context.Context, orderID string) (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("random tracking key: %w", err)
	}
	if err := s.q().SaveTrackLink(ctx, dbq.SaveTrackLinkParams{OrderID: uid(orderID), Token: base64.RawURLEncoding.EncodeToString(b)}); err != nil {
		return "", fmt.Errorf("save tracking key: %w", err)
	}
	return s.q().TrackLinkOf(ctx, uid(orderID))
}

// parcel is where the order's parcel is, or nil before its first scan.
func (s PGStore) parcel(ctx context.Context, orderID pgtype.UUID) (*Parcel, error) {
	p, err := s.q().ShopperParcel(ctx, orderID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read parcel: %w", err)
	}
	rows, err := s.q().ShopperParcelEvents(ctx, orderID)
	if err != nil {
		return nil, fmt.Errorf("read parcel scans: %w", err)
	}
	out := &Parcel{Step: p.Step, ExpectedBy: timeOrNil(p.ExpectedBy), Events: make([]ParcelEvent, 0, len(rows))}
	for _, r := range rows {
		out.Events = append(out.Events, ParcelEvent{ID: r.ID, At: r.At.Time, Step: r.Step, City: r.City})
	}
	return out, nil
}

// SaveAddress implements Records.
func (s PGStore) SaveAddress(ctx context.Context, tokenHash []byte, a Address, makeDefault bool) (string, error) {
	id, err := s.q().AddressSave(ctx, dbq.AddressSaveParams{
		TokenHash: tokenHash, ID: nuid(a.ID), FullName: a.FullName, Phone: a.Phone, Line1: a.Line1,
		Line2: ptr(a.Line2), Landmark: ptr(a.Landmark), City: a.City, StateCode: a.StateCode, Pincode: a.Pincode,
		Note: ptr(a.Note), Gstin: ptr(a.GSTIN), MakeDefault: makeDefault,
	})
	switch dbCode(err) {
	case "ADDRESS_LIMIT":
		return "", errAddressLimit
	case "ADDRESS_NOT_FOUND":
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("save address: %w", err)
	}
	if !id.Valid {
		return "", ErrSignedOut
	}
	return idOf(id), nil
}

// DeleteAddress implements Records.
func (s PGStore) DeleteAddress(ctx context.Context, tokenHash []byte, id string) (bool, error) {
	ok, err := s.q().AddressDelete(ctx, dbq.AddressDeleteParams{TokenHash: tokenHash, ID: uid(id)})
	if err != nil {
		return false, fmt.Errorf("delete address: %w", err)
	}
	return ok, nil
}

// Orders implements Records.
func (s PGStore) Orders(ctx context.Context, customerID string) ([]OrderLine, error) {
	rows, err := s.q().ShopperOrders(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read orders: %w", err)
	}
	pieces, err := s.q().ShopperOrderPieces(ctx, uid(customerID))
	if err != nil {
		return nil, fmt.Errorf("read order pieces: %w", err)
	}
	items := map[string][]ListPiece{}
	for _, p := range pieces {
		items[p.Number] = append(items[p.Number], ListPiece{Name: p.ProductName, Size: p.Size, Colour: p.Colour,
			Quantity: int(p.Quantity), Image: s.cardImage(p.ImageAlt, p.ImageWidth, p.ImageHeight, p.ImageVariants)})
	}
	out := make([]OrderLine, 0, len(rows))
	for _, r := range rows {
		out = append(out, OrderLine{Number: r.Number, Status: r.Status, Total: r.TotalPaise, Test: r.IsTest,
			PlacedAt: r.PlacedAt.Time, Pieces: int(r.Pieces), Refund: r.Refund, Tracking: r.Awb,
			ShippedAt: timeOrNil(r.ShippedAt), DeliveredAt: timeOrNil(r.DeliveredAt), CancelledAt: timeOrNil(r.CancelledAt),
			ExpectedBy: timeOrNil(r.ExpectedBy), Invoice: r.InvoiceNumber,
			CanCancel:         canCancel(r.Status, r.Refund, r.CancelRequestedAt.Valid) && r.ExchangeOf == "",
			CancelRequestedAt: timeOrNil(r.CancelRequestedAt), Code: r.Code, Discount: r.DiscountPaise, ExchangeOf: r.ExchangeOf,
			Items: items[r.Number]})
	}
	return out, nil
}

// cardImage is a piece's main photo as the bag shows it, or nil when it has none.
func (s PGStore) cardImage(alt *string, width, height *int32, variants []byte) *catalog.Image {
	if variants == nil || width == nil || height == nil {
		return nil
	}
	a := ""
	if alt != nil {
		a = *alt
	}
	return catalog.CardImage(s.MediaBase, a, int(*width), int(*height), variants)
}

// canCancel says whether the owner may still ask to cancel: paid or packed, nothing refunded, nothing asked.
func canCancel(status, refund string, asked bool) bool {
	return (status == "paid" || status == "packed") && refund == "" && !asked
}

// OrderState implements Records.
func (s PGStore) OrderState(ctx context.Context, number, customerID string) (string, string, error) {
	r, err := s.q().ShopperOrderID(ctx, dbq.ShopperOrderIDParams{Number: number, CustomerID: uid(customerID)})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", ErrNotFound
	}
	if err != nil {
		return "", "", fmt.Errorf("read order state: %w", err)
	}
	return idOf(r.ID), r.Status, nil
}

// Invoice implements Records.
func (s PGStore) Invoice(ctx context.Context, number, customerID string) (InvoiceFile, error) {
	r, err := s.q().ShopperInvoice(ctx, dbq.ShopperInvoiceParams{Number: number, CustomerID: uid(customerID)})
	if errors.Is(err, pgx.ErrNoRows) {
		return InvoiceFile{}, ErrNoInvoice
	}
	if err != nil {
		return InvoiceFile{}, fmt.Errorf("read invoice: %w", err)
	}
	return InvoiceFile{Number: deref(r.Number), PDF: r.Pdf}, nil
}

// stillToLeave says whether an order's dispatch promise still holds: it has not left us and was not cancelled.
func stillToLeave(status string) bool {
	return status == "pending_payment" || status == "paid" || status == "packed"
}

// linePromise is a bought Pre-order line's promise; the batch may no longer be on the store, so its number is
// left out then.
func linePromise(batchNo int, by pgtype.Date) string {
	var day *time.Time
	if by.Valid {
		day = &by.Time
	}
	if batchNo > 0 {
		return promise(batchNo, day)
	}
	if day == nil {
		return "Leaves us once the batch is made"
	}
	return "Leaves us by " + day.Format("2 Jan 2006")
}

// timeOrNil is a database time as the page sends it: nil when not set.
func timeOrNil(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	v := t.Time.UTC()
	return &v
}
