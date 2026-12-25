# CLAUDE.md: NORAVE Store

The official NORAVE online store for shoppers. Go API (`backend/`, :8100) plus Next.js website (`frontend/`, :3100). Read before any task:

1. `../CLAUDE.md` (root rules for every NORAVE project)
2. `../norave-workspace/CLAUDE.md` (brand facts and tokens) and `../norave-workspace/decisions/DECISIONS.md`
3. `../norave-workspace/08-strategy/tech/ARCHITECTURE.md` (the whole system) and `BLUEPRINT.md` (which step we are on)

## Stakes

This is a luxury brand's shop window and it takes real money. No experiments, no speculative refactors, no new library because it seems nicer. Every change is scoped to what was asked, verified, and any regression risk is said out loud before it is made.

## The golden rule: nothing hardcoded

The store renders content, it never contains content. Every product, price, image, headline, menu, link (social, Amazon, WhatsApp), policy text, SEO title and email comes from the API, which reads what Mission Control published. No product images or brand copy in `public/` or in components. The only allowed literals are UI micro copy that is part of a component's function (for example an "Add to bag" fallback label when content is missing) and must still be overridable from Mission Control. If you catch yourself typing a price, a product name or a URL to an outside site, stop.

## Commands

- From the root folder: `npm run store` starts backend and frontend together (ports 8100 and 3100, freed first).
- Backend, from `backend/`: `air` (hot reload), `go build ./...`, `go test ./...`, `golangci-lint run`, `govulncheck ./...`, `go run ./cmd/migrate up|down|status`, `sqlc generate`.
- Frontend, from `frontend/`: `npm run dev`, `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run e2e`.
- Local runs use the Neon development project `norave-dev` (branch `dev`) in `backend/.env`. Agents never point a local run at the production project `norave` or production keys.

## Layout

- `backend/cmd/{api,worker,migrate}`, `backend/internal/{config,httpapi,<domain>,platform}`, `backend/db/{migrations,queries}`. One domain per folder: `handler.go`, `service.go`, `repo.go` (sqlc), `types.go`, tests beside them.
- This repo owns DB schemas `commerce` and `analytics` only. It reads `catalog` and `content` (published views) and changes stock only through the stock functions. Never write a migration that touches a Mission Control schema.
- `frontend/src/app` (routes), `src/components/ui` (primitives), `src/components/shared` (reused blocks), `src/components/sections` (one renderer per Mission Control section type), `src/features/<domain>`, `src/lib/{api,env,format}`, `src/styles/tokens.css`.

## Backend rules

- **Router and chain:** chi. Order: request ID, logger, recover, security headers, CORS, body limit, timeout, rate limit, auth. Register every route on the main router so logging covers it.
- **SQL:** sqlc only. No string built SQL, ever. Every list query has an index behind its filter and sort, checked with `EXPLAIN` when added. Cursor pagination for shopper facing lists.
- **Validation:** every body and query param through `validator` tags plus service rules. Reject unknown JSON fields. 1 MB body limit.
- **Errors:** one envelope `{"error":{"code","message","fields","request_id"}}`, correct status codes (400, 401, 403, 404, 409, 422, 429, 500, 503). Never 200 with an error. Never leak internals; log them.
- **Money:** integer paise, never floats. Prices shown as ₹1,299. GST math in one package with tests.
- **Payments:** an order is paid only after Razorpay signature verification (webhook or server check). Idempotency key on order and payment creation. Stock reserved with row locks, released on failure or after 15 minutes.
- **Timeouts:** context deadline on every DB call and outside call (10s), retries with backoff, circuit breaker for Razorpay, Shiprocket, Resend. Graceful shutdown on SIGTERM.
- **Secrets:** read once into config. Integration keys come from `vault.store_secrets`, written by Mission Control and decrypted with `STORE_SECRETS_KEY` (in memory, cached briefly); the store never holds the Vault master key. `.env` values are local fallbacks only. Never log or return a secret.
- **Internal endpoints** (`/internal/v1/*`) accept only HMAC signed, timestamped requests from Mission Control (5 minute window, replay rejected).
- **Periodic work:** the store has no scheduler. Mission Control's worker sends a signed `store.hourly` notice once an hour and the API runs `internal/jobs/hourly.go` (best effort, under 4 seconds, always answers 200). Add any new hourly clean up there, safe to run twice; a step that needs longer belongs in Mission Control's worker instead.

