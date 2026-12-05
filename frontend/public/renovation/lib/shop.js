// The shop twins of designs 1 to 12 (v3). A twin gives its header, its card and its home page; the piece page,
// the wiring of search, categories and sorting (lib/simple.js) and the footer are the same in all of them.
window.Shop = {
  headline: () => N.esc(N.D.home.headline).replace(/(\S+)$/, "<em>$1</em>"),
  deal: () => (S.max ? `<p class="deal">${S.ic.tag} Up to ${S.max}% off selected pieces</p>` : ""),
  ctl: (title) => `<div class="ctl"><h2>${title} <small data-count></small></h2>${S.offers()}${S.sort()}</div>`,
  // The photograph of a card: it opens the piece, and carries the red saving tag when there is one.
  ph: (p, extra = "") => `<a class="ph" href="#/p/${p.slug}" tabindex="-1" aria-hidden="true">${N.img(p.images[0], 'loading="lazy"')}${extra}${S.badge(p)}</a>`,
  name: (p) => `<h3><a href="#/p/${p.slug}">${N.esc(p.name)}</a></h3>`,
  start: ({ head, card, home, piece = (p) => S.pd(p), after }) => N.start({
    home: (root) => { root.innerHTML = `${head()}${home()}${N.footer()}`; S.wire(root, card); after?.(root); },
    product: (root, p) => {
      root.innerHTML = `${head()}<main><div class="piece">${piece(p)}</div><section class="more"><h2>More pieces</h2><div class="grid">${N.others(p, 3).map(card).join("")}</div></section></main>${N.footer()}`;
      S.piece(root, p); after?.(root, p);
    },
  }),
};
