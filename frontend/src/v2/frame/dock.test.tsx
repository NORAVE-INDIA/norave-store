import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FrameWords } from "@/lib/frame-words";

import { Dock, litItem } from "./dock";

const at = vi.hoisted(() => ({ path: "/shop", search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: 0 } }), useBagUi: () => ({ setOpen: vi.fn() }) }));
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
    const lit = [...screen.getByRole("navigation", { name: "Store" }).querySelectorAll(".bg-foreground")];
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

  it("lights nothing on the shop until the address's picks are read", () => {
    expect(litItem("/shop", null)).toBeNull();
    expect(litItem("/products/x", null)).toBe("home");
  });
});
