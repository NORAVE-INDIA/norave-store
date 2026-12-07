// v4: the store's turning 3D hat, set into every design's home page. One line per design says where it goes:
// the element it joins, on which side of it (as insertAdjacentHTML names them), and a class for its styling in
// lib/v4.css. The numbers are the page's data-p (lib/v.js): 101 to 112 are the shop twins of designs 1 to 12.
import "./hat.js";
const PLACE = {
  101: [".hero > div", "afterbegin"], 102: [".open > div", "afterbegin"], 103: [".intro > div", "afterbegin"], 104: [".show", "beforeend"],
  105: ["#pieces", "afterbegin"], 106: [".hero > div", "afterbegin"], 107: [".hero > div", "afterbegin"], 108: [".hero", "afterbegin", "mid"],
  109: [".under h1", "afterend"], 110: [".hero", "afterbegin", "mid"], 111: [".wall .in", "afterbegin", "mid"], 112: [".hero > div", "afterbegin"],
  13: [".hall > div", "afterbegin"], 14: [".hero h1", "afterbegin"], 15: [".hero > div", "afterbegin"], 16: [".say", "beforeend"],
  17: [".hero > div", "afterbegin"], 18: [".hero h1", "beforebegin", "mid"], 19: [".hero > div", "afterbegin"], 20: [".torn", "afterbegin"],
  21: [".hero .t", "afterbegin"], 22: [".find", "beforeend", "mid"], 23: [".hero .t", "afterbegin"], 24: [".banner .t", "afterbegin"],
  25: [".intro", "afterbegin"], 26: [".hello", "beforebegin"], 27: [".hero", "afterbegin", "mid"], 28: [".hero", "afterbegin", "mid"],
  29: [".intro > div", "afterbegin"], 30: [".hall > div", "afterbegin"],
};
const place = (root) => {
  const [sel, side, cls = ""] = PLACE[document.documentElement.dataset.p] || [], at = sel && root.querySelector(sel);
  if (!at || root.querySelector(".hat3d")) return;
  at.insertAdjacentHTML(side, `<div class="hat3d ${cls}"></div>`);
  N.keep(Hat.mount(root.querySelector(".hat3d")));
};
window.V4 = place;   // lib/shared.js calls it each time the home page is drawn again
if (document.body.dataset.view === "home") place(document.getElementById("app"));
