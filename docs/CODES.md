# Codes on the store

Redeem codes are made in Mission Control, Discounts (its `docs/DISCOUNTS.md`). The store reads only active codes and checks dates, limits and who may use one at the moment of use.

## A link with a code

`?code=WALK10` on any store address (`src/proxy.ts`) keeps the code for the bag and checkout (`nv_redeem`, HttpOnly, 30 days, with the readable mark `nv_rm`) and lands on the same address without it, so codes never reach search engines or a referrer. Sign in's own `?code=` (Google's) is left alone.

## The arrival line (9 Dec 2026)

On the new store, a shopper who arrives through a code link sees one quiet line above the dock: "WALK10 is with you, and comes off at checkout", or the bag's own reason when the code gives nothing ("That code does not work. Check the letters, or it may have ended."). It leaves by itself after six seconds or at a tap, and is read out politely.

- **How:** the link also sets `nv_arrived` (readable, five minutes). `ArrivalNote` (`src/v2/frame/arrival-note.tsx`) reads it, asks `/api/bag` (which answers for a first visit with no bag too), and forgets the mark only once the bag answered, so it is said once and a read cut short tries again.
- **Words:** the words after the code are the frame word `code_arrived`, set in Mission Control, Site content, New store ("A code that came with a link"), with a default in `src/lib/frame-words.ts`. The reasons are the bag's.
- **A code kept for one shopper** shows the line for them signed in; anyone else gets the bag's reason.

## Your codes

Signed in shoppers see the codes kept for them in their account (Orders, Kept for you; and Saved), with the start date when a code starts later. A used up or ended code drops off. Mission Control emails them when a code is first kept for them.

## A saving on each product (9 Dec 2026)

A code made with Code by product (`applies_to = 'each'`) gives every product on it its own saving: a percent off, or rupees off each piece. `codes.Savings` works it out per line in whole rupees, a size's own saving before its product's, never below ₹1 a piece; the bag, checkout, payment and the product page all use it. Your codes and the kept code email say it in words, like "10% off Belt, ₹300 off each Hat".

## Shown in the bag (G2, 27 Dec 2026)

Shoppers no longer need to know a code exists. A code with "Show it in the bag" on in Mission Control is found by the store itself.

- **The bag and checkout** (`features/bag/code-offers.tsx`, inside the code box): the code that saves the most on this bag, with one tap to use it; up to two more are folded away. It is never put on without a tap.
- **One code per order.** With a code in use, only one that saves more is offered, as "Use instead", and it takes the other's place.
- **Close to a minimum:** a code the bag is short of says how much more, once the bag is at two thirds of it. It is not said while a code is in use.
- **The product page** says the price with the best such code when the shopper holds none.
- **Who sees it:** a guest sees the first order codes too, since nobody is signed in yet. Signed in, a code already used, or meant for a first order when there has been one, is not offered, and the bag says so if it is typed. Checkout checks again before payment.
- **How:** `/v1/bag` answers `offers` (`internal/bag/code.go`, `offersFor`). When they cannot be read the bag shows none.

The welcome's last step and Order confirmed also ask, with an unticked box, whether to email about offers. Each yes is kept with its words and its place (`welcome`, `order`).
