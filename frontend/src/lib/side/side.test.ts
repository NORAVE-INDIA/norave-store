import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { acrossHref, askedSide, askSide, hisSide, pageSideScript, SIDE_KEY, sideOfAddress, sideScript, TEAM_SIDE_COOKIE, withSide, type WomenState } from "./side";
import * as tracker from "@/lib/analytics/track";

import { chooseSide, countSide, sayPageSide, settleSide, sideNow } from "./side-store";

const root = document.documentElement;
const clear = (name: string) => (document.cookie = `${name}=; Path=/; Max-Age=0`);
const side = () => root.getAttribute("data-side");

beforeEach(() => {
  [SIDE_KEY, TEAM_SIDE_COOKIE].forEach(clear);
  sessionStorage.clear();
  root.removeAttribute("data-side");
  root.removeAttribute("data-women");
});
afterEach(() => window.history.replaceState(null, "", "/"));

/** The script before paint and the store after it must always agree, so every case runs through both. */
function open(address: string, state: WomenState = "everyone") {
  window.history.replaceState(null, "", address);
  new Function(sideScript(state))();
  const first = [side(), root.hasAttribute("data-women")];
  root.removeAttribute("data-side");
  root.removeAttribute("data-women");
  const url = new URL(address, "https://store.example");
  settleSide(state, url.pathname, url.searchParams.get("for"));
  expect([side(), root.hasAttribute("data-women")], address).toEqual(first);
  return side();
}

