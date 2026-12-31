# Search and the closed store

How the store stays findable in Google, Bing and AI assistants. The plan behind it: `norave-workspace/08-strategy/tech/REACH-PLAN.md` (R1 to R8), on top of Phase 2 (`SEO-AI-SEARCH-PLAN.md`).

## The icon beside our name in Google (1 Jan 2027)

- Google reads the icon from the **home page only** and keeps one for the whole site, so results for the women's pages show the same black diamond. It does not accept SVG: `src/app/favicon.ico` (a black diamond on solid white, up to 144 pixels) is the one it can use. Do not rename it or change it often. After a change, ask for the home page again in Search Console; a new icon takes days to weeks.
- `icon.svg` stays for browser tabs: it turns white on a dark tab.
- On the women's side `BrowserBar` adds `public/brand/women/icon.svg` (blush to turquoise) as the last icon in the head. Browsers take the last one that fits, and Next puts its own back as pages arrive, so it is kept last.

## Our photographs in Google Images (1 Jan 2027)

- **Large previews:** every open page says `max-image-preview:large`, so Google may show a photograph large instead of small (`app/layout.tsx`). Pages kept out of search say so as before.
- **One address per photo:** Google files an image under its address. A product page shows its photos at `norave.in/media/…`, so the sitemap, the product data, the share picture and the Shopping feed name that same address (`searchAddress` in `lib/media-url.ts`), never the media host's copy. Collection covers and Lookbook photos are shown and told at the media host's address, which is one address too.
- Anything new that tells Google about a product photo uses `searchAddress`.

## While the store is closed (R1, 24 Dec 2026)

Google removes a site whose every page says "noindex", and its guide asks a site closed for more than a day or two to keep a listable home page. So a closed store keeps its home page in search and hides the rest.

**Closed at the edge** (`edge/src/closed.js`, `CLOSED = "on"` in `wrangler.toml`, used while the database cannot be reached):

- `/` is listable: the title "NORAVÉ · The House of Western Couture", a canonical link to `https://norave.in/`, Open Graph and X card tags with the diamond icon as the share picture, and Organization and WebSite data (NORAVÉ, other names NORAVE and Norave, the line, the logo, the Instagram link).
- Every other address shows the same page with `noindex` (meta tag and `x-robots-tag`).
- `/sitemap.xml` is answered at the edge with the home page alone, because the store's own sitemap needs the database.
- `/robots.txt`, `/indexnow.txt`, `/apple-icon.png`, `/icon.svg` and `/favicon.ico` pass through to the website, which serves them without the database (`robots.ts` keeps training crawlers out when it cannot read the settings). The robots rules live in one place.
- Payment messages and health checks still reach the API.

**The edge's brand data is typed in**, since it stands in for the database. It must match the store's own home data (`frontend/src/lib/seo/json-ld.ts`, `homeJsonLd` and `brandAlternates`): when the brand line, the other names or the Instagram address change in Mission Control, change `closed.js` too. Both test files pin the other names.