## Logging (every change ships its logs, like it ships a commit message)

- `log/slog` only. Never `log.Printf` or `fmt.Printf`. Use `InfoContext`, `WarnContext`, `ErrorContext` with the request `ctx` so request ID and user follow.
- Dev output is the pretty terminal view: 12 hour time, coloured level, emoji per event kind, one plain sentence, details on an indented line, this service in its own colour. Production is JSON. Set by `LOG_FORMAT`.
- A good line reads like a sentence to a non developer: "Order NRV-1042 paid, ₹2,499 by UPI". Message is a fixed phrase, details go in fields (`order`, `amount_paise`, `duration_ms`). Names over raw IDs.
- Levels: ERROR someone must act, WARN handled problem or user mistake, INFO worth knowing, DEBUG noise.
- Already automatic, do not duplicate: every request, outside HTTP call, failed or slow query, panic, job run. New goroutines and jobs go through the logging job helpers.
- Never log secrets, tokens, request bodies, card data, OTP codes, full addresses or phone numbers.
- A new frequent event kind gets its own pretty layout and emoji, with a test.

## Frontend rules

- **Fully responsive, always.** Phone first. Every page and component works at 360, 390, 768, 1024, 1280 and 1536 px with no horizontal scroll, touch targets at least 44 px, images sized per breakpoint. Built in from the start, never "fixed later".
- **Themes:** only light and dark, from CSS variables in `styles/tokens.css`. Never hex or Tailwind palette colours in components, never `style={{}}` for colour or layout. Both themes checked for every change. One exception (owner, 8 Dec 2026): a value only Mission Control knows, such as a photo's focus point (`style={{ objectPosition: focus }}`), goes in `style`, because no class can hold it; say so in a one line comment beside it.
- **Look:** black and white, quietly luxurious, generous space, serif uppercase wordmark with wide tracking. Components pulled from shadcn, Bklit, motion.dev or animejs.com are restyled to tokens; nothing ships with a library's default look.
- **Motion:** animation in all things (owner rule, 2026-12-17, see the root `CLAUDE.md`): every interaction and state change animates. Motion (`motion/react`) first with shared tokens in one file (durations, easings); other motion libraries allowed where they fit better. Quick and quiet, never bouncy. Respect `prefers-reduced-motion`. No `motion.div` per item in lists of 10 or more (use CSS). `will-change` only while animating.
- **Loading:** every loading state is a skeleton that mirrors the real layout with varied widths `W = [55, 70, 48, 65, 58, 72]`, exported beside the view. Never a spinner or blank space.
- **Shared components first.** Search `components/` before building. If a pattern appears twice, extract it. Never a native `<select>`, `window.confirm()` or `alert()`.
- **Dropdowns:** every dropdown, now and later, is the shared Pixel Select style, the same in the store and Mission Control. Pick one lists use `components/shared/px-select.tsx`; action menus use `components/ui/dropdown-menu.tsx`; both use the pieces in `components/shared/dropdown/`. A button that grows into a panel uses `dropdown/expanding-popup.tsx`. Never build another dropdown.
- **Fonts:** defaults are Gelasio (`--font-display`) and Inter (`--font-body`); the owner may switch them in Mission Control from the bundled set (S6f), so components always use the two tokens, never a font name. Components brought in from 21st.dev, shadcn or elsewhere lose their own fonts, canvas text included.
- **Reading pages (owner rule, 2026-11-16):** every long reading page (privacy, terms, and later policies, guides or the story) uses the editorial setting in `src/styles/document.css` through the Document section: spaced labels after a short ink rule, numbered parts under a hairline, an italic lede in the display face, justified and hyphenated body from 640 px up, old style figures, lists marked with a short rule, a numbered contents list, a closing ornament. The fonts and sizes stay the theme's tokens. Reuse it, never restyle a reading page from scratch.
- **Text from Mission Control is Markdown:** every shopper facing text is stored as Markdown and shown through the one shared Markdown component (no raw HTML, links only to store paths or https). SEO title and description, alt text, link addresses, button labels, SKUs and prices stay plain text.
- **Animation:** Motion (`motion/react`) first, or another motion library where it fits better, never hand written CSS keyframes. Heavy content (WebGL, canvas) starts after the motion finishes.
- **Data:** server fetch parsed with Zod. TanStack Query for cart and account. One API client in `lib/api`.
- **Images:** `next/image` with real width and height, AVIF and WebP, `sizes` set, alt text from Mission Control.
- **SEO and accessibility:** metadata from the API, structured data, semantic HTML, labelled controls, visible focus, contrast AA in both themes.
- **Performance:** Lighthouse mobile 90 plus on home, collection and product pages. Server Components by default, client components only where needed.
- **Code:** TypeScript strict, no `any`. Never define a component inside another's body. `React.memo` list items. No file over 700 lines, plan a split past 500.
- **No location, ever (owner rule, 2026-11-12):** never write where NORAVE or its owner is based (Ludhiana, Patiala, Punjab, or India as a place) in code, copy, READMEs, banners, docs, commits or posts. It reads cheap for a luxury house. Write Amazon.in for the marketplace and IST for the time zone. Only where the exact word is needed to work: real handles and emails (@norave.india, norave.india@gmail.com), the GitHub organisation NORAVE-INDIA, official bodies (IP India, GS1 India), and country of origin on product data (a legal field).
- **No technical details on screen:** copy never shows pixel sizes, file sizes in KB or MB, formats or other internals (for example "Saved as 512 by 512 pixels"). Say only what the person needs, in plain words.
- **Copy:** no em dashes or double dashes on screen. Prices like ₹499. Times 12 hour with uppercase AM/PM.

