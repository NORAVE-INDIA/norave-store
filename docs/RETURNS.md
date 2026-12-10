# Return or exchange

How a shopper asks to send a piece back or change its size (Phase 5b, plan in the workspace: `08-strategy/tech/PHASE-5B-RETURNS-PLAN.md`). This page covers the store's side. Mission Control's side (Return requests, the pickup, checking pieces in and settling, who may do each) is in Mission Control's `docs/RETURNS.md`.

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

## Answer, pickup and arrival (5b2 to 5b4)

- Mission Control approves or refuses through the signed team call `POST /internal/v1/orders/{id}/returns/{R-number}/{approve|refuse}`. A refusal's reason shows on the order page and goes in the email "About your request for order …"; a held size goes back on sale.
- The return pickup reaches the store through `POST /internal/v1/orders/{id}/returns/{R-number}/pickup` (courier, tracking number, pickup day), booked with Shiprocket or typed by hand in Mission Control. The request moves to pickup booked, the shopper is emailed "Your pickup for order … is booked" once, and can no longer call it off.
- Shiprocket's tracking news for that number moves it on (`internal/parcels`, `applyReturn`): picked up or on the road is "on its way back", delivered to us is "arrived". The hourly sweep asks about return pickups with no news too. The first piece Mission Control checks in also moves it to arrived (`.../arrived`), for a pickup booked by hand or a piece posted by the shopper. The order page then says "It reached us. We are checking it."; no email until it is settled.

## Settling (5b5)

- Mission Control settles a request once every piece is checked in, each piece one way: **refund** (only what was paid for it, its code's saving taken off; a line's last pieces take what is left, so a line never gives back a paisa more), **new size** (the size held for it goes out on an exchange order) or **send back** (a piece that did not come back fine returns to the shopper as it came, at NORAVÉ's cost, with the team's reason).
- One transaction writes each piece's outcome, the refund row (`commerce.refunds.return_id`, several refunds on one payment, never past what was paid) and the exchange order, then the refund goes to Razorpay. Asked again, it answers what was settled and sends a refund that did not go through; nothing is refunded or sent twice.
- The exchange order has its own number, `exchange_of` the first order, total ₹0 (its saving is its pieces' value) and is paid at once, which takes the held sizes out of stock. A piece sent back rides on it marked `sent_back`, so packing, dispatch, tracking and its emails run as for any order. It can be neither cancelled nor returned.
- The shopper is emailed "return_settled" with what happens to each piece. The order page shows each piece's outcome, where the refund is, the link to the exchange order and why a piece was sent back; the exchange order reads "Exchange for NRV-…" and "To pay: Nothing", and order lists show "Exchange" instead of ₹0.
- Mission Control makes one credit note per return for the refunded and exchanged pieces (its lines in `finance.credit_note_lines`).
- Code: `backend/internal/checkout/return_settle.go` (route `POST /internal/v1/orders/{id}/returns/{R-number}/settle`, signed), migration 00047; page: `frontend/src/features/orders/order-return.tsx`.
