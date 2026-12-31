/**
 * The closed store (owner, 20 Dec 2026): with CLOSED = "on" every store page answers this quiet page saying the doors open as the year turns
 * from Cloudflare, needing neither the servers nor the database. It exists for a closed store while the database
 * cannot be reached, so Mission Control's own Opening soon setting cannot be switched. Once the database is back,
 * that setting is the way to close the store, and CLOSED goes back to "".
 */

const INSTAGRAM = "https://www.instagram.com/norave.india/";
const SITE = "https://norave.in/";
const LOGO = `${SITE}apple-icon.png`;
const BRAND = "NORAVÉ";
const LINE = "The House of Western Couture";

/**
 * Typed in, since the database that holds Mission Control's brand settings is what this page stands in for. The same
 * names and line as the store's own home data (frontend lib/seo/json-ld.ts homeJsonLd and brandAlternates): change
 * both together (store docs/SEO.md).
 */
const HOME_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}#organization`,
      name: BRAND,
      alternateName: ["NORAVE", "Norave"],
      description: LINE,
      url: SITE,
      logo: LOGO,
      sameAs: [INSTAGRAM],
    },
    { "@type": "WebSite", "@id": `${SITE}#website`, name: BRAND, alternateName: ["NORAVE", "Norave"], url: SITE, publisher: { "@id": `${SITE}#organization` } },
  ],
}).replace(/</g, "\\u003c");

const DESCRIPTION = "A house of western couture, taking shape in quiet. The doors open as the year turns.";

/**
 * The head differs by address (R1, 24 Dec 2026): the home page stays listable in search under the name NORAVÉ, with
 * its brand data and a share picture, because Google drops a site whose every page says noindex; every other address
 * says noindex until the doors open.
 */
function headFor(home) {
  if (!home) return `<meta name="robots" content="noindex">
<title>${BRAND} · The doors open as the year turns</title>
<meta name="description" content="${DESCRIPTION}">`;
  const title = `${BRAND} · ${LINE}`;
  return `<title>${title}</title>
<meta name="description" content="${DESCRIPTION}">
<link rel="canonical" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${DESCRIPTION}">
<meta property="og:url" content="${SITE}">
<meta property="og:image" content="${LOGO}">
<meta name="twitter:card" content="summary">
<script type="application/ld+json">${HOME_DATA}</script>`;
}

// A solid ink diamond, like the lockup's.
const ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" transform="rotate(45 8 8)" fill="#000"/></svg>')}`;

