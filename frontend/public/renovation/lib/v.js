// Which type version a page shows. v1: each design in its own fonts. v2: every design in the fonts the store and
// Mission Control use today (lib/v2.css). The choice is made with the v1 / v2 buttons and kept on this device;
// ?v=2 (or ?v=1) in the address sets it too, so a link can open straight in one version.
(() => {
  const d = document.documentElement, q = new URLSearchParams(location.search).get("v");
  let v = q === "1" || q === "2" ? q : null;
  // Once the choice is kept, ?v= leaves the address, so going Back to this page later follows the newest choice, not an old link.
  try { if (v) { localStorage.setItem("rv", v); history.replaceState(null, "", location.pathname + location.hash); } else v = localStorage.getItem("rv"); } catch { /* storage blocked: the address alone decides */ }
  d.dataset.v = v === "2" ? "2" : "1";
  d.dataset.p = parseInt(location.pathname.split("/").pop(), 10) || 0;   // the design's number, so v2 can size the headline face per design
  window.setV = (n) => { try { localStorage.setItem("rv", n); } catch { /* nothing to keep it in */ } d.dataset.v = n; };
  // A page brought back by the Back button may still be in the other version: load it again in the chosen one.
  addEventListener("pageshow", (e) => { try { if (e.persisted && (localStorage.getItem("rv") === "2" ? "2" : "1") !== d.dataset.v) location.reload(); } catch { /* keep the page as it is */ } });
})();
