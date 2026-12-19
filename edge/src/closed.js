/**
 * The closed store (owner, 20 Dec 2026): with CLOSED = "on" every store page answers this quiet Opening soon page
 * from Cloudflare, needing neither the servers nor the database. It exists for a closed store while the database
 * cannot be reached, so Mission Control's own Opening soon setting cannot be switched. Once the database is back,
 * that setting is the way to close the store, and CLOSED goes back to "".
 */

const INSTAGRAM = "https://www.instagram.com/norave.india/";

// A solid ink diamond, like the lockup's.
const ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" transform="rotate(45 8 8)" fill="#000"/></svg>')}`;

export const CLOSED_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>NORAVÉ · Opening soon</title>
<meta name="description" content="Something is taking shape at NORAVÉ. The doors open soon.">
<link rel="icon" href="${ICON}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gelasio:ital@0;1&family=Inter:wght@400;500&display=swap">
<style>
:root { --ink: #000; --paper: #fff; --muted: #7a7a7a; --line: #e5e5e5; --ease: cubic-bezier(0.23, 1, 0.32, 1); }
@media (prefers-color-scheme: dark) { :root { --ink: #f5f5f5; --paper: #000; --muted: #8f8f8f; --line: #262626; } }
* { box-sizing: border-box; margin: 0; }
html { background: var(--paper); color: var(--ink); -webkit-font-smoothing: antialiased; }
body { min-height: 100svh; display: grid; place-items: center; padding: 3rem 1.5rem; font: 400 0.95rem/1.65 Inter, system-ui, sans-serif; }
main { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2.25rem; max-width: 34rem; }
.lockup { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; }
.mark { width: clamp(0.65rem, 1.4vw, 0.95rem); height: clamp(0.65rem, 1.4vw, 0.95rem); background: var(--ink); transform: rotate(45deg); }
h1 { font: 400 clamp(2.1rem, 9vw, 4.25rem)/1 Gelasio, Georgia, serif; text-transform: uppercase; letter-spacing: 0.42em; margin-inline-end: -0.42em; }
.label { display: flex; align-items: center; gap: 0.75rem; font-size: 0.68rem; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase; color: var(--muted); }
.label::before, .label::after { content: ""; width: 1.75rem; height: 1px; background: currentColor; }
.lede { font: italic 400 clamp(1.2rem, 4vw, 1.55rem)/1.4 Gelasio, Georgia, serif; max-width: 26ch; text-wrap: balance; }
.body { color: var(--muted); max-width: 36ch; text-wrap: balance; }
/* The Instagram chip, as in the store's footer: a round outline, the glyph, the words and a small arrow. */
.chip { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; padding: 0 1.1rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); color: var(--ink); font-size: 0.875rem; text-decoration: none; transition: border-color 200ms var(--ease), transform 160ms var(--ease); }
.chip svg { flex: none; }
.chip .arrow { transition: transform 200ms var(--ease); }
@media (hover: hover) { .chip:hover { border-color: color-mix(in srgb, var(--ink) 40%, transparent); } .chip:hover .arrow { transform: translate(2px, -2px); } }
.chip:active { transform: scale(0.97); }
.chip:focus-visible { outline: 1px solid var(--ink); outline-offset: 3px; }
/* Arrives quietly, one line after another; no movement when the visitor asks for less. */
.in { opacity: 1; transform: none; transition: opacity 900ms var(--ease), transform 900ms var(--ease); }
@starting-style { .in { opacity: 0; transform: translateY(8px); } }
.in:nth-child(2) { transition-delay: 120ms; } .in:nth-child(3) { transition-delay: 240ms; }
.in:nth-child(4) { transition-delay: 360ms; } .in:nth-child(5) { transition-delay: 480ms; }
@media (prefers-reduced-motion: reduce) { .in { transition: opacity 400ms ease; } @starting-style { .in { transform: none; } } }
</style>
</head>
<body>
<main>
<div class="lockup in"><span class="mark" aria-hidden="true"></span><h1>NORAVÉ</h1></div>
<p class="label in">Opening soon</p>
<p class="lede in">Something is taking shape.</p>
<p class="body in">Made slowly, in quiet, for those who notice. The first look arrives on Instagram.</p>
<a class="chip in" href="${INSTAGRAM}" target="_blank" rel="noopener noreferrer" aria-label="Follow on Instagram (opens in a new tab)"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Follow on Instagram<svg class="arrow" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg></a>
</main>
</body>
</html>`;

/** True when the store is closed at the edge. */
export function isClosed(env) {
  return env.CLOSED === "on";
}

/** The Opening soon page, never kept by browsers so the store opens the moment CLOSED is switched off. */
export function closedPage(request) {
  return new Response(request.method === "HEAD" ? null : CLOSED_HTML, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
    },
  });
}
