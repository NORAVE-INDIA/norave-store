import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FrameWords } from "@/lib/frame-words";

import { Dock, litItem } from "./dock";

const at = vi.hoisted(() => ({ path: "/shop", search: "" }));
// Where a dock link would have taken the shopper.
const go = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: 0 } }) }));
// A plain link that stays on this page, so a tap's effect on the dock is all that is looked at.
vi.mock("next/link", () => ({
  default: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(e) => {
        onClick?.(e);
        go(props.href);
        e.preventDefault();
      }}
    />
  ),
}));

const words = { dock_home: "Home", dock_offers: "Offers", dock_bag: "Bag", search_label: "Search", search_placeholder: "" } as FrameWords;

const offersAt = (path: string, search = "") => {
  Object.assign(at, { path, search });
  render(<Dock words={words} />);
  return screen.getByRole("link", { name: "Offers" });
};

describe("Dock, Offers", () => {
  it("is lit on the page it leads to", () => {
    expect(offersAt("/shop", "offers=1")).toHaveAttribute("aria-current", "page");
  });

  it("is not lit on the whole shop", () => {
    expect(offersAt("/shop")).not.toHaveAttribute("aria-current");
  });

  it("is not lit on a collection's offers, as it leads to the shop's", () => {
    expect(offersAt("/collections/belts", "offers=1")).not.toHaveAttribute("aria-current");
  });
});

