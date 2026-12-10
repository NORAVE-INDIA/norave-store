import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FrameWords } from "@/lib/frame-words";

import { Dock, litItem } from "./dock";

const at = vi.hoisted(() => ({ path: "/shop", search: "" }));
const bag = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: 0 } }), useBagUi: () => ({ setOpen: bag.open }) }));
// A plain link that stays on this page, so a tap's effect on the dock is all that is looked at.
vi.mock("next/link", () => ({
  default: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
      }}
    />
  ),
}));
vi.mock("../search/search-sheet", () => ({ SearchSheet: ({ label, className }: { label: string; className: string }) => <button type="button" aria-label={label} className={className} /> }));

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
    ["/products/classic-leather-belt", "", "Home"],
    ["/collections/belts", "offers=1", "Home"],
    ["/shop", "", "Home"],
    ["/pages/shipping", "", "Home"],
    ["/account", "", "Home"],
    ["/shop", "offers=1", "Offers"],
    ["/bag", "", "Bag, 0 pieces"],
    ["/search", "q=belt", "Search"],
  ])("on %s?%s lights %s and nothing else", (path, search, name) => {
    Object.assign(at, { path, search });
    render(<Dock words={words} />);
    const lit = [...screen.getByRole("navigation", { name: "Store" }).querySelectorAll(".text-background")];
    expect(lit.map((el) => el.getAttribute("aria-label"))).toEqual([name]);
  });

  it("names only a lit link the current page, never a button that opens a sheet", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    const { unmount } = render(<Dock words={words} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    unmount();
    Object.assign(at, { path: "/bag", search: "" });
    render(<Dock words={words} />);
    expect(screen.getByRole("button", { name: "Bag, 0 pieces" })).not.toHaveAttribute("aria-current");
  });

  it("moves the light at the tap, while the page open now stays the one named current", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    const { rerender } = render(<Dock words={words} />);
    fireEvent.click(screen.getByRole("link", { name: "Offers" }), { metaKey: true });
    expect(screen.getByRole("link", { name: "Home" })).toHaveClass("text-background");
    fireEvent.click(screen.getByRole("link", { name: "Offers" }));
    const nav = screen.getByRole("navigation", { name: "Store" });
    expect([...nav.querySelectorAll(".text-background")].map((el) => el.getAttribute("aria-label"))).toEqual(["Offers"]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    Object.assign(at, { path: "/shop", search: "offers=1" });
    rerender(<Dock words={words} />);
    expect(screen.getByRole("link", { name: "Offers" })).toHaveAttribute("aria-current", "page");
    expect([...nav.querySelectorAll(".text-background")].map((el) => el.getAttribute("aria-label"))).toEqual(["Offers"]);
  });

  it("lights nothing on the shop until the address's picks are read", () => {
    expect(litItem("/shop", null)).toBeNull();
    expect(litItem("/products/x", null)).toBe("home");
  });
});

describe("Dock, dragged along by a finger", () => {
  // Home, Search, Offers and the bag side by side, 56 wide with 4 between, the dock's top at 700.
  const lay = () => {
    const nav = screen.getByRole("navigation", { name: "Store" });
    const box = (left: number, width: number) => ({ left, width, top: 700, bottom: 760, right: left + width, height: 60 }) as DOMRect;
    nav.getBoundingClientRect = () => box(0, 248);
    [...nav.querySelectorAll<HTMLElement>(":scope > a, :scope > button")].forEach((el, i) => {
      el.getBoundingClientRect = () => box(6 + i * 60, 56);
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
    bag.open.mockClear();
    fireEvent.pointerDown(home, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: to.x, clientY: to.y });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: to.x, clientY: to.y });
    // The click the browser sends after the finger lifts, on where the press began.
    fireEvent.click(home);
    return followed;
  };

  it("opens what the finger is lifted on, and not where it was pressed", () => {
    const followed = drag({ x: 210, y: 730 });
    expect(bag.open).toHaveBeenCalledWith(true);
    expect(followed).not.toHaveBeenCalled();
  });

  it("lets go without choosing when the finger is lifted well above the dock", () => {
    const followed = drag({ x: 210, y: 600 });
    expect(bag.open).not.toHaveBeenCalled();
    expect(followed).not.toHaveBeenCalled();
  });

  it("keeps the lens under the finger, between items too, within the first and last, and settles it on lift", async () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    const lens = nav.querySelector(":scope > span[aria-hidden]") as HTMLElement;
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    // Halfway between Home (6 to 62) and Search (66 to 122): the lens is centred on the finger.
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 64, clientY: 730 });
    await waitFor(() => expect(lens.style.transform).toContain("36px"));
    // Past the bag's middle it stops at the bag.
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 245, clientY: 730 });
    await waitFor(() => expect(lens.style.transform).toContain("186px"));
    // Lifted between Offers and the bag, nearer the bag: it settles on the bag it opens.
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 190, clientY: 730 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 190, clientY: 730 });
    await waitFor(() => expect(lens.style.transform).toContain("186px"));
    expect(bag.open).toHaveBeenCalledWith(true);
  });

  it("chooses nothing when the page takes the gesture, and the next tap still works", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    bag.open.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.pointerCancel(nav, { pointerId: 1 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(bag.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Bag, 0 pieces" }));
    expect(bag.open).toHaveBeenCalledWith(true);
  });

  it("keeps the drag when the item first touched lets go of the finger to the dock", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    bag.open.mockClear();
    fireEvent.pointerDown(screen.getByRole("link", { name: "Home" }), { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.lostPointerCapture(screen.getByRole("link", { name: "Home" }), { pointerId: 1 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(bag.open).toHaveBeenCalledWith(true);
  });

  it("keeps the first finger's drag when a second finger lands on the dock", () => {
    Object.assign(at, { path: "/products/x", search: "" });
    render(<Dock words={words} />);
    const nav = lay();
    bag.open.mockClear();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0, clientX: 30, clientY: 730 });
    fireEvent.pointerMove(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    fireEvent.pointerDown(nav, { pointerId: 2, button: 0, clientX: 90, clientY: 730 });
    fireEvent.pointerUp(nav, { pointerId: 1, clientX: 210, clientY: 730 });
    expect(bag.open).toHaveBeenCalledWith(true);
  });

  it("never holds back a later key press after a drag let go above the dock", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    drag({ x: 210, y: 600 });
    now.mockReturnValue(3000);
    fireEvent.click(screen.getByRole("button", { name: "Bag, 0 pieces" }));
    expect(bag.open).toHaveBeenCalledWith(true);
    now.mockRestore();
  });

  it("keeps a tap with a small wobble a tap", () => {
    const followed = drag({ x: 34, y: 730 });
    expect(bag.open).not.toHaveBeenCalled();
    expect(followed).toHaveBeenCalledTimes(1);
  });
});
