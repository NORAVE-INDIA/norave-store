// Shared helpers for the five renovation directions: the real data (data/data.js), prices, the lockup, the bag,
// a tiny router (#/ home, #/p/<slug> product) and the options bar. Each page brings its own look and motion.
(() => {
  const D = window.NORAVE;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Opening order: the hero hat first (the store takes this order from Mission Control); new pieces follow.
  const ORDER = ["ranch-felt-cowboy-hat", "midnight-western-ankle-boot", "prairie-felt-hat", "cognac-western-boot", "classic-leather-belt", "belt-and-wallet-gift-set", "wallet"];
  const rank = (p) => (ORDER.indexOf(p.slug) + 1 || 99);
  const real = [...D.products].sort((a, b) => rank(a) - rank(b));
  // v3 preview of a full shop (the tick box on the overview page): the real pieces repeated to 120, to see how a design holds a large catalogue.
  const products = document.documentElement.dataset.fill ? Array.from({ length: 120 }, (_, i) => real[i % real.length]) : real;
  const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const icon = {
    bag: svg('<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'),
    arrow: svg('<path d="M4 12h16"/><path d="m14 6 6 6-6 6"/>'),
    back: svg('<path d="M20 12H4"/><path d="m10 6-6 6 6 6"/>'),
    bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    check: svg('<path d="m5 12 5 5 9-10"/>'),
    close: svg('<path d="m6 6 12 12"/><path d="M18 6 6 18"/>'),
    plus: svg('<path d="M12 5v14"/><path d="M5 12h14"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
    moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>'),
    home: svg('<path d="m4 11 8-7 8 7"/><path d="M6 10v10h12V10"/>'),
    grid: svg('<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>'),
    look: svg('<rect x="5" y="3" width="14" height="18"/><path d="M5 15l4-4 4 4 2-2 4 4"/>'),
  };
  const rupee = (n) => "₹" + n.toLocaleString("en-IN");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const cleanups = [];

  const N = (window.N = {
    D, reduce, products, icon, rupee, esc,
    by: (slug) => products.find((p) => p.slug === slug),
    others: (p, n = 3) => products.filter((x) => x !== p).slice(0, n),
    cta: (p) => ({ ready: "Add to bag", preorder: "Reserve yours" })[p.state] ?? "Notify me",
    ctaIcon: (p) => (p.state === "notify" ? icon.bell : icon.bag),
    tag: (p) => (p.stock === "sold_out" ? "Sold out" : { ready: "Ready to ship", preorder: "Pre-order" }[p.state] ?? "Join the list"),
    price: (p) => `<span class="price">${rupee(p.price)}</span>${p.mrp ? ` <s>${rupee(p.mrp)}</s>` : ""}`,
    img: (i, attrs = "") => `<img src="${i.src}" alt="${esc(i.alt)}" width="${i.w}" height="${i.h}" ${attrs}>`,
    wordmark: () => `<a class="wm" href="#/" aria-label="${D.brand}, home"><i></i><b>${D.brand}</b><small>${esc(D.home.eyebrow)}</small></a>`,
    // Size chips: a size with pieces left says so; a sold out size cannot be picked.
    sizes: (p) => p.sizes.length < 2 ? "" : `<div class="sizes" role="radiogroup" aria-label="Size">${p.sizes.map((s, i) =>
      `<button class="press" role="radio" aria-checked="${i === 0}" ${s.stock === "sold_out" ? "disabled" : ""} data-size="${esc(s.size)}">${esc(s.size)}${s.left ? `<small>${s.left} left</small>` : ""}</button>`).join("")}</div>`,
    words: (text) => text.split(" ").map((w) => `<span class="w"><span>${esc(w)}</span></span>`).join(" "),
    // Ready made blocks for directions 6 to 9 (styled by the .kit rules in shared.css and each page's variables).
    shots: (p) => [...p.images, ...(p.hover && !p.images.some((i) => i.src === p.hover.src) ? [p.hover] : [])],
    header: () => `<header class="top"><nav class="lab"><a href="#/">Pieces</a>${D.nav.map((n) => `<a href="#/">${esc(n.label)}</a>`).join("")}</nav>${N.wordmark()}
      <div class="r lab"><button class="press" data-bag-open aria-label="Open your bag">${icon.bag}<span>Bag</span><span data-bag-count>${N.bag.length}</span></button></div></header>`,
    info: (p) => `<div class="kit" data-buy>
      <a class="back lab" href="#/">${icon.back} All pieces</a>
      <p class="lab tag">${N.tag(p)}</p><h1>${esc(p.name)}</h1><p class="pr">${N.price(p)}</p><p class="desc">${esc(p.description)}</p>
      ${N.sizes(p)}
      <button class="buy press lab" data-act="${p.slug}">${N.ctaIcon(p)} ${N.cta(p)}</button>
      <p class="facts">Free delivery on every order. One free size exchange.</p>
      ${p.details.length ? `<dl>${p.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join("")}</dl>` : ""}
      ${p.questions.map((q) => `<details><summary>${esc(q.question)} ${icon.plus}</summary><p>${esc(q.answer)}</p></details>`).join("")}</div>`,
    footer: () => `<footer class="kfoot"><div class="cols4"><p class="note">${esc(D.footer.note)}</p>
      ${D.footer.columns.map((c) => `<div><h4 class="lab">${esc(c.title)}</h4><ul>${c.links.map((l) => `<li><a href="#/">${esc(l.label)}</a></li>`).join("")}</ul></div>`).join("")}</div>
      <p class="big" aria-hidden="true">${D.brand}</p></footer>`,
    keep: (fn) => cleanups.push(fn),
    // Scroll linked motion: fn gets 0 to 1 as the target crosses the offsets. (The callback form, because Motion's
    // animation form hands over to the browser's view timeline, which ignores these offsets.)
    onScroll: (target, offset, fn) => cleanups.push(Motion.scroll(fn, { target, offset })),
    bag: [],
  });

  // Bag drawer and the main button (Add to bag, Reserve yours or Notify me).
  document.body.insertAdjacentHTML("beforeend", `<div class="bag-veil"></div>
    <aside class="bag" data-lenis-prevent role="dialog" aria-label="Your bag" aria-modal="true">
      <header><h2>Your bag</h2><button class="press" data-bag-close aria-label="Close the bag">${icon.close}</button></header>
      <div data-bag-body></div>
    </aside>`);
  const drawBag = () => {
    document.querySelectorAll("[data-bag-count]").forEach((el) => (el.textContent = N.bag.length));
    const total = N.bag.reduce((t, x) => t + x.p.price, 0);
    document.querySelector("[data-bag-body]").outerHTML = `<div data-bag-body style="display:contents">${N.bag.length
      ? `<ul>${N.bag.map((x, i) => `<li>${N.img(x.p.images[0])}<div><b>${esc(x.p.name)}</b><span>${x.size ? "Size " + esc(x.size) : ""}</span><br><button data-bag-remove="${i}">Remove</button></div><span>${rupee(x.p.price)}</span></li>`).join("")}</ul>
         <footer><p><span>Total</span><span>${rupee(total)}</span></p><small>Free delivery on every order</small><button class="press">Checkout ${icon.arrow}</button></footer>`
      : `<p class="empty">Your bag is empty.</p>`}</div>`;
  };
  const openBag = (open) => document.documentElement.classList.toggle("bag-open", open);
  drawBag();
  document.addEventListener("keydown", (e) => e.key === "Escape" && openBag(false));
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-bag-open],[data-bag-close],.bag-veil,[data-bag-remove],[data-act],.sizes button,[data-theme-toggle]");
    if (!t) return;
    if (t.matches("[data-bag-open]")) openBag(true);
    else if (t.matches("[data-bag-close],.bag-veil")) openBag(false);
    else if (t.matches("[data-bag-remove]")) { N.bag.splice(+t.dataset.bagRemove, 1); drawBag(); }
    else if (t.matches(".sizes button")) t.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", b === t));
    else if (t.matches("[data-theme-toggle]")) setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    else if (t.matches("[data-act]")) {
      const p = N.by(t.dataset.act);
      if (p.state === "notify") { t.innerHTML = `${icon.check} You are on the list`; t.disabled = true; return; }
      const size = t.closest("[data-buy]")?.querySelector('.sizes [aria-checked="true"]')?.dataset.size ?? (p.sizes.length === 1 ? null : p.sizes[0]?.size);
      N.bag.push({ p, size }); drawBag(); openBag(true);
    }
  });

  // Options bar: jump between the five directions, switch light and dark.
  const PAGES = [["1-atelier", "Atelier"], ["2-noir", "Noir"], ["3-index", "Index"], ["4-runway", "Runway"], ["5-reel", "Reel"], ["6-glass", "Glass"], ["7-porcelain", "Porcelain"], ["8-orbit", "Orbit"], ["9-kinetic", "Kinetic"], ["10-keynote", "Keynote"], ["11-chapters", "Chapters"],
    ["12-saddle", "Saddle"], ["13-vitrine", "Vitrine"], ["14-lens", "Lens"], ["15-clay", "Clay"], ["16-bento", "Bento"], ["17-brut", "Brut"], ["18-aurora", "Aurora"], ["19-sterling", "Sterling"], ["20-collage", "Collage"],
    ["21-counter", "Counter"], ["22-ledger", "Ledger"], ["23-maison", "Maison"], ["24-pocket", "Pocket"],
    ["25-aisle", "Aisle"], ["26-marine", "Marine"], ["27-pastel", "Pastel"], ["28-emerald", "Emerald"], ["29-spread", "Spread"], ["30-salon", "Salon"]];
  const here = location.pathname.split("/").pop().replace(/(-shop)?\.html$/, "");
  // v3: designs 1 to 12 open as their shop twin (lib/v.js). The file of design i in version v:
  const rv = document.documentElement.dataset.rv || "1", TWINS = 12, at = PAGES.findIndex(([f]) => f === here);
  const file = (i, v) => `${PAGES[i][0]}${v >= "3" && i < TWINS ? "-shop" : ""}.html`;
  const setTheme = (t) => {
    document.documentElement.dataset.theme = t;
    const b = document.querySelector("[data-theme-toggle]");
    if (b) b.innerHTML = t === "dark" ? icon.sun : icon.moon;
  };
  // The versions this design has: v3 where it changes something (the shop twins of 1 to 12, and the simple shops from 21). On 13 to 20 v3 looks like v2, so v2 stays lit.
  const VERS = [["1", "this design's own fonts"], ["2", "the store's fonts"], ...((at > -1 && at < TWINS) || at >= 20 ? [["3", "a shop built for a large catalogue"]] : []), ["4", "with the turning 3D hat"]];
  const lit = VERS.some(([v]) => v === rv) ? rv : "2";
  document.body.insertAdjacentHTML("beforeend", `<nav class="opts" aria-label="Design options">
    <a href="index.html" title="All options">◆</a>${PAGES.map(([f, name], i) => `${[11, 20, 24, 29].includes(i) ? "<i></i>" : ""}<a href="${file(i, rv)}" title="${name}" ${f === here ? 'aria-current="page"' : ""}>${i + 1}<span>${name}</span></a>`).join("")}
    <button data-theme-toggle aria-label="Switch light and dark"></button><span class="vt" role="group" aria-label="Version">${VERS.map(([v, t]) => `<button data-vt="${v}" title="${t}" aria-label="v${v}, ${t}" aria-pressed="${v === lit}">v${v}</button>`).join("")}</span></nav>`);
  setTheme(document.documentElement.dataset.theme || "light");
  // v1 / v2 / v3: the page loads again in that version, because several designs measure their layout once at the start.
  // The version also travels in the address, so the choice holds in a browser that blocks storage (lib/v.js tidies it away when storage works).
  document.querySelector(".vt").addEventListener("click", (e) => {
    const to = e.target.closest("[data-vt]")?.dataset.vt;
    if (!to || to === rv) return;   // the kept choice, not the lit button: on 13 to 20 in v3 the v2 button is lit and still switches the other designs back to v2
    window.setV?.(to); location.replace(`${file(at, to)}?v=${to}${location.hash}`);
  });
  document.querySelectorAll(".opts a").forEach((a) => (a.search = "?v=" + rv));
  // Twenty designs do not fit a phone: the bar scrolls sideways and opens on the design you are in.
  const bar = document.querySelector(".opts"), cur = bar.querySelector("[aria-current]");
  if (cur) bar.scrollLeft = cur.offsetLeft - bar.clientWidth / 2 + cur.clientWidth / 2;

  // Router: views.home(root) and views.product(root, piece). A view registers what to stop with N.keep().
  let homeY = 0;
  N.start = (views) => {
    const root = document.getElementById("app");
    let wasHome = true;
    const go = () => {
      const p = N.by((location.hash.match(/^#\/p\/(.+)$/) || [])[1]);
      if (wasHome) homeY = scrollY;
      const draw = () => {
        cleanups.splice(0).forEach((fn) => fn());
        root.innerHTML = "";
        document.body.dataset.view = p ? "product" : "home";
        p ? views.product(root, p) : (views.home(root), window.V4?.(root));   // v4 sets the 3D hat into the home page (lib/v4.js)
        N.lenis ? N.lenis.scrollTo(p ? 0 : homeY, { immediate: true, force: true }) : scrollTo(0, p ? 0 : homeY);
        wasHome = !p;
      };
      // A phone can skip the transition (its address bar moves the viewport); the page is still drawn, so that is not an error.
      document.startViewTransition && !reduce ? document.startViewTransition(draw).ready.catch(() => { }) : draw();
    };
    addEventListener("hashchange", go);
    const first = N.by((location.hash.match(/^#\/p\/(.+)$/) || [])[1]);
    document.body.dataset.view = first ? "product" : "home";
    first ? views.product(root, first) : views.home(root);
    wasHome = !first;
  };

  // Smooth wheel scrolling on computers (Lenis); phones keep their own scroll.
  N.smooth = () => {
    if (reduce || !window.Lenis || matchMedia("(pointer: coarse)").matches) return;
    const lenis = (N.lenis = new Lenis({ lerp: 0.11 }));
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  };
})();
