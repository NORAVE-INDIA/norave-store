package checkout

import (
	"strings"
	"testing"
)

func TestTagLink(t *testing.T) {
	const store = "https://norave.in"
	cases := []struct{ raw, want string }{
		{"/products/hat", "https://norave.in/products/hat?utm_campaign=winter&utm_medium=email&utm_source=email"},
		{"https://norave.in/shop?size=8", "https://norave.in/shop?size=8&utm_campaign=winter&utm_medium=email&utm_source=email"},
		{"https://NORAVE.in/", "https://NORAVE.in/?utm_campaign=winter&utm_medium=email&utm_source=email"},
		// Other https sites and mail links stay as typed.
		{"https://instagram.com/norave.india", "https://instagram.com/norave.india"},
		{"mailto:norave.india@gmail.com", "mailto:norave.india@gmail.com"},
		// Anything that could lead somewhere unsafe goes to the store's home instead.
		{"//evil.example/x", "https://norave.in/?utm_campaign=winter&utm_medium=email&utm_source=email"},
		{"/\\evil.example/x", "https://norave.in/?utm_campaign=winter&utm_medium=email&utm_source=email"},
		{"http://evil.example/x", "https://norave.in/?utm_campaign=winter&utm_medium=email&utm_source=email"},
		{"javascript:alert(1)", "https://norave.in/?utm_campaign=winter&utm_medium=email&utm_source=email"},
	}
	for _, c := range cases {
		if got := tagLink(c.raw, store, "winter"); got != c.want {
			t.Errorf("tagLink(%q) = %q, want %q", c.raw, got, c.want)
		}
	}
	if got := tagLink("/x", "", "winter"); got != "/x" {
		t.Errorf("no store address: %q", got)
	}
}

func TestCampaignLetter(t *testing.T) {
	in := CampaignLetterIn{To: "asha@example.com", FullName: "Asha Kaur", Subject: "A new batch, {first_name}",
		Body:        "# The winter hat\n\nHello {first_name}. See [the hat](/products/hat) or [our page](https://instagram.com/norave.india).",
		ButtonLabel: "See the hat", ButtonURL: "/products/hat", Code: "winter", StoreURL: "https://norave.in",
		Brand: "NORAVÉ", Tagline: "Western couture", Unsubscribe: "https://norave.in/unsubscribe/tok",
		Why: "You are getting this because you asked NORAVÉ for news and offers."}
	l := CampaignLetter(in)
	if l.To != in.To || l.Subject != "A new batch, Asha" {
		t.Fatalf("to %q subject %q", l.To, l.Subject)
	}
	tagged := "https://norave.in/products/hat?utm_campaign=winter&amp;utm_medium=email&amp;utm_source=email"
	for _, want := range []string{"Hello Asha.", `href="` + tagged + `"`, `href="https://instagram.com/norave.india"`,
		"See the hat", `href="https://norave.in/unsubscribe/tok"`, "Unsubscribe", "NORAVÉ", "Western couture", "for news and offers"} {
		if !strings.Contains(l.HTML, want) {
			t.Errorf("HTML is missing %q", want)
		}
	}
	for _, want := range []string{"The winter hat", "Hello Asha.", "See the hat: https://norave.in/products/hat?utm_campaign=winter",
		"Unsubscribe: https://norave.in/unsubscribe/tok"} {
		if !strings.Contains(l.Text, want) {
			t.Errorf("text is missing %q:\n%s", want, l.Text)
		}
	}
	if strings.Contains(l.HTML+l.Text, "{first_name}") {
		t.Error("the detail was left in")
	}

	// No name: the words read without it; no button label: no button.
	in.FullName, in.ButtonLabel = "", ""
	l = CampaignLetter(in)
	if strings.Contains(l.HTML, "See the hat</a>") || strings.Contains(l.Text, "See the hat:") {
		t.Error("a button without a label was drawn")
	}
	// Something written into the words is shown as text, never as markup.
	in.Body = "Hello <script>alert(1)</script>"
	if l = CampaignLetter(in); strings.Contains(l.HTML, "<script>") {
		t.Error("raw HTML in the words reached the email")
	}
}

// No name: the words read cleanly without it, never with a stray space or comma.
func TestWithoutName(t *testing.T) {
	cases := map[string]string{
		"Hello {first_name}, the batch is open.":         "Hello, the batch is open.",
		"A new batch, {first_name}":                      "A new batch,",
		"Thank you {first_name}.":                        "Thank you.",
		"{first_name}, it is here.":                      "it is here.",
		"# Hello {first_name}\n\n{first_name}: the hat.": "# Hello\n\nthe hat.",
		"No name here.":                                  "No name here.",
	}
	for in, want := range cases {
		if got := withoutName(in); got != want {
			t.Errorf("withoutName(%q) = %q, want %q", in, got, want)
		}
	}
	l := CampaignLetter(CampaignLetterIn{To: "a@example.com", Subject: "Hello {first_name}", Body: "Hello {first_name}, the batch is open.",
		StoreURL: "https://norave.in", Unsubscribe: "https://norave.in/unsubscribe/t"})
	if l.Subject != "Hello" || !strings.Contains(l.HTML, "Hello, the batch is open.") || strings.Contains(l.Text, " ,") {
		t.Fatalf("subject %q\n%s", l.Subject, l.Text)
	}
}

func TestHouseDefaults(t *testing.T) {
	if brand, _ := House(nil); brand != "NORAVÉ" {
		t.Fatalf("brand %q", brand)
	}
}

// Step 15g: the campaign's picture sits above the words, opens the button's page, and is left out when there is none.
func TestCampaignLetterPicture(t *testing.T) {
	in := CampaignLetterIn{To: "a@example.com", Subject: "Batch 02", Body: "The belts are here.", ButtonLabel: "See them",
		ButtonURL: "/products/belt", Code: "spring", StoreURL: "https://norave.in", Unsubscribe: "https://norave.in/unsubscribe/x",
		Image: "https://media.norave.in/media/a/v1/16x9/960.webp", ImageAlt: `A belt "on" oak`}
	h := CampaignLetter(in).HTML
	img := strings.Index(h, `<img src="https://media.norave.in/media/a/v1/16x9/960.webp" alt="A belt &#34;on&#34; oak"`)
	if img < 0 || img > strings.Index(h, "The belts are here.") {
		t.Fatalf("picture missing or below the words:\n%s", h)
	}
	if !strings.Contains(h[:img], `<a href="https://norave.in/products/belt?utm_campaign=spring`) {
		t.Errorf("the picture does not open the button's page")
	}
	in.Image = ""
	if strings.Contains(CampaignLetter(in).HTML, "<img") {
		t.Errorf("a letter with no picture shows one")
	}
}

// A campaign that starts with a heading gets the serif title, not the mail app's own bold heading.
func TestCampaignHeadingBecomesTheTitle(t *testing.T) {
	l := CampaignLetter(CampaignLetterIn{To: "a@b.test", Subject: "s", Body: "# The winter hat\n\nA new batch opens.", Brand: "NORAVÉ", Unsubscribe: "https://norave.in/u"})
	if !strings.Contains(l.HTML, `class="nv-title"`) || strings.Contains(l.HTML, "<h1") || !strings.Contains(l.HTML, ">The winter hat</div>") {
		t.Fatalf("the heading must be the title:\n%s", l.HTML)
	}
	if !strings.HasPrefix(l.Text, "◆\nNORAVÉ\n\nThe winter hat\n\nA new batch opens.") {
		t.Fatalf("plain text order wrong:\n%s", l.Text)
	}
}