## Testing

- Tests first for backend logic (`ecc:tdd-workflow`): table driven Go tests, integration tests against the local test database `norave_test` on this Mac, never the database localhost shows (since 24 Dec 2026; the command is in `backend/db/migrations/README.md`). Database tests create only `test-` named rows and remove them, except the few orders the order lifecycle test leaves behind (orders are never deleted). Never the production project `norave`.
- Frontend: Vitest and Testing Library for components, Playwright e2e in headed Chrome for flows (browse, cart, checkout in Razorpay test mode).
- Reproduce before patching: run the exact failing input through the real code path first. If it does not reproduce, say so.

## Simulate real users and regression test (after every step)

A step is not done until it has been used the way real people will use it, and everything built before it still works.

1. **Act out every kind of user** in the real browser through the real entry point, following `../qa/store/USER-JOURNEYS.md`. Shopper types: a first time visitor on a phone, a returning shopper with an account, someone on a slow 3G connection, someone using only a keyboard or a screen reader, and (from S9) a shopper whose payment fails.
2. **Each person does what they would really do,** including mistakes: wrong input, double clicks, back button, slow or lost connection, an expired session, a phone held sideways. Check what they see at every point is right and kind.
3. **Regression:** after the new journeys pass, run every journey already in `../qa/store/USER-JOURNEYS.md` from earlier steps (Playwright for the ones that are automated, by hand for the rest), plus all unit and e2e tests. Anything that used to work and now does not is fixed before the step is closed.
4. **Write it down:** add the new journeys to `../qa/store/USER-JOURNEYS.md` with the step that added them, and record the result of the run (date, what passed, what was fixed) in the run log at the bottom of that file.
5. **Local only, never committed:** browser test scripts (`frontend/e2e/`, `frontend/playwright.config.ts`), screenshots and QA notes stay on the Mac (gitignored, notes in the root `qa/` folder, which is not a repo). The repo only carries the product and its unit tests. Use Claude in Chrome too for checking navigation, animations and the user simulations by eye.

