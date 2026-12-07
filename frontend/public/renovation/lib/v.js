// Which version a page shows. v1: each design in its own fonts. v2: every design in the fonts the store and
// Mission Control use today (lib/v2.css). v3: v2 built for a large shop: designs 1 to 12 open as their shop twin
// (for example 1-atelier-shop.html) and the simple shops from 21 show more pieces to a row (lib/simple.css).
// v4: v3 with the store's turning 3D hat placed in every design (lib/v4.js). The choice is made with the v1 to v4
// buttons and kept on this device; ?v=2 in the address sets it too. A shop twin is v3 by itself, so a copied link to one opens as the shop.
(() => {
  const d = document.documentElement, q = new URLSearchParams(location.search).get("v"), ok = (x) => ["1", "2", "3", "4"].includes(x);
  const file = location.pathname.split("/").pop(), n = parseInt(file, 10) || 0, twin = file.includes("-shop."), TWINS = 12;
  const other = (v) => file.replace(/(-shop)?\.html$/, (v >= "3" ? "-shop" : "") + ".html");
  let v = ok(q) ? q : null;
  // Once the choice is kept, ?v= leaves the address, so going Back to this page later follows the newest choice, not an old link.
  try { if (v) { localStorage.setItem("rv", v); if (q) history.replaceState(null, "", location.pathname + location.hash); } else v = localStorage.getItem("rv"); } catch { /* storage blocked: the address alone decides */ }
  v = ok(v) ? v : "1";
  if (twin && v < "3") { v = "3"; try { localStorage.setItem("rv", v); } catch { /* the address still decides */ } }   // a copied link to a twin opens as the shop
  // Designs 1 to 12: v3 belongs to the twin, v1 and v2 to the design itself. A page opened in the wrong one moves over.
  if (n && n <= TWINS && twin !== (v >= "3")) { d.style.display = "none"; return location.replace(other(v) + location.search + location.hash); }
  d.dataset.rv = v;                         // the choice: 1, 2, 3 or 4
  d.dataset.v = v === "1" ? "1" : "2";      // the type that lib/v2.css reads: v3 is set in the store's fonts too
  d.dataset.p = n + (twin ? 100 : 0);       // the design's number, so v2 can size the headline face per design (a twin sets its own)
  // v3 preview of a full shop, ticked on the overview page: only the shop pages take it (lib/shared.js repeats the pieces).
  try { if (v >= "3" && (twin || n >= 21) && localStorage.getItem("rf") === "1") d.dataset.fill = "1"; } catch { /* no storage, no preview */ }
  // v4: the 3D hat. Its stylesheet and code load only here, so the other versions stay as light as they were.
  if (v === "4" && n) document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "lib/v4.css" }), Object.assign(document.createElement("script"), { type: "module", src: "lib/v4.js" }));
  window.setV = (x) => { try { localStorage.setItem("rv", x); } catch { /* nothing to keep it in */ } d.dataset.rv = x; d.dataset.v = x === "1" ? "1" : "2"; };
  // A page brought back by the Back button may still be in another version: load it again in the chosen one.
  addEventListener("pageshow", (e) => { try { const s = localStorage.getItem("rv"), now = ok(s) ? s : "1"; if (e.persisted && now !== d.dataset.rv) twin && now < "3" ? location.replace(other(now) + location.hash) : location.reload(); } catch { /* keep the page as it is */ } });
})();
