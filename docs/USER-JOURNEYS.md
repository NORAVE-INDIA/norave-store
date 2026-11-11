# Store user journeys

Every step ends by acting out these people in a real browser, then running every earlier journey again (regression). New journeys are added with the step that brought them. Automated ones live in `frontend/e2e/`; run them with `npm run e2e` from `frontend/` while `npm run store` is running.

## Who uses the store

| Person | What they are like |
|---|---|
| First time visitor | On a phone (360 to 390 px), arrived from Instagram, has never heard of NORAVE |
| Returning visitor | Has picked a theme before, expects it to still be there |
| Desktop shopper | Laptop or large screen (1024 to 1536 px), browses slowly |
| Keyboard only user | No mouse, relies on Tab, Enter and Escape |
| Unlucky visitor | Arrives while the store is not published yet, or while the API is down, or follows a broken link |
| Shopper with an account | From S8 |
| Shopper whose payment fails | From S9a |

## Journeys

| # | Step | Person | Journey | How it is checked |
|---|---|---|---|---|
| J1 | S1 | First time visitor | Opens the home page and sees the brand, menu and opening line exactly as the API sends them | e2e `home shows exactly what the API sends` |
| J2 | S1 | First time visitor | Phone follows the device theme (light or dark) with no saved choice | e2e `theme follows the device` |
| J3 | S1 | Returning visitor | Picks Dark in the footer, reloads: the page is dark from the first paint, no flash. Picks Device: follows the phone again | e2e `a saved theme wins` |
| J4 | S1 | First time visitor (phone) | Opens the menu (44 px button), sees every menu item and the theme switch fully on screen, closes with Escape (focus returns to the button), opens again and taps a collection | e2e `phone menu` |
| J5 | S1 | Keyboard only user | First Tab shows "Skip to content" | e2e `keyboard user can skip to content` |
| J6 | S1 | Unlucky visitor | Follows a link to a page that does not exist: gets a 404 inside the normal header and footer, and a way home | e2e `unknown page shows the 404` |
| J7 | S1 | Desktop shopper and phone visitor | Home page at 360, 390, 768, 1024, 1280 and 1536 px in light and dark: no sideways scroll, screenshots reviewed | e2e `no sideways scroll and screenshot` (12 runs) |
| J8 | S1 | Unlucky visitor | Store not published yet: calm "Opening soon" page with the theme switch, no broken layout | e2e `states.spec.ts` with `E2E_STATES=unpublished` against the production build and the fake API |
| J9 | S1 | Unlucky visitor | API down: "The store is taking a short pause" with a Try again button and a reference; the outage is never cached or built into the page | e2e `states.spec.ts` with `E2E_STATES=unavailable`, plus `npm run build` with the API down |

### How to run J8 and J9

They need the production build pointed at a fake API, so they are skipped in the normal run. Start a fake API on port 8199 that answers `/v1/site` with 503 (down) or 404 `SITE_NOT_PUBLISHED`, then from `frontend/`:

```bash
API_URL_INTERNAL=http://127.0.0.1:8199 npm run build
API_URL_INTERNAL=http://127.0.0.1:8199 npx next start -p 3199
E2E_STATES=unavailable E2E_BASE_URL=http://localhost:3199 npx playwright test e2e/states.spec.ts
```

## Run log

| Date | Step | Result |
|---|---|---|
| 2026-11-12 | S1 | J1 to J9 pass (18 e2e plus 4 state checks, 8 unit tests, Go tests). Fixed during the run: announcement bar cut off on phones (now wraps), footer diamond not centred, theme switch in the phone menu running off screen at 360 px, build failing when the API is down during a build (outages now get a zero cache lifetime) |
