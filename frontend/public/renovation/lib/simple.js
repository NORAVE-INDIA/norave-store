// Simple UI group (designs 21 on): the working parts of a familiar shop page, shared by every simple design.
// Search, categories, sorting, the saving worked out from the real price and MRP, the stock line and the piece page.
// Each page brings only its own look and layout. Nothing here is invented: no ratings, no reviews, no delivery dates.
(() => {
  const { products, esc, rupee, icon } = N;
  const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ic = {
    search: svg('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'),
    truck: svg('<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>'),
    swap: svg('<path d="M4 8h14"/><path d="m15 5 3 3-3 3"/><path d="M20 16H6"/><path d="m9 13-3 3 3 3"/>'),
    undo: svg('<path d="M4 9h10a5 5 0 0 1 0 10H8"/><path d="m8 5-4 4 4 4"/>'),
    tag: svg('<path d="M4 4h8l8 8-8 8-8-8V4Z"/><circle cx="8.5" cy="8.5" r="1.2"/>'),
    chev: svg('<path d="m9 6 6 6-6 6"/>'),
  };
  // shortcut: the category is read from the piece's name, because the snapshot has no category field. The real store takes it from Mission Control.
  const cat = (p) => (/gift/i.test(p.name) ? "Gift sets" : /hat/i.test(p.name) ? "Hats" : /boot/i.test(p.name) ? "Boots" : /belt/i.test(p.name) ? "Belts" : /wallet/i.test(p.name) ? "Wallets" : "More");
  const off = (p) => (p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);
  console.assert(off({ price: 1499, mrp: 1999 }) === 25 && off({ price: 5, mrp: null }) === 0 && cat({ name: "Belt and Wallet Gift Set" }) === "Gift sets", "simple.js self check");
  const cats = [{ name: "All", n: products.length, p: products[0] }, ...["Hats", "Boots", "Belts", "Wallets", "Gift sets", "More"].map((name) => { const l = products.filter((p) => cat(p) === name); return { name, n: l.length, p: l[0] }; }).filter((c) => c.n)];
  const st = { q: "", cat: "All", sort: "featured", offers: false };   // kept while you move between the pieces and the list
  const SORTS = { featured: ["Featured"], low: ["Price, low to high", (a, b) => a.price - b.price], high: ["Price, high to low", (a, b) => b.price - a.price], save: ["Biggest saving", (a, b) => off(b) - off(a)] };
  const list = () => {
    const q = st.q.trim().toLowerCase();
    const l = products.filter((p) => (st.cat === "All" || cat(p) === st.cat) && (!st.offers || off(p)) && (!q || `${p.name} ${p.description} ${cat(p)}`.toLowerCase().includes(q)));
    return SORTS[st.sort][1] ? [...l].sort(SORTS[st.sort][1]) : l;
  };
  const stock = (p) => {
    if (p.stock === "sold_out") return ["Sold out", "mute"];
    if (p.state === "ready") { const one = p.sizes.length === 1 && p.sizes[0].left; return one ? [`Only ${one} left`, "low"] : ["Ready to ship", "ok"]; }
    return p.state === "preorder" ? ["Pre-order", "wait"] : ["Join the list", "mute"];
  };

  const S = (window.S = {
    ic, cat, off, cats, st, list,
    max: Math.max(0, ...products.map(off)),
    deals: [...new Set(products)].filter(off).sort((a, b) => off(b) - off(a)).slice(0, 12),   // the twelve largest savings: an offers row stays a row in a large shop
    promises: [[ic.truck, "Free delivery on every order"], [ic.swap, "One free size exchange"], [ic.undo, "Refundable until dispatch"]],
    status: (p) => { const [t, tone] = stock(p); return `<span class="st" data-tone="${tone}">${t}</span>`; },
    badge: (p) => (off(p) ? `<span class="off">${off(p)}% off</span>` : ""),
    price: (p, big) => `<p class="pb${big ? " big" : ""}"><span class="now">${rupee(p.price)}</span>${off(p) ? `<s>${rupee(p.mrp)}</s><span class="pct">${off(p)}% off</span>` : ""}</p>`,
    save: (p) => (off(p) ? `<p class="save">${ic.tag} You save ${rupee(p.mrp - p.price)}</p>` : ""),
    search: (ph = "Search hats, boots, belts") => `<form class="field" data-search role="search">${ic.search}<input data-q type="search" enterkeyhint="search" placeholder="${ph}" aria-label="Search the store" value="${esc(st.q)}"></form>`,
    catLinks: (inner = (c) => c.name) => cats.map((c) => `<a href="#/" data-cat="${c.name}">${inner(c)}</a>`).join(""),
    sort: () => `<label class="sortl"><span>Sort</span><select data-sort aria-label="Sort the pieces">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join("")}</select></label>`,
    offers: () => `<label class="chk"><input type="checkbox" data-offers> Offers only</label>`,
    bagBtn: () => `<button class="bagb press" data-bag-open aria-label="Open your bag">${icon.bag}<span>Bag</span><b data-bag-count>${N.bag.length}</b></button>`,
    add: (p) => `<button class="add press" data-act="${p.slug}">${N.ctaIcon(p)} ${N.cta(p)}</button>`,
    crumbs: (p) => `<nav class="crumbs" aria-label="Breadcrumb"><a href="#/" data-cat="All">Home</a>${ic.chev}<a href="#/" data-cat="${cat(p)}">${cat(p)}</a>${ic.chev}<span>${esc(p.name)}</span></nav>`,
    sizes: (p) => (p.sizes.length < 2 ? "" : `<p class="slab">Size</p>${N.sizes(p)}`),
    buy: (p) => `<button class="buy press" data-act="${p.slug}">${N.ctaIcon(p)} ${N.cta(p)}</button>`,
    prom: () => `<ul class="prom">${S.promises.map(([i, t]) => `<li>${i} ${t}</li>`).join("")}</ul>`,
    facts: (p) => (p.details.length ? `<dl>${p.details.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join("")}</dl>` : ""),
    asks: (p) => p.questions.map((q) => `<details><summary>${esc(q.question)} ${icon.plus}</summary><p>${esc(q.answer)}</p></details>`).join(""),
    thumbs: (p) => { const s = N.shots(p); return s.length > 1 ? `<div class="thumbs" data-thumbs>${s.map((x, i) => `<button aria-pressed="${!i}" aria-label="Photo ${i + 1}" data-shot="${i}">${N.img(x)}</button>`).join("")}</div>` : ""; },
    // The standard piece page section: photos on one side, everything needed to buy on the other.
    pd: (p, top = "") => `<section class="pd" data-buy>${S.crumbs(p)}<div class="gal"><div data-main>${N.img(N.shots(p)[0])}</div>${S.thumbs(p)}</div>
      <div class="kit s">${top}${S.status(p)}<h1>${esc(p.name)}</h1>${S.price(p, true)}${S.save(p)}<p class="desc">${esc(p.description)}</p>${S.sizes(p)}${S.buy(p)}${S.prom()}${S.facts(p)}${S.asks(p)}</div>${S.sbar(p)}</section>`,
    sbar: (p) => `<div class="sbar"><div><b>${esc(p.name)}</b>${S.price(p)}</div>${S.buy(p)}</div>`,

    // Wires a view. With a card function it is the list page: search, category, offers and sort redraw the grid at once.
    // Without one (a piece page) a search or a category takes you back to the list with that choice kept.
    wire: (root, card) => {
      const ac = new AbortController(), o = { signal: ac.signal };
      N.keep(() => ac.abort());
      const grid = root.querySelector("[data-grid]");
      const PAGE = 24; let shown = PAGE;   // a long list opens with this many pieces; "Show more" adds the next ones
      const draw = (more) => {
        shown = more ? shown + PAGE : PAGE;
        root.querySelectorAll("[data-cat]:not(.crumbs *)").forEach((a) => (a.dataset.cat === st.cat ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
        root.querySelectorAll("[data-sort]").forEach((s) => (s.value = st.sort));
        root.querySelectorAll("[data-offers]").forEach((c) => (c.checked = st.offers));
        if (!grid) return;
        const l = list();
        grid.innerHTML = l.length ? l.slice(0, shown).map(card).join("") + (l.length > shown ? `<div class="morep"><button class="press" data-more>${icon.plus} Show more pieces</button><small>Showing ${shown} of ${l.length}</small></div>` : "") : `<div class="none"><p>No pieces match.</p><button class="press" data-clear>${icon.close} Show all pieces</button></div>`;
        root.querySelectorAll("[data-count]").forEach((el) => (el.textContent = `${l.length} ${l.length === 1 ? "piece" : "pieces"}`));
      };
      root.addEventListener("input", (e) => {
        const t = e.target;
        if (t.matches("[data-q]")) st.q = t.value; else if (t.matches("[data-sort]")) st.sort = t.value; else if (t.matches("[data-offers]")) st.offers = t.checked; else return;
        draw();
      }, o);
      root.addEventListener("submit", (e) => {
        if (!e.target.matches("[data-search]")) return;
        e.preventDefault();
        if (grid) grid.scrollIntoView({ behavior: N.reduce ? "auto" : "smooth" }); else location.hash = "#/";
      }, o);
      root.addEventListener("click", (e) => {
        const c = e.target.closest("[data-cat],[data-clear],[data-down],[data-more]");
        if (!c) return;
        if (c.matches("[data-more]")) { draw(true); return grid.children[shown - PAGE]?.querySelector("a[href]:not([tabindex])")?.focus({ preventScroll: true }); }   // the button is gone after the redraw: the keyboard carries on at the first new piece
        if (c.dataset.cat) st.cat = c.dataset.cat;
        else if (c.matches("[data-clear]")) { Object.assign(st, { q: "", cat: "All", offers: false }); root.querySelectorAll("[data-q]").forEach((i) => (i.value = "")); }
        if (!grid) return;
        e.preventDefault(); draw();
        if (c.matches("[data-down]")) grid.scrollIntoView({ behavior: N.reduce ? "auto" : "smooth" });
      }, o);
      draw();
    },
    // A piece page: the small photos change the large one, and on a phone the buy bar appears once the button has gone up.
    piece: (root, p) => {
      S.wire(root);
      const shots = N.shots(p), main = root.querySelector("[data-main] img");
      root.querySelector("[data-thumbs]")?.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        const s = shots[+b.dataset.shot];
        b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
        main.src = s.src; main.alt = s.alt;
      });
      const bar = root.querySelector(".sbar"), btn = root.querySelector(".kit .buy");
      if (!bar || !btn) return;
      const io = new IntersectionObserver(([e]) => bar.classList.toggle("on", !e.isIntersecting && e.boundingClientRect.top < 0));
      io.observe(btn); N.keep(() => io.disconnect());
    },
  });
})();
