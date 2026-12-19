# Gifts (U7)

A shopper can send an order as a gift: no prices travel in the parcel, and a short note is printed on a NORAVÉ card.

## At checkout

The Pay step has a **This is a gift** switch under "Delivering to" (`features/checkout/gift-choice.tsx`). On, it opens a box for the note ("A note for the card, if you like") with its own count, and the line under it comes from Mission Control (Brand and site, Checkout, **Line under This is a gift**, `gift_line`; the default sits in `lib/checkout-words.ts`). The note is up to 200 letters on 4 lines; Pay waits while it is longer.

Pay sends `gift` and `gift_note` (only when the switch is on). The Next proxy (`app/api/checkout/[action]/route.ts`) lists both in its strict body, or the store never sees them (`route.test.ts`). The API cleans the note like other shopper words (`cleanWords`, mirrored in `lib/clean-words.ts`): any language and any emoji stay as written, an accent typed as its own sign is joined to its letter so the card prints it in place, the joiners inside joined emoji and Indian letters stay, and hidden signs that flip text direction or hide words go. It refuses more than 200 letters or 4 lines with `GIFT_NOTE` (422), and keeps no note unless it is a gift. The database holds the same rule (`orders_gift_note_check`, migration 00057).

Turning the gift on or off, or changing the note, is a new choice: the page makes a new Pay key, and the API cancels an open order made with the other choice and starts again, like a changed address (`shipToKey` holds the gift and the note).

## After

- **The order page** (signed in owner): a Gift row, "No prices in the parcel", with the note in the display face. The owner still sees every price.
- **Track your order** (the link without signing in, which a gift's receiver may hold): no prices at all (lines, sums, code) and no note (`hidePrivate`).
- **Deleting the account** clears the notes on the shopper's orders; the orders themselves stay for GST.
- The log line on Pay says whether it is a gift, never the note.

Mission Control's side (the order screen, the card, packing): `../norave-mission-control/docs/GIFTS.md`.