## QA like a user

A green build is not done. Open the real page through the real entry point, screenshot every state (rest, hover, focus, loading, empty, error) at all six widths in light and dark, and look at them. Measure claims (sizes, positions) instead of eyeballing. Check content is right (real names, not IDs) and nothing overlaps or runs off screen. Say exactly what was checked.

## Skills to use

Plan with `ecc:plan` and `ecc:blueprint`. Build with `ecc:golang-patterns`, `ecc:backend-patterns`, `ecc:api-design`, `ecc:postgres-patterns`, `ecc:database-migrations`, `ecc:frontend-design-direction`, `ui-ux-pro-max`, `impeccable`, `ecc:make-interfaces-feel-better`, `ecc:motion-patterns`, `ecc:seo`. Test with `ecc:tdd-workflow`, `ecc:golang-testing`, `ecc:react-testing`, `ecc:e2e-testing`, `ecc:browser-qa`. Review with `ecc:go-review`, `ecc:react-review`, `ecc:security-review`, `ecc:database-reviewer`. Close with `ecc:verification-loop`.

## Git and docs

- Work on `phases-v2` (it replaced `phases` on 2026-12-03, after the phase plans were revised); once a step is built and tested, merge it through `dev` into `stage` and test it there, then carry on to the next step; never `main` unless the owner says so, and never ask about it (owner rule, 2026-12-03, "Working on its own" in the root `CLAUDE.md`). A push to `phases-v2` or `dev` runs no pipeline, `stage` deploys staging, `main` is production. No force push, hard reset or branch deletion without asking.
- **Commit at once, push only when asked, checks alongside (owner rule, 2026-11-15):** commit the moment a change works, in small commits, then start `golangci-lint run`, `go test ./...` and the frontend `npm run lint`, `typecheck` and `test` in the background at the same time. Anything that fails is fixed as its own follow up commit. Nothing waits for a check before committing. Pushing `dev` runs nothing and is free. Merge `dev` into `stage` (`--no-ff`) only when the owner asks, then watch the GitHub "CI and staging deploy" run (`gh run watch`) in the background and fix anything it finds as a new commit on `dev`. Reason: the page builder work was pushed on 2026-11-14 without the lint ever being run locally, and staging deploys stopped for a day before anyone saw it; and the owner decides what reaches staging.
- **Check like GitHub before every release (owner rule, 2026-12-07):** before any merge into `stage`, run `scripts/check-like-ci.sh` and merge only when it ends with "All checks GitHub runs passed here." It runs exactly the CI steps (Go tests with `-race`, golangci-lint, govulncheck, the frontend typecheck, lint, tests and build) with the Go version in `backend/go.mod`, which is the one GitHub uses, not the Mac's newer Go. Reason: on 7 Dec 2026 a test passed on the Mac's Go 1.27 and failed on GitHub's Go 1.26, and releases kept failing once and passing after a fix. Never write a test that depends on compiler details (function names, inlining); test what the code does. When a step is added to `ci.yml`, add it to the script in the same commit.
- After every task give a one line commit message: `FEATURE:`, `ENHANCEMENT:`, `BUG:`, `REFACTOR:`, `STYLE:`, `CHORE:`. Written for users, plain words, no internal names, no em dashes. Never mention Claude or AI.
- `.env` and `.env.local` are gitignored; never print or commit them, back them up before any reset. Keep `.env.example` in step with every new setting.
- Scratch scripts and debug logging stay local and are removed when done.
- After a significant feature or a fix with non obvious context, ask whether to note it here (a rule) or in `docs/` (feature detail). Log final decisions in `../norave-workspace/decisions/DECISIONS.md`.