const closedHtml = (home) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
${headFor(home)}
<link rel="icon" href="${ICON}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gelasio:ital@0;1&family=Inter:wght@400;500&display=swap">
<style>
/* The store's own colours (styles/tokens.css), so the door matches the house behind it. */
:root { --ink: #111111; --paper: #ffffff; --muted: #6b6b6b; --line: #e5e5e5; --ease: cubic-bezier(0.23, 1, 0.32, 1); }
@media (prefers-color-scheme: dark) { :root { --ink: #f2f2f2; --paper: #0a0a0a; --muted: #a3a3a3; --line: #262626; } }
* { box-sizing: border-box; margin: 0; }
html { background: var(--paper); color: var(--ink); -webkit-font-smoothing: antialiased; }
::selection { background: var(--ink); color: var(--paper); }
body { min-height: 100svh; display: grid; place-items: center; padding: 3rem 1.5rem; font: 400 0.95rem/1.65 Inter, system-ui, sans-serif; }
main { display: flex; flex-direction: column; align-items: center; text-align: center; max-width: 34rem; }
.lockup { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; }
.mark { width: clamp(0.65rem, 1.4vw, 0.95rem); height: clamp(0.65rem, 1.4vw, 0.95rem); background: var(--ink); transform: rotate(45deg); }
h1 { font: 400 clamp(2.1rem, 9vw, 4.25rem)/1 Gelasio, Georgia, serif; text-transform: uppercase; letter-spacing: 0.42em; margin-inline-end: -0.42em; }
.estd { font-size: 0.62rem; font-weight: 500; letter-spacing: 0.32em; margin-inline-end: -0.32em; text-transform: uppercase; color: var(--muted); }
.rule { width: 2.5rem; height: 1px; background: var(--line); margin: 2.75rem 0 2.5rem; }
h2 { font: italic 400 clamp(1.45rem, 5vw, 2rem)/1.3 Gelasio, Georgia, serif; max-width: 20ch; text-wrap: balance; }
.body { margin-top: 1.1rem; color: var(--muted); max-width: 34ch; text-wrap: balance; }
/* The Instagram chip, as in the store's footer: a round outline, the glyph, the words and a small arrow. */
.chip { margin-top: 2.25rem; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; padding: 0 1.1rem; border: 1px solid var(--line); border-radius: 999px; background: var(--paper); color: var(--ink); font-size: 0.875rem; text-decoration: none; transition: border-color 200ms var(--ease), transform 160ms var(--ease); }
.chip svg { flex: none; }
.chip .arrow { transition: transform 200ms var(--ease); }
@media (hover: hover) { .chip:hover { border-color: color-mix(in srgb, var(--ink) 40%, transparent); } .chip:hover .arrow { transform: translate(2px, -2px); } }
.chip:active { transform: scale(0.97); }
.chip:focus-visible { outline: 1px solid var(--ink); outline-offset: 3px; }
/* One arrival: the lockup comes into focus, then the words settle in after it. */
.lockup { opacity: 1; filter: none; transform: none; transition: opacity 1400ms var(--ease), filter 1400ms var(--ease), transform 1400ms var(--ease); }
@starting-style { .lockup { opacity: 0; filter: blur(10px); transform: scale(0.985); } }
.after { opacity: 1; transition: opacity 1000ms var(--ease) 700ms; }
@starting-style { .after { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .lockup { transition: opacity 400ms ease; } @starting-style { .lockup { filter: none; transform: none; } } .after { transition: opacity 400ms ease; } }
</style>
</head>
<body>
<main>
<div class="lockup"><span class="mark" aria-hidden="true"></span><h1>NORAVÉ</h1><p class="estd">Estd 2026</p></div>
<span class="rule after" aria-hidden="true"></span>
<h2 class="after">The doors open as the year turns.</h2>
<p class="body after">A house of western couture, taking shape in quiet. The first glimpses arrive on Instagram, before the doors do.</p>
<a class="chip after" href="${INSTAGRAM}" target="_blank" rel="noopener noreferrer" aria-label="Follow on Instagram (opens in a new tab)"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Follow on Instagram<svg class="arrow" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg></a>
</main>
</body>
</html>`;

/** True when the store is closed at the edge. */
export function isClosed(env) {
  return env.CLOSED === "on";
}

/** Files the website serves without the database, so they pass through while closed: the robots rules keep living in one place (robots.ts). */
const PASS_THROUGH = ["/robots.txt", "/indexnow.txt", "/apple-icon.png", "/icon.svg", "/favicon.ico"];

/** True for an address that still reaches the website while the store is closed. */
export function passesWhileClosed(pathname) {
  return PASS_THROUGH.includes(pathname);
}

/** The store's own sitemap needs the database, so while closed the edge lists the one page search engines may keep. */
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}</loc></url></urlset>`;

/** The Opening soon page (and the closed sitemap), never kept by browsers so the store opens the moment CLOSED is switched off. */
export function closedPage(request) {
  const { pathname } = new URL(request.url);
  const head = request.method === "HEAD";
  if (pathname === "/sitemap.xml") {
    return new Response(head ? null : SITEMAP, { status: 200, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store" } });
  }
  const home = pathname === "/";
  return new Response(head ? null : closedHtml(home), {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      ...(home ? {} : { "x-robots-tag": "noindex" }),
    },
  });
}
