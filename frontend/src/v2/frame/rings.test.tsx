import { fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CategoryRings, onBrowsingPage } from "./rings";

let path = "/";
let query = "";
vi.mock("next/navigation", () => ({ usePathname: () => path, useSearchParams: () => new URLSearchParams(query) }));
// The page the tap opens never arrives here; what matters is the light, at the tap.
vi.mock("next/link", async (load) => ({
  ...(await load<typeof import("next/link")>()),
  default: ({ href, ...props }: React.ComponentProps<"a">) => <a href={href} {...props} />,
  useLinkStatus: () => ({ pending: false }),
}));

beforeEach(() => {
  path = "/";
  query = "";
});

const COVER = { alt: "Hats on a bench", width: 800, height: 1000, sources: [{ width: 800, src: "https://cdn.example/hats.webp" }] };
const HATS = { slug: "hats", name: "Cowboy hats", cover: COVER };
const BELTS = { slug: "belts", name: "Leather belts", cover: null };

describe("the collection rings show on the browsing pages only", () => {
  it.each([
    ["/", false],
    ["/shop", true],
    ["/shop/", true],
    ["/collections", true],
    ["/collections/hats", true],
    ["/women/shop", true],
    ["/women", false],
    ["/women/lookbook", false],
    ["/products/ranch-hat", false],
    ["/shopping", false],
    ["/checkout", false],
    ["/account", false],
    ["/search", false],
  ])("%s → %s", (p, shown) => {
    expect(onBrowsingPage(p)).toBe(shown);
  });
});

describe("CategoryRings", () => {
  it("draws All, then each collection in Mission Control's order, and marks the one the shopper is in", () => {
    path = "/collections/hats";
    render(<CategoryRings collections={[HATS, BELTS]} />);
    const links = screen.getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["All", "/shop"],
      ["Cowboy hats", "/collections/hats"],
      ["Leather belts", "/collections/belts"],
    ]);
    expect(screen.getByRole("link", { name: "Cowboy hats" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("marks no ring on Deals, which is not any one collection", () => {
    path = "/shop";
    query = "offers=1";
    render(<CategoryRings collections={[HATS]} />);
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
  });

  it("shows nothing when there are no collections, or away from the browsing pages", () => {
    path = "/";
    const { container, rerender } = render(<CategoryRings collections={[]} />);
    expect(container).toBeEmptyDOMElement();
    path = "/products/ranch-hat";
    rerender(<CategoryRings collections={[HATS]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("moves the light to the ring tapped at once, before its page opens, and a page put away forgets it", () => {
    path = "/shop";
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <CategoryRings collections={[HATS, BELTS]} />
      </Activity>
    );
    const { rerender } = render(page("visible"));
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("data-lit");
    fireEvent.click(screen.getByRole("link", { name: "Leather belts" }));
    expect(screen.getByRole("link", { name: "Leather belts" })).toHaveAttribute("data-lit");
    expect(screen.getByRole("link", { name: "All" })).not.toHaveAttribute("data-lit");
    // Still the page open, for screen readers, until the new one arrives.
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    // The browser keeps the page to come back to: shown again, it lights the page it is, not the tap that left it.
    rerender(page("hidden"));
    rerender(page("visible"));
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("data-lit");
  });

  it("leaves the light where it is for a tap that opens a new tab", () => {
    path = "/shop";
    render(<CategoryRings collections={[HATS, BELTS]} />);
    fireEvent.click(screen.getByRole("link", { name: "Leather belts" }), { metaKey: true });
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("data-lit");
  });
});

describe("the rings by side", () => {
  const sides = { men: [HATS, BELTS], women: [HATS] };
  const shown = () => screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);

  it("on her shop, All is her shop and every ring stays on her side", () => {
    path = "/women/shop";
    render(<CategoryRings collections={[HATS, BELTS]} sides={sides} />);
    expect(shown()).toEqual([["All", "/women/shop"], ["Cowboy hats", "/collections/hats?for=women"]]);
    expect(screen.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
  });

  it("on a collection the address says whose rings they are", () => {
    path = "/collections/hats";
    query = "for=women";
    render(<CategoryRings collections={[HATS, BELTS]} sides={sides} />);
    expect(shown()).toEqual([["All", "/women/shop"], ["Cowboy hats", "/collections/hats?for=women"]]);
    expect(screen.getByRole("link", { name: "Cowboy hats" })).toHaveAttribute("aria-current", "page");
  });

  it("while the store has one side, a leftover for=women changes nothing", () => {
    path = "/collections/hats";
    query = "for=women";
    render(<CategoryRings collections={[HATS, BELTS]} />);
    expect(shown()).toEqual([["All", "/shop"], ["Cowboy hats", "/collections/hats"], ["Leather belts", "/collections/belts"]]);
  });
});
