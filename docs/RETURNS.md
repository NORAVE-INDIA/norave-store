# Return or exchange

How a shopper asks to send a piece back or change its size (Phase 5b, plan in the workspace: `08-strategy/tech/PHASE-5B-RETURNS-PLAN.md`). This page covers the store's side, built in 5b1. Mission Control's side (the Returns tab, the pickup, arrival and settling) follows in 5b2 to 5b5.

## The rules

- Only on a delivered order, until the end of the seventh day after delivery, IST. The order page says the last day.
- Each piece says why: damaged, not the piece ordered, or another size. Damaged and wrong need 1 to 4 photos.
- Another size offers only the same piece in the same colour, in sizes in stock now. The chosen size is held at once for up to 21 days while the piece comes back, so nobody else buys it.
- One request in progress per order. A piece goes back or changes size once: a piece in a request that was not refused or called off cannot be asked again.
- The shopper may call a request off while it waits or is approved; a held size goes back on sale at once.
- No change of mind returns, no money handled here: refunds and the new size are settled in Mission Control (5b5).

## The order page

- **Return or exchange** sits above Help with this order on the owner's order page. It lists the requests with their step and, while the window is open and nothing is in progress, opens a sheet: tick the pieces, say why, pick the new size (the product page's size buttons, sizes not free struck through) or add photos.
- Photos are made smaller in the browser (at most 1600 on the long side, a JPEG under 170 KB) before they are sent; the store API keeps only a real JPEG up to 180 KB.
- In Help with this order, the topics Damaged or wrong piece and Size exchange point to Return or exchange while it is open.
- Track your order and its emailed link never show requests.
- The email "We have your request" goes at once with the request number (R-1001). Its words are in Mission Control with the other order emails.

## Where it lives

- Tables `commerce.return_requests`, `return_lines` and `return_photos` (migration 00044). Photos stay in the store's database: the store writes to no file storage of its own.
- `commerce.hold_return_sizes` and `commerce.release_return_sizes` run as `order_owner`. They check the request, the window and that the new size is the same piece, then hold through Mission Control's `catalog.hold_for_exchange` (keyed by the id the exchange order will have) or let go through `release_stock`. The store's own role can never hold stock for weeks by itself.
- API: `POST /v1/orders/{number}/returns` and `POST /v1/orders/{number}/returns/{R-number}/call-off`, both for the signed in owner, as slow as paying. Code: `backend/internal/checkout/returns.go`, page: `frontend/src/features/orders/order-return.tsx` and `return-sheet.tsx`.
