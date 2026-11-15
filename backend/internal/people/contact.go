// Package people records who joined a Notify me list (S7e): a person is a commerce.customers row found by mobile
// number or email, the list they joined is a list_joins row, and a one tap token lets the same browser join the
// next list without typing again. Nothing here logs a number, an email or a token.
package people

import (
	"strings"
)

// Kind says what a contact is.
type Kind int

// The two kinds of contact.
const (
	Phone Kind = iota
	Email
)

// Contact is a mobile number or an email in the one form it is stored.
type Contact struct {
	Kind  Kind
	Value string // "+91XXXXXXXXXX" or a lower case email
}

// ContactMessage is what the shopper reads when the details do not fit.
const ContactMessage = "Enter a 10 digit mobile number, or an email."

const maxEmail = 254

// ParseContact reads what a shopper typed in the one field. Anything with an @ is an email, anything else a
// mobile number. ok is false when it is neither.
func ParseContact(raw string) (Contact, bool) {
	raw = strings.TrimSpace(raw)
	if strings.Contains(raw, "@") {
		return parseEmail(raw)
	}
	return parsePhone(raw)
}

func parseEmail(raw string) (Contact, bool) {
	e := strings.ToLower(raw)
	if len(e) > maxEmail || strings.Count(e, "@") != 1 {
		return Contact{}, false
	}
	local, domain, _ := strings.Cut(e, "@")
	dot := strings.LastIndexByte(domain, '.')
	if local == "" || dot < 1 || dot == len(domain)-1 {
		return Contact{}, false
	}
	for _, r := range e {
		if r <= ' ' || r == 0x7f || r == ',' || r == ';' || r == '<' || r == '>' || r == '"' || r == '(' || r == ')' {
			return Contact{}, false
		}
	}
	return Contact{Kind: Email, Value: e}, true
}

func parsePhone(raw string) (Contact, bool) {
	var b strings.Builder
	for i, r := range raw {
		switch {
		case r >= '0' && r <= '9':
			b.WriteRune(r)
		case r == '+' && i == 0, r == ' ', r == '-', r == '(', r == ')', r == '.':
		default:
			return Contact{}, false
		}
	}
	d := b.String()
	hasPlus := strings.HasPrefix(strings.TrimSpace(raw), "+")
	switch {
	case hasPlus && strings.HasPrefix(d, "91") && len(d) == 12:
		d = d[2:]
	case !hasPlus && strings.HasPrefix(d, "91") && len(d) == 12:
		d = d[2:]
	case strings.HasPrefix(d, "0") && len(d) == 11:
		d = d[1:]
	}
	if len(d) != 10 || d[0] < '6' || d[0] > '9' {
		return Contact{}, false
	}
	return Contact{Kind: Phone, Value: "+91" + d}, true
}

// Masked shows a contact with its middle hidden, for the thank you line: "+91 98••• ••210" or "a•••@gmail.com".
func (c Contact) Masked() string {
	if c.Kind == Email {
		local, domain, _ := strings.Cut(c.Value, "@")
		return string([]rune(local)[:1]) + "•••@" + domain
	}
	d := strings.TrimPrefix(c.Value, "+91")
	if len(d) != 10 {
		return ""
	}
	return "+91 " + d[:2] + "••• ••" + d[7:]
}