**Closed from Mission Control** (Opening soon, once the database is back): the layout marks every page `noindex`, the home page lifts it (`closedHomeRobots` in `lib/seo/meta.ts`, used by both designs' home pages), the shell draws the brand data on the owner's message (it never reaches the home page's own), and the sitemap lists the home page alone. Back shortly keeps every page `noindex`: it is meant for a short break.

**After a closure:** send the home page and the sitemap again in Search Console and Bing, and publish once so IndexNow pings.

## What the feed and product data say of each piece (R4, 24 Dec 2026)

The Merchant Center feed (`/feeds/google.xml`, `frontend/src/lib/seo/feed.ts`) and the product page's data (`json-ld.ts`) take these from what Mission Control published, through `lib/seo/facts.ts`, so the two never disagree:

| Fact | From | Feed | Product data |
|---|---|---|---|
| Who it is for | Made for | `gender` male, female or unisex | `audience.suggestedGender` |
| Age | Always adult | `age_group` adult | `audience.suggestedMinAge` 13 (Google's adult), only when Made for is known |
| Material | The first Details row named Material or Leather | `material` | `material` |
| Colour (1 Jan 2027) | A size's own colour, else the Details row named Colour, up to its first comma. Google requires it for clothing and shoes | `color` | `color`, from the Details row |
| Name (1 Jan 2027) | The search title, else the product's name | `title`, with the size | `name` is always the product's name |
| Kind | The product's first category | `product_type` | Not sent, the breadcrumb says it |

A fact Mission Control does not give is left out. `google_product_category` is left out on purpose: Google assigns it.

Made for comes from `catalog_public.product_audience_v1`, so **Mission Control is released before the store**.

## The Journal (R5, 24 Dec 2026)

A story is a content page that Mission Control marks as one. It stays at `/pages/<slug>`; `/journal` lists the stories newest first, in both designs (`features/pages/journal-body.tsx`).

- **What counts:** the API gives a page its `story` only when it is switched on and has a real day and a cover from our own media (`internal/pages/decode.go`). Otherwise the page stays, without being a story.
- **No story, no Journal:** `/journal` answers a real 404 (`lib/seo/missing-page.ts`). An outage says it could not load, never 404.
- **Its name** is the label of its menu or footer link, else Journal.
- **Search:** a story carries `BlogPosting` data, the Home, Journal, story trail, and its cover as the sharing picture. Its description is the search description, else the excerpt, else its first words.
- **Its line** (26 Dec 2026): the sentence under the Journal's title is `journal_intro` in the new store words, written in Mission Control. It is also the page's description for search engines and shared links. Left empty, the store's own line stands.
- **How a story reads** (26 Dec 2026, `features/pages/story-article.tsx`, both designs): the cover and photographs are shown whole beside the words, never cropped; the title, then the excerpt in italic; numbered parts with thin rules once two or more parts have headings; then the next older story (after the oldest, the newest) and a way back to all of them. On a computer a photo follows the reader and stays clear of the header. A piece or list section inside a story keeps its full width drawing.
- **Its title** (24 Dec 2026): a story always opens with its own title as the page's one main heading, unless its first section is already a heading of that kind (a hero, or a document with a heading). Headings inside the other sections stay smaller.
- **Kept at the edge** for a minute like the other public pages.
- **After a publish:** the store's API forgets its copy at once, but the website keeps each page for a minute and serves that copy once more while it fetches the new one. So the first open after a publish can still show the older Journal, and the next one is right. Every store page works this way.

### Where visits come from (R8a, 24 Dec 2026)

`internal/visits/rules.go` names the source of each visit: a link's own `utm_source` first, then the site it came from, then the browser inside an app. Named: Instagram, WhatsApp, Google, Bing, DuckDuckGo, Yahoo (its search pages only, not its mail), Pinterest (every country address, `pin.it`, its app and the browser inside it), Facebook and AI assistants. Anything else is `other`, with the site's address kept. A new name also needs its label in Mission Control (`SourceLabel` in Go, `SOURCES` on the screen).

### What crawlers and Pinterest get (R6, 25 Dec 2026)

- **In the head:** crawlers named in `htmlLimitedBots` (`frontend/next.config.ts`) get the title, description and share tags inside the head. Shoppers get them streamed, so their page starts sooner. Pinterest's crawler is matched by the address in its name (`pinterest.com/bot`), never by the word Pinterest, which shoppers inside its app also carry.
- **Never the shoppers' copy:** the edge keeps a page for a minute for shoppers only. The same list there (`CRAWLERS` in `edge/src/index.js`) sends crawlers to the website. An edge test fails when the two lists differ. Lighthouse is on the list too, so its first answer comes from the website, a little slower than a shopper's.
- **Product tags:** `productTags` in `lib/seo/json-ld.ts` writes `og:type` product, the price, INR and `og:availability` (instock, preorder or out of stock, by the same rule as the product data). Next cannot write these itself, so on a first load they can land just after the head. If a real pin of a piece in stock shows no price, write them at the edge instead.

### The sitemap

Lists home, contact (with details), the collections, the shop, each product with its photo and change day, the Journal with the newest story's day, and each page. A story lists its cover. A page has a change day only when it names one (a story's date or a document's "Last updated"), because Google ignores guessed dates. While the store is closed it lists the home page alone. Search, tracking, account, checkout, orders, sign in, share links and previews are never listed.

IndexNow pings products and collections only, not pages or stories.