describe("Dock, the one item lit", () => {
  it.each([
    ["/", "", "Home"],
    ["/shop", "offers=1", "Offers"],
    ["/bag", "", "Bag, 0 pieces"],
    ["/search", "q=belt", "Search"],
  ])("on %s?%s lights %s and nothing else", (path, search, name) => {
    Object.assign(at, { path, search });
    render(<Dock words={words} />);
    const lit = [...screen.getByRole("navigation", { name: "Store" }).querySelectorAll("[data-lit]")];
    expect(lit.map((el) => el.getAttribute("aria-label"))).toEqual([name]);
  });

  it.each([
    ["/products/classic-leather-belt", ""],
    ["/collections/belts", "offers=1"],
    ["/shop", ""],
    ["/pages/shipping", ""],
    ["/account", ""],
  ])("on %s?%s, a page the dock does not open, lights nothing", (path, search) => {
    Object.assign(at, { path, search });
    render(<Dock words={words} />);
    const nav = screen.getByRole("navigation", { name: "Store" });
    expect(nav.querySelectorAll("[data-lit], [aria-current=page]")).toHaveLength(0);
  });

  it.each([
    ["/", "Home"],
    ["/search", "Search"],
    ["/bag", "Bag, 0 pieces"],
  ])("names the link to %s the current page, and only that one", (path, name) => {
    Object.assign(at, { path, search: "" });
    render(<Dock words={words} />);
    const current = [...screen.getByRole("navigation", { name: "Store" }).querySelectorAll("[aria-current=page]")];
    expect(current.map((el) => el.getAttribute("aria-label"))).toEqual([name]);
  });

  it("opens Search and the bag as their own pages, never a sheet over the page", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute("href", "/search");
    expect(screen.getByRole("link", { name: "Bag, 0 pieces" })).toHaveAttribute("href", "/bag");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("moves the light at the tap, while the page open now stays the one named current", () => {
    Object.assign(at, { path: "/", search: "" });
    const { rerender } = render(<Dock words={words} />);
    fireEvent.click(screen.getByRole("link", { name: "Offers" }), { metaKey: true });
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("data-lit");
    fireEvent.click(screen.getByRole("link", { name: "Offers" }));
    const nav = screen.getByRole("navigation", { name: "Store" });
    expect([...nav.querySelectorAll("[data-lit]")].map((el) => el.getAttribute("aria-label"))).toEqual(["Offers"]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    Object.assign(at, { path: "/shop", search: "offers=1" });
    rerender(<Dock words={words} />);
    expect(screen.getByRole("link", { name: "Offers" })).toHaveAttribute("aria-current", "page");
    expect([...nav.querySelectorAll("[data-lit]")].map((el) => el.getAttribute("aria-label"))).toEqual(["Offers"]);
  });

  it("gives the light back to the page still open when the tapped page never opens", () => {
    Object.assign(at, { path: "/", search: "" });
    render(<Dock words={words} />);
    // The clock is held only from the tap, so the dock's own first effects have run as on a real page.
    // Timers only: a held performance clock would read as a drag's lift a moment ago.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(screen.getByRole("link", { name: "Offers" }));
      expect(screen.getByRole("link", { name: "Offers" })).toHaveAttribute("data-lit");
      act(() => vi.advanceTimersByTime(8000));
      expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("data-lit");
    } finally {
      vi.useRealTimers();
    }
  });

  it("lights nothing on the shop until the address's picks are read", () => {
    expect(litItem("/shop", null)).toBeNull();
    expect(litItem("/", null)).toBe("home");
  });
});

describe("Dock, dragged along by a finger", () => {
  // Home, Search, Offers and the bag side by side, 56 wide with 4 between, the dock's top at 700. As on a phone, the
  // open item is 56 wider and the dock stays centred, so it grows 28 to each side.
  const lay = () => {
    const nav = screen.getByRole("navigation", { name: "Store" });
    const box = (left: number, width: number) => ({ left, width, top: 700, bottom: 760, right: left + width, height: 60 }) as DOMRect;
    const links = [...nav.querySelectorAll<HTMLElement>(":scope > a")];
    const open = () => links.findIndex((el) => el.hasAttribute("data-lit"));
    nav.getBoundingClientRect = () => (open() < 0 ? box(0, 248) : box(-28, 304));
    links.forEach((el, i) => {
      el.getBoundingClientRect = () => box(6 + i * 60 + (open() < 0 ? 0 : i > open() ? 28 : -28), open() === i ? 112 : 56);
    });
    return nav;
  };
  const drag = (to: { x: number; y: number }) => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    const home = screen.getByRole("link", { name: "Home" });
    const followed = vi.fn((e: Event) => e.preventDefault());
    home.addEventListener("click", followed);
    go.mockClear();
    fireEvent.pointerDown(home, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: to.x, clientY: to.y });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: to.x, clientY: to.y });
    // The click the browser sends after the finger lifts, on where the press began.
    fireEvent.click(home);
    return followed;
  };

  it("opens what the finger is lifted on, and not where it was pressed", () => {
    const followed = drag({ x: 210, y: 730 });
    expect(go).toHaveBeenCalledWith("/bag");
    expect(followed).not.toHaveBeenCalled();
  });

  it("lets go without choosing when the finger is lifted well above the dock", () => {
    const followed = drag({ x: 210, y: 600 });
    expect(go).not.toHaveBeenCalledWith("/bag");
    expect(followed).not.toHaveBeenCalled();
  });

  it("opens the item under the finger as it slides, one at a time, and hands over to the page on lift", () => {
    Object.assign(at, { path: "/", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    const open = () => [...nav.querySelectorAll("[data-lit]")].map((el) => el.textContent);
    expect(open()).toEqual(["Home"]);
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    for (const [x, name] of [[80, "Home"], [100, "Search"], [160, "Offers"], [400, "Bag"], [130, "Offers"], [60, "Search"]] as const) {
      fireEvent.pointerMove(nav, { pointerId: 1, clientX: x, clientY: 730 });
      expect(open()).toEqual([name]);
    }
    // Well above the dock nothing is chosen, so the page still open is lit again.
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 100, clientY: 600 });
    expect(open()).toEqual(["Home"]);
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 230, clientY: 730 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 230, clientY: 730 });
    expect(go).toHaveBeenCalledWith("/bag");
    expect(open()).toEqual(["Bag"]);
  });

  it.each([
    ["Search", 122, "/search"],
    ["Offers", 182, "/shop?offers=1"],
    ["Bag, 0 pieces", 242, "/bag"],
  ])("a shaky tap on %s while Home is open opens it, not its neighbour", (name, middle, href) => {
    for (const wobble of [-10, 10]) {
      Object.assign(at, { path: "/", search: "" });
      const { unmount } = render(<Dock words={words} />);
      const nav = lay();
      go.mockClear();
      fireEvent.pointerDown(screen.getByRole("link", { name }), { pointerId: 1, button: 0, clientX: middle, clientY: 730 });
      fireEvent.pointerMove(nav, { pointerId: 1, clientX: middle + wobble, clientY: 730 });
      fireEvent.pointerUp(nav, { pointerId: 1, clientX: middle + wobble, clientY: 730 });
      expect(go.mock.calls).toEqual([[href]]);
      unmount();
    }
  });

  it("opens the item it lit when the dock grew under a still finger, on a page that lights nothing", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    go.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 150, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 188, clientY: 730 });
    expect(nav.querySelector("[data-lit]")).toHaveTextContent("Bag");
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 188, clientY: 730 });
    expect(go).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledWith("/bag");
  });

  it("chooses nothing when the page takes the gesture, and the next tap still works", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    go.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.pointerCancel(nav, { pointerId: 1 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(go).not.toHaveBeenCalledWith("/bag");
    fireEvent.click(screen.getByRole("link", { name: "Bag, 0 pieces" }));
    expect(go).toHaveBeenCalledWith("/bag");
  });

  it("keeps the drag when the item first touched lets go of the finger to the dock", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    go.mockClear();
    fireEvent.pointerDown(screen.getByRole("link", { name: "Home" }), { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.lostPointerCapture(screen.getByRole("link", { name: "Home" }), { pointerId: 1 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(go).toHaveBeenCalledWith("/bag");
  });

  it("a mouse pressed on the dock and let go elsewhere never drags on a later hover, and the next click opens what it clicks", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    go.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, pointerType: "mouse", buttons: 1, clientX: 30, clientY: 730 });
    // Let go off the dock: no lift reaches it. Back over it with no button held.
    fireEvent.pointerMove(nav, { pointerId: 1, pointerType: "mouse", buttons: 0, clientX: 210, clientY: 730 });
    expect(nav).toHaveAttribute("data-dragging", "false");
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, pointerType: "mouse", buttons: 1, clientX: 90, clientY: 730 });
    fireEvent.pointerUp(nav, { pointerId: 1, pointerType: "mouse", clientX: 90, clientY: 730 });
    fireEvent.click(screen.getByRole("link", { name: "Bag, 0 pieces" }));
    expect(go).toHaveBeenCalledWith("/bag");
  });

  it("keeps the first finger's drag when a second finger lands on the dock", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    go.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.pointerDown(nav, { pointerId: 2, button: 0, clientX: 90, clientY: 730 });
    // The second finger lifts or is cancelled first: the drag stays with the first.
    fireEvent.pointerUp(nav, { pointerId: 2, clientX: 90, clientY: 730 });
    fireEvent.pointerCancel(nav, { pointerId: 2 });
    expect(nav).toHaveAttribute("data-dragging", "true");
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(go).toHaveBeenCalledWith("/bag");
  });

  it("never holds back a later key press after a drag let go above the dock", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    drag({ x: 210, y: 600 });
    now.mockReturnValue(3000);
    fireEvent.click(screen.getByRole("link", { name: "Bag, 0 pieces" }));
    expect(go).toHaveBeenCalledWith("/bag");
    now.mockRestore();
  });

  it("keeps a tap with a small wobble a tap", () => {
    const followed = drag({ x: 34, y: 730 });
    expect(go).not.toHaveBeenCalledWith("/bag");
    expect(followed).toHaveBeenCalledTimes(1);
  });
});

