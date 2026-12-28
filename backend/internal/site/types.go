// Package site serves the store shell: brand, menus, footer, home intro and
// SEO defaults. From S5c this is read from what Mission Control published;
// until then a development preview is served locally only.
package site

import "encoding/json"

// Link is one menu or footer entry. Hidden marks a link switched off in Mission Control until its page is on the
// store; such links are dropped when the site is read, so shoppers never see them.
type Link struct {
	Label  string `json:"label"`
	Href   string `json:"href"`
	Hidden bool   `json:"hidden,omitempty"`
}

// Site is the payload of GET /v1/site.
type Site struct {
	Brand        Brand         `json:"brand"`
	Announcement *Announcement `json:"announcement"`
	Nav          []Link        `json:"nav"`
	Footer       Footer        `json:"footer"`
	Contact      Contact       `json:"contact"`
	Fonts        Fonts         `json:"fonts"`
	Theme        Theme         `json:"theme"`
	Mode         Mode          `json:"mode"`
	Design       string        `json:"design"`
	Redirects    []Redirect    `json:"redirects"`
	Home         Home          `json:"home"`
	SEO          SEO           `json:"seo"`
	Notice       Notice        `json:"notice"`
	Notify       Notify        `json:"notify"`
	Checkout     Checkout      `json:"checkout"`
	Frame        Frame         `json:"frame"`
	App          App           `json:"app"`
	Season       Season        `json:"season"`
	Women        Women         `json:"women"`
	Preview      bool          `json:"preview"`
	// Pages is the raw pages document of the published payload. It is not part of GET /v1/site; the pages package
	// reads it for /v1/home and /v1/pages. Empty for a site published before pages existed.
	Pages json.RawMessage `json:"-"`
}

// Brand is the wordmark and its small line underneath.
type Brand struct {
	Name    string `json:"name"`
	Tagline string `json:"tagline"`
}

// Notice is the words of the first visit notice about counting visits: the text, and the labels of the two
// answers (Allow and Only today). Empty strings when Mission Control has not published them, and the website
// then uses its own words.
type Notice struct {
	Text  string `json:"text"`
	Allow string `json:"allow"`
	Day   string `json:"day"`
}

// Notify is the words of the Notify me button on a product or collection that is not open yet: the button, the line
// (Markdown) that says how the details are used, and the thank you line. Empty strings when Mission Control has not
// published them, and the website then uses its own words.
type Notify struct {
	Button string `json:"button"`
	Line   string `json:"line"`
	Done   string `json:"done"`
}

// Frame is the words of the new store's frame (Phase 19c), read only by the new store: the spoken names of the
// dock's Home, Offers and bag buttons, the search button's spoken name (dock and header) and the search bar's
// placeholder, the four promise lines on a piece and in the bag (19d) and the product page's Delivery and returns lines and the
// label before its links (19f2). Empty strings when Mission Control has not published them, and the website then
// uses its own words.
type Frame struct {
	DockHome          string `json:"dock_home"`
	DockOffers        string `json:"dock_offers"`
	DockBag           string `json:"dock_bag"`
	SearchLabel       string `json:"search_label"`
	SearchPlaceholder string `json:"search_placeholder"`
	Promise1          string `json:"promise_1"`
	Promise2          string `json:"promise_2"`
	Promise3          string `json:"promise_3"`
	Promise4          string `json:"promise_4"`
	Delivery1         string `json:"delivery_1"`
	Delivery2         string `json:"delivery_2"`
	Delivery3         string `json:"delivery_3"`
	Delivery4         string `json:"delivery_4"`
	DeliveryRead      string `json:"delivery_read"`
	CodeArrived       string `json:"code_arrived"`
	// The note on a piece, read by both stores (store issue #2): few left, how many left ({count}) and when a dated
	// sale ends ({date}).
	StockLow  string `json:"stock_low"`
	StockLeft string `json:"stock_left"`
	OfferEnds string `json:"offer_ends"`
	// The pre-order promise (U6), read by both stores: under Reserve yours and in checkout's Pay step.
	PreorderPromise string `json:"preorder_promise"`
	// The line under the Journal's title (R5), read by both stores.
	JournalIntro string `json:"journal_intro"`
}

