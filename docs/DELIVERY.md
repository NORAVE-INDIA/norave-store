# Delivery days on the product page

Only for a piece ready to ship; a pre-order shows its batch instead.

## The general days (19f3)

`GET /v1/delivery` answers `arrive_from` and `arrive_by` from the Ready to ship days in Mission Control (Orders, Delivery) plus the courier's working days set beside them (19f3, 3 to 7 until changed, and 3 to 7 when they cannot be read), counted in IST with Sundays skipped. The page shows "Arrives between Tue 15 Dec and Tue 22 Dec" and nothing when the store cannot say.

## In Google's product data (U2)

`GET /v1/delivery` also answers the working days behind the dates: `handling_min` and `handling_max` (to leave us) and `transit_min` and `transit_max` (with the courier, 3 to 7 when none or odd ones are saved). `lib/seo/json-ld.ts` puts them on every offer as free delivery to India; a pre-order gives the courier's days only (it leaves on its batch's day), Notify me gives none, and an odd count leaves delivery out of the data while the page's dates still show. The return policy is a link: the home page's Organization holds one `MerchantReturnPolicy` pointing to the published Refunds page, and each offer names it by `@id`. Google's own return fields are left out on purpose, as they would also promise change of mind returns.

## The day for the shopper's pin code (5a4)

- The shopper checks a pin code under Add to bag; it is kept on the device (`norave.pin`) for the next product page.
- The page then asks `/api/delivery/{pin}` (the website's route to `GET /v1/delivery/{pin}`). The API asks Shiprocket which couriers take a prepaid 500 g parcel from the primary pickup address to that pin code and takes the days of Shiprocket's pick (else the first courier). The day is the last leave-by day plus those days, Sundays skipped.
- Answers: `{"reaches":true,"arrive_by":"2026-12-18"}` shows "Arrives by Fri 18 Dec"; `{"reaches":false}` shows "Our team arranges delivery to this pin code personally and will confirm the day with you."; 204 (Shiprocket not set up, slow, down, or no days given) keeps the general days.
- Shiprocket is asked with the API user Mission Control saved (`internal/parcels/couriers.go`); answers are kept 6 hours per pin code, failures never. The route is rate limited like payments, as each new pin code may ask Shiprocket.
- On this Mac, `DEV_SHIPROCKET_ADDR=127.0.0.1:8193` in `backend/.env` asks Mission Control's stand-in Shiprocket (`go run ./cmd/devshiprocket` in its backend): pin codes starting with 9 have no courier.

## Return pickups (5b3)

A return's pickup is followed like a shipment: Shiprocket's tracking news for its tracking number moves the request to on its way back, then arrived, and the hourly sweep asks Shiprocket about return pickups with no news. The steps and emails: `RETURNS.md`.
