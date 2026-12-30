# Lookbook

## In plain words

The lookbook shows photos of pieces worn together. Each photo carries **pins** on the products in it. Everything here is set up in Mission Control, nothing is written by hand on the store.

- **On a computer**, pointing at a pin shows the product's name and price. Clicking it opens the product.
- **On a phone**, the first tap on a pin shows the name and price. A second tap opens the product.
- Pins are real links, so search engines and keyboards can follow them.
- Shoppers see only looks that are shown in Mission Control, with a ready photo and at least one product on sale. A retired or removed product loses its pin at once, and a look left with no product on sale disappears.

Where it shows:

- **The runway lookbook**: a Lookbook section on any page (the heading is optional). The Lookbook page itself is `/pages/lookbook`, a page in the page builder with one Lookbook section, linked from the menu and the footer. It shows every visible look, one at a time. The chosen look stands sharp in the middle; the next one appears in place when you move on, and the look before stays a little to the left, smaller and blurred but visible, so clicking or tapping it brings it back. Nothing waits on the right. The pieces of the look sit beside the stage (under it on a phone): pointing at or focusing one opens its pin on the model, pointing at a pin marks it in the list, and clicking either opens the product. Arrows, arrow keys and a swipe move too. With reduced motion the looks simply crossfade and nothing is blurred.
- **The Lookbook of each side** (31 Dec 2026): `/lookbook` for men and `/women/lookbook` for women. Every look is told whole: its photo with a mark on each piece (a silver concho on the men's side, a pearl on the women's), its name, one line, the pieces with their prices, and closer photos. Both pages share one set of parts (`frontend/src/v2/looks/`), only the dress differs. While the men's side has no look its address is not found, and Lookbook leaves the menu and the footer by itself. A shared lookbook link (`/s/…`) opens the same men's Lookbook. The season's pearls and bows dress the women's page only.
- **The men's front page**: its Lookbook section tells the first whole photo and leads to the rest. While there is none it stays the runway of cut-outs. The shop above it ends in a See them worn photo when it would otherwise leave one piece alone on its row.
- **A product page**: the cut-out looks that product is tagged in, in the runway. Whole photos are told under Worn in the Lookbook, two at most, each side its own. A product in no look shows nothing.
- **Products list layout**: a Products section can be set to **List** in the page builder. It shows the products as a quiet numbered list (01, 02 and so on). Pointing at or focusing a name brings its photo up beside the list. On a phone the first tap shows the photo and the second opens the product. **Grid** stays the default, so older pages do not change.

If the lookbook cannot be loaded, the page simply shows no lookbook, it never breaks.

### The look photos

The runway is made for cut-outs: the model on a see-through background, floating on the store's own shadow. Every look uses one locked canvas, 1600 by 2400 pixels, the top of the hat at 4% from the top, the soles at 4% from the bottom, the body centred, so the model stays the same size and place as the runway turns and the pins stay on the pieces. The prompts and the script that locks the canvas are in the norave-post-maker skill (Lookbook look). Pins are placed on the photo's own shape at every screen size, so any photo works, but a solid background shows as a plain box.

## Technical

### `GET /v1/looks`

Returns every visible look in Mission Control's order. `?for=men` and `?for=women` give one side's Lookbook, whole photos included; without it the answer is the runway, the men's cut-outs only:

```json
{ "looks": [ { "id": "uuid", "title": "", "image": { },
  "pieces": [ { "slug": "", "name": "", "price_paise": 349900, "mrp_paise": null, "image": null, "x": 0.5, "y": 0.4 } ] } ] }
```

`image` is the same image object used elsewhere. A piece's `image` can be null. `x` and `y` run 0 to 1 across and down the photo. Prices are paise (₹3,499 is 349900).

The backend reads `catalog_public.looks_v1` (built by Mission Control, see its Lookbook doc) and the product views it already reads. It drops a look whose photo has no usable size, a piece whose product is not live or has nothing to buy, and a look left with no piece. Code: `backend/internal/catalog/looks.go`.

### Product detail

`product.lookbook` keeps its shape and is built from the looks that include that product, in look order. Each look has `id` and `title`, and each piece has `x` and `y`. The Zod schema (`frontend/src/lib/api/products.ts`) defaults `id` and `title` to empty and `x`, `y` to 0.5, so older data still parses.

### Frontend

| Part | File |
|---|---|
| API read and schema | `frontend/src/lib/api/looks.ts` |
| Runway with pins | `frontend/src/features/products/lookbook.tsx` |
| The two Lookbook pages, a look told whole, its marks, the See them worn tile | `frontend/src/v2/looks/` (`lookbook-page.tsx`, `look-story.tsx`, `look-pins.tsx`, `worn-tile.tsx`), dressed by `his-look.tsx` and `v2/women/looks/her-look.tsx` |
| Pin and its card (hover on a mouse, first tap on a touch screen, then the link) | `frontend/src/features/products/look-pin.tsx` |
| Lookbook section renderer (renders nothing when there are no looks, heading used as the name) | `frontend/src/components/sections/lookbook-section.tsx` |
| Products list layout (Lumina list) | `frontend/src/features/products/lumina-list.tsx`, chosen in `components/sections/products-section.tsx` when `layout` is `list` |

The site schema accepts the `lookbook` section and `products.layout` (`grid` or `list`, default grid). Unknown section types are dropped, never the whole page. The store API's page decoder (`backend/internal/pages/decode.go`) must know a section type too: `lookbook` keeps only its heading (added 16 Nov 2026; before that the API dropped the section and the page showed nothing).

### Caching

- API: the response is cached in the read cache for 30 seconds under the key `looks`, tagged `looks` and `products`. HTTP `Cache-Control` is `public, max-age=5`.
- Web: `getLooks()` is cached for 30 seconds with the tags `looks` and `products`. A failure is never kept.
- Product pages carry the `looks` tag too, since their looks are part of them. When Mission Control changes a look it clears `looks`, `products` and the pages of the products tagged (`product:<id>`, `product:<slug>`), so a change shows within moments.

## Wear it with (U4, 19 Dec 2026)

The new store's product page shows up to four pieces the team picked in Mission Control to wear with it, in their order, after the looks and before More from, which then leaves those pieces out. The product answer carries them as `pairs` (cards, never null), read from `catalog_public.product_pairs_v1`, so only live picks of a live product appear. A page with picks carries the `products` cache tag as well, so a picked piece's price, stock or removal shows at once. A tap on one is logged as `pair_open` and Live says "opened X from Wear it with". Code: `backend/internal/catalog/cards.go` (`pairsOf`), `frontend/src/v2/product/pairs.tsx`.