// App is the Home Screen app card: whether the store offers itself for a phone's Home Screen or a computer, and the
// words written for it, by key. Off when Mission Control has not published it; the website has its own words for any
// that are missing (frontend src/lib/app-words.ts).
type App struct {
	On    bool              `json:"on"`
	Words map[string]string `json:"words"`
}

// Season is the Christmas and New Year look Mission Control picked (FESTIVE-WINDOW-PLAN.md, W2): off, by hand, or by
// each look's dates, with where the lights show, the pieces they fall on and the words. The website decides which look
// runs at each moment (frontend src/lib/season.ts); an empty word is the website's own.
type Season struct {
	Look      string      `json:"look"`
	Christmas SeasonDates `json:"christmas"`
	NewYear   SeasonDates `json:"new_year"`
	Strength  string      `json:"strength"`
	// Where is each place the lights can show, by name: home, rail, product, buttons and header.
	Where map[string]bool `json:"where"`
	// Ledge is the address of the piece in the window, or empty for the house hat.
	Ledge    string         `json:"ledge"`
	Midnight SeasonMidnight `json:"midnight"`
	Evening  bool           `json:"evening"`
	Words    SeasonWordSet  `json:"words"`
	// MenOnly keeps the look off the women's side, which has its own words.
	MenOnly    bool          `json:"men_only"`
	WordsWomen SeasonWordSet `json:"words_women"`
}

// UnmarshalJSON reads an odd season as the everyday store, as Mission Control does: a look may never close the store.
func (s *Season) UnmarshalJSON(raw []byte) error {
	type plain Season
	var p plain
	if json.Unmarshal(raw, &p) != nil {
		p = plain{Look: SeasonOff}
	}
	*s = Season(p)
	return nil
}

// SeasonOff is the everyday store: also what a site published before the season existed gets.
const SeasonOff = "off"

// SeasonDates is when one look runs, both moments in RFC 3339 or both empty. The minute it ends is part of it.
type SeasonDates struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// SeasonMidnight is the moment on the last night of the year, and the address of the piece its button opens.
type SeasonMidnight struct {
	On      bool   `json:"on"`
	Product string `json:"product"`
}

// SeasonWordSet is one side's words, for each look.
type SeasonWordSet struct {
	Christmas SeasonWords `json:"christmas"`
	NewYear   SeasonWords `json:"new_year"`
}

// SeasonWords is one look's words: three on the opening, the closing line at the foot of the pages, and the greetings
// on the ribbon across the top corner (with / between them). An empty one is the store's own.
type SeasonWords struct {
	Headline string `json:"headline"`
	Line     string `json:"line"`
	Button   string `json:"button"`
	Closing  string `json:"closing"`
	Ribbon   string `json:"ribbon"`
}

// Women is the women's side of the store (WOMENS-STORE-PLAN.md): who sees it, whether its colours move, its own menu and
// the title and description of its front page. Her front page's sections come from GET /v1/home?for=women.
type Women struct {
	// State is off, team (only devices marked as the team's) or everyone.
	State string `json:"state"`
	// Wall is moving or still.
	Wall        string `json:"wall"`
	Nav         []Link `json:"nav"`
	Title       string `json:"title"`
	Description string `json:"description"`
}

// The switch of the women's side. Anything else, a site published before it existed included, is off.
const (
	WomenOff      = "off"
	WomenTeam     = "team"
	WomenEveryone = "everyone"

	WallMoving = "moving"
	WallStill  = "still"
)

// Checkout is the words of the checkout page: the line under the title and the three reassurances beside Pay (lines
// in Markdown), the line under Pay, and the closing line under the order. Empty strings when Mission Control has not published them, and
// the website then uses its own words.
type Checkout struct {
	Lede       string `json:"lede"`
	Note1Title string `json:"note1_title"`
	Note1Line  string `json:"note1_line"`
	Note2Title string `json:"note2_title"`
	Note2Line  string `json:"note2_line"`
	Note3Title string `json:"note3_title"`
	Note3Line  string `json:"note3_line"`
	PayLine    string `json:"pay_line"`
	Closing    string `json:"closing"`
	// GiftLine is the line under This is a gift in the Pay step (U7).
	GiftLine string `json:"gift_line"`
}