describe("Dock, on the women's side", () => {
  const hers = (path: string, search = "") => {
    document.documentElement.setAttribute("data-women", "");
    document.documentElement.setAttribute("data-side", "women");
    Object.assign(at, { path, search });
    render(<Dock words={words} />);
    return screen.getByRole("navigation", { name: "Store" });
  };
  afterEach(() => ["data-women", "data-side"].forEach((a) => document.documentElement.removeAttribute(a)));

  it("every item stays on her side, and the bag is the one bag", () => {
    const links = [...hers("/bag").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/women", "/search?for=women", "/women/shop?offers=1", "/bag"]);
  });

  it.each([
    ["/women", "", ["Home"]],
    ["/women/shop", "offers=1", ["Offers"]],
    ["/women/shop", "", []],
    ["/women/lookbook", "", []],
    ["/search", "for=women", ["Search"]],
  ])("on %s?%s lights %j and nothing else", (path, search, names) => {
    const nav = hers(path, search);
    expect([...nav.querySelectorAll("[data-lit]")].map((el) => el.getAttribute("aria-label"))).toEqual(names);
    expect([...nav.querySelectorAll("[aria-current=page]")].map((el) => el.getAttribute("aria-label"))).toEqual(names);
  });

  it("on the men's side, once there are two, search keeps to his", () => {
    document.documentElement.setAttribute("data-women", "");
    document.documentElement.setAttribute("data-side", "men");
    Object.assign(at, { path: "/", search: "" });
    render(<Dock words={words} />);
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute("href", "/search?for=men");
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });
});