describe("which side a page opens on", () => {
  it("its own address first, whatever was picked before", () => {
    document.cookie = `${SIDE_KEY}=women; Path=/`;
    for (const men of ["/", "/shop", "/journal", "/lookbook", "/search?for=men", "/collections/hats?for=men"]) expect(open(men), men).toBe("men");
    document.cookie = `${SIDE_KEY}=men; Path=/`;
    for (const her of ["/women", "/women/shop", "/women/lookbook", "/women/journal", "/search?q=belt&for=women", "/collections/hats?for=women"]) expect(open(her), her).toBe("women");
  });

  it("a page for either side stays on the side the shopper was on, this visit before the picked one", () => {
    expect(open("/bag")).toBe("men");
    open("/women");
    for (const either of ["/bag", "/checkout", "/products/ranch-hat", "/search?q=belt", "/pages/size-help", "/collections"]) expect(open(either), either).toBe("women");
    open("/shop");
    expect(open("/bag")).toBe("men");
    sessionStorage.clear();
    document.cookie = `${SIDE_KEY}=women; Path=/`;
    expect(open("/bag")).toBe("women");
  });

  it("a landing is remembered for the visit only, a tap on the switch for good", () => {
    open("/women");
    expect(document.cookie).not.toContain(SIDE_KEY);
    chooseSide("men", new DOMRect());
    expect(document.cookie).toContain(`${SIDE_KEY}=men`);
    expect(sideNow()).toBe("men");
  });

  it("quick taps while the colours open: none is lost, and the last one wins", async () => {
    // The browser takes its picture first and changes the page a moment later.
    const later: (() => void)[] = [];
    const skipTransition = vi.fn();
    const never = new Promise<void>(() => {});
    document.startViewTransition = ((change: () => void) => (later.push(change), { ready: never, finished: never, skipTransition })) as never;
    document.elementFromPoint = () => document.querySelector("#men span");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    document.body.innerHTML = '<a id="men"><span>Men</span></a>';
    const men = vi.fn(() => chooseSide("men", new DOMRect()));
    document.querySelector("#men")!.addEventListener("click", men);
    open("/");
    chooseSide("women", new DOMRect());
    // The page is a picture now, so the tap on Men reaches <html> alone.
    root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(men).toHaveBeenCalledOnce();
    later.forEach((change) => change());
    expect(sideNow()).toBe("men");
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    Reflect.deleteProperty(document, "startViewTransition");
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("odd words and lookalike addresses are nobody's side", () => {
    expect(sideOfAddress("/womens", null)).toBeNull();
    expect(sideOfAddress("/collections/hats", "kids")).toBeNull();
    expect(sideOfAddress("/bag", "women")).toBeNull(); // for= only counts where the page reads it
    expect(open("/bag?for=women")).toBe("men");
    document.cookie = `${SIDE_KEY}=<img>; Path=/`;
    expect(open("/bag")).toBe("men");
  });

  it("a women's piece opens in her colours however it is reached, and lets go when it is left", () => {
    open("/shop");
    window.history.replaceState(null, "", "/products/rosewater-boot");
    settleSide("everyone", "/products/rosewater-boot", null);
    expect(side()).toBe("men");
    const leave = sayPageSide("women");
    expect(side()).toBe("women");
    leave();
    settleSide("everyone", "/shop", null);
    expect(side()).toBe("men");
    new Function(pageSideScript("women"))();
    expect(side()).toBe("women");
  });

  it("closed, or open to the team only, a shopper sees no side at all", () => {
    document.cookie = `${SIDE_KEY}=women; Path=/`;
    expect(open("/bag", "team")).toBeNull();
    expect(root.hasAttribute("data-women")).toBe(false);
    new Function(pageSideScript("women"))();
    expect(side()).toBeNull();
    document.cookie = `${TEAM_SIDE_COOKIE}=1; Path=/`;
    expect(open("/women", "team")).toBe("women");
    settleSide("off", "/women", null); // closed while the page was open
    expect(side()).toBeNull();
  });

  it("counts a page by what it is, never by the choice kept in the browser", () => {
    const counted = vi.spyOn(tracker, "track").mockImplementation(() => {});
    document.cookie = "norave-side=women; Path=/";
    settleSide("everyone", "/bag", null);
    settleSide("everyone", "/products/ranch-belt", null); // for everyone, in her colours
    expect(sideNow()).toBe("women");
    expect(counted).not.toHaveBeenCalled();
    settleSide("everyone", "/shop", null);
    settleSide("everyone", "/collections/hats", "women");
    countSide("men");
    expect(counted.mock.calls).toEqual([["side", { side: "men" }], ["side", { side: "women" }], ["side", { side: "men" }]]);
    counted.mockClear();
    settleSide("off", "/shop", null); // one store again, so no page is anybody's side
    countSide("men");
    expect(counted).not.toHaveBeenCalled();
    counted.mockRestore();
  });

  it("works where the browser keeps nothing", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    document.cookie = `${SIDE_KEY}=women; Path=/`;
    expect(open("/bag")).toBe("women");
    get.mockRestore();
  });
});

describe("links that carry the side", () => {
  it("only on the pages that show either side, once", () => {
    expect(withSide("/collections/hats", "women")).toBe("/collections/hats?for=women");
    expect(withSide("/search?q=belt", "women")).toBe("/search?q=belt&for=women");
    expect(withSide("/search?for=men", "women")).toBe("/search?for=men");
    expect(withSide("/products/ranch-hat", "women")).toBe("/products/ranch-hat");
    expect(withSide("/collections/hats", null)).toBe("/collections/hats");
  });
});

describe("where the switch leads", () => {
  it.each([
    ["women", "/", "", "/women"],
    ["women", "/shop", "offers=1", "/women/shop"],
    ["women", "/journal", "", "/women/journal"],
    ["women", "/search", "q=belt&for=men", "/search?q=belt&for=women"],
    ["women", "/collections/hats", "", "/collections/hats?for=women"],
    ["women", "/products/ranch-hat", "", "/women"],
    ["women", "/women/lookbook", "", "/women/lookbook"],
    ["men", "/women", "", "/"],
    ["men", "/women/shop", "", "/shop"],
    ["men", "/women/journal", "", "/journal"],
    ["men", "/women/lookbook", "", "/lookbook"],
    ["women", "/lookbook", "", "/women/lookbook"],
    ["men", "/lookbook", "", "/lookbook"],
    ["men", "/collections/hats", "for=women", "/collections/hats?for=men"],
  ] as const)("to %s from %s?%s opens %s", (to, path, search, href) => {
    expect(acrossHref(to, path, search, ["/lookbook", "/women/lookbook", "/women/journal"])).toBe(href);
  });

  it("never leads to a Journal or a Lookbook with nothing on it yet", () => {
    expect(acrossHref("women", "/journal", "", [])).toBe("/women");
    expect(acrossHref("men", "/women/lookbook", "", ["/shop"])).toBe("/");
    expect(acrossHref("women", "/lookbook", "", ["/shop"])).toBe("/women");
  });
});

describe("which half the store asks for", () => {
  it("his own half only once hers is open to everyone", () => {
    expect(hisSide("off")).toBeUndefined();
    expect(hisSide("team")).toBeUndefined();
    expect(hisSide("everyone")).toBe("men");
  });

  it("for= counts only while her side is open, and only as men or women", () => {
    expect(askedSide("women", "everyone")).toBe("women");
    expect(askedSide(["women", "men"], "team")).toBe("women");
    expect(askedSide("women", "off")).toBeUndefined();
    expect(askedSide("women", undefined)).toBeUndefined();
    expect(askedSide("kids", "everyone")).toBeUndefined();
  });

  it("asks the store API for one half, or for everything", () => {
    expect(askSide("/v1/looks", "women")).toBe("/v1/looks?for=women");
    expect(askSide("/v1/shop?limit=1", "men")).toBe("/v1/shop?limit=1&for=men");
    expect(askSide("/v1/looks", undefined)).toBe("/v1/looks");
  });
});