// Announcement is the thin bar above the header. Its text is a Markdown line (bold and italic). Hidden marks a bar
// switched off in Mission Control with its words kept; it is dropped when the site is read.
type Announcement struct {
	Text   string `json:"text"`
	Href   string `json:"href,omitempty"`
	Hidden bool   `json:"hidden,omitempty"`
}

// Contact is how shoppers reach the store, shown on its contact page: customer care, and the questions answered there.
// Empty until Mission Control publishes it.
type Contact struct {
	Email string `json:"email"`
	Phone string `json:"phone"`
	Hours string `json:"hours"`
	// Questions is nil until Mission Control saves them (the website then shows its own), and empty when the team took
	// every one off.
	Questions []Question `json:"questions,omitzero"`
}

// Question is one question and its answer (Markdown).
type Question struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

// Mode is whether shoppers see the store: "open", "coming_soon" or "maintenance", with the headline and message
// (Markdown) shown on every page while it is not open. Empty means open, as before modes existed.
type Mode struct {
	State string `json:"state"`
	Title string `json:"title"`
	Body  string `json:"body"`
}

// The store design switch (Phase 19a): which screens shoppers see. DesignTeam shows the new store only on devices
// marked as team (the website's proxy checks the mark); DesignEveryone shows it to all.
const (
	DesignCurrent  = "current"
	DesignTeam     = "team"
	DesignEveryone = "everyone"
)

// Redirect sends an old store address on to a new one. From is lower case with no trailing slash, as Mission
// Control saves it.
type Redirect struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// Fonts is the heading font and body font Mission Control picked, by key from the set the store bundles
// (frontend src/lib/fonts.ts). Empty or unknown keys mean the house fonts.
type Fonts struct {
	Heading string `json:"heading"`
	Body    string `json:"body"`
}

// Theme is the set of greys Mission Control picked, by key from the sets the store knows (frontend
// src/lib/greys.ts). Empty or unknown keys mean today's neutral greys.
type Theme struct {
	Greys string `json:"greys"`
	// Accent is the new store's highlight (Phase 19b): AccentRed, or AccentInk for the ink itself.
	Accent string `json:"accent"`
}

// The new store's highlight choices. Anything else, an old site included, is red (owner, 8 Dec 2026).
const (
	AccentRed = "red"
	AccentInk = "ink"
)

// Footer holds link columns, social links and the closing note.
type Footer struct {
	Columns []FooterColumn `json:"columns"`
	Social  []SocialLink   `json:"social"`
	Note    string         `json:"note"`
}

// FooterColumn is a titled group of links.
type FooterColumn struct {
	Title string `json:"title"`
	Links []Link `json:"links"`
}

// SocialLink is an outside profile such as Instagram or the Amazon store.
type SocialLink struct {
	Network string `json:"network"`
	Label   string `json:"label"`
	Href    string `json:"href"`
}

// Home is the opening statement on the home page until sections arrive in S7.
type Home struct {
	Eyebrow  string `json:"eyebrow"`
	Headline string `json:"headline"`
	Body     string `json:"body"`
	CTA      *Link  `json:"cta"`
	// Hero is the opening photograph, chosen in Mission Control from its media library. Optional.
	Hero *Hero `json:"hero,omitempty"`
}

// Hero is a published photograph: its address in the media bucket, its description
// for people who cannot see it, and which part stays in frame (a CSS object position).
type Hero struct {
	Image string `json:"image"`
	Alt   string `json:"alt"`
	Focus string `json:"focus,omitempty"`
}

// SEO holds the default title and description.
type SEO struct {
	Title         string `json:"title"`
	TitleTemplate string `json:"title_template"`
	Description   string `json:"description"`
	// AITrainingOff keeps crawlers that train AI models out (robots.txt). Set by owners and admins in Mission Control.
	AITrainingOff bool `json:"ai_training_off"`
	// FeedOff takes down the product feed Google Merchant Center fetches (/feeds/google.xml).
	FeedOff bool `json:"feed_off"`
}
