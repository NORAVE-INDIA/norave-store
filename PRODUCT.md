# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Men and women in equal measure (owner, 2026-11-15), who arrive from an Instagram post, reel or story, almost always on a phone and often inside Instagram's own browser. They come to look at one piece they saw, decide whether NORAVE is a house worth trusting, and either join the list for it (Notify me), reserve it (Pre-order) or buy it (Ready to ship). Many come back later in another browser.

## Product Purpose

The official NORAVE store: the only place NORAVE sells (store first, decided 2026-11-15). It opens in two doors. Door 1 is the window: every product shown with its price and a Notify me button, while Mission Control learns what visitors want. Door 2 is pre-orders in numbered batches, paid in full at reservation and refundable until dispatch. Success is strangers trusting a new name enough to join a list and then pay before the piece is made.

## Positioning

The House of Western Couture: luxurious leather and accessories (the words never list the pieces; owner, 2026-12-29), that presents itself as truly premium, above the usual Instagram brands (owner, 2026-11-15). Prices themselves are set in Mission Control. Pieces are made in small numbered batches only once enough people have reserved them, so each piece has a batch and a number.

## Operating Context

- Everything a shopper sees (products, prices, every word, image, link, menu, footer, fonts, greys, the store open or closed) is published from Mission Control. The store holds no content of its own.
- Product states: Notify me (price shown), Pre-order (batch, pieces, dispatch date, Reserve yours), Ready to ship.
- The opening leads with one hero product (a cowboy hat and one statement buckle belt); every other category stays visible as Notify me.
- Orders only through the store's own checkout. No ordering on WhatsApp and no chat button.

## Capabilities and Constraints

- Go API plus Next.js; light, dark and device themes from tokens; the heading and body fonts are switched in Mission Control from a bundled set.
- Kept pieces that a redesign must not lose: the 3D leather hat and hero heading, the 3D theme switch, the hanging trending rail, the clothing rail, the runway lookbook, the pixel dropdown.
- Must work at 360 to 1536 wide, inside Instagram's browser on a mid range Android, with touch targets of at least 44.
- No address and no location on any page. No technical details on screen. No em dashes. Prices like ₹7,499. Times 12 hour with AM/PM.
- Amazon is on hold; the Buy on Amazon link stays built and is off while a product has no Amazon link.
- Open: the domain, the exact hero pieces, returns and delivery facts.

## Brand Commitments

- Name NORAVE, plain. Serif uppercase wordmark with wide tracking; primary logo a small solid diamond above the wordmark with ESTD 2026.
- Ink #000000, badge #1a1a1a, subtext grey #7a7a7a. Black and white; leather tones only inside photos and 3D.
- Clean, modern, English, quietly luxurious, trustworthy. Hero heading "The House of Western Couture".
- Logo sources: `../norave-workspace/01-brand/logo/`.

## Evidence on Hand

- Sample photos only (owner, 2026-11-15); most pieces are still to be shot, so every layout must look right with few photos and with placeholders.
- No reviews, testimonials, press, customer counts or sales yet. None may be invented.

## Product Principles

1. Trust before the sale: a new name asking for payment before the piece exists has to look and behave like an established house.
2. The piece leads: photos and the object come first; the interface recedes.
3. Phone in Instagram's browser is the real store; the desktop is the second view.
4. Mission Control decides every word and switch; the store only presents.
5. Restraint reads as premium: fewer, slower, better moments over many effects.

## Accessibility & Inclusion

WCAG AA contrast in both themes, visible focus, labelled controls, and a complete still version of every effect under reduced motion.
