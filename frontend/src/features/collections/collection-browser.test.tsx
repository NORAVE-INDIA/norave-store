import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type CollectionQuery, DEFAULT_QUERY } from "@/lib/api/collection-query";
import type { CollectionPage } from "@/lib/api/collections";

import { type BrowserDress, CollectionBrowser, TODAY_BROWSER } from "./collection-browser";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/shop", useRouter: () => ({ replace }) }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

const page = {
  collection: { slug: "shop", name: "Shop", description: "", seo_title: "", seo_description: "", cover: null, can_join: false },
  products: [{ slug: "ranch-hat", name: "Ranch Hat" }],
  next_cursor: "",
  total: 1,
  sizes: ["M"],
  colours: ["Tan"],
  price_min_paise: 0,
  price_max_paise: 0,
  states: [],
  discounts: [],
} as unknown as CollectionPage;

/** The new store's choices on today's look: Offers in the row, the sort in the sheet, no foot bar. */
const NEW_STORE: BrowserDress = {
  ...TODAY_BROWSER,
  Card: ({ card }) => <li>{card.name}</li>,
  offers: true,
  footBar: false,
  panel: { ...TODAY_BROWSER.panel, sheetName: "Filter and sort", sortInSheet: true },
};

const browse = (query: Partial<CollectionQuery> = {}, dress = NEW_STORE) =>
  render(<CollectionBrowser slug="shop" initial={page} query={{ ...DEFAULT_QUERY, ...query }} layout={{ body: "", columns: "" }} dress={dress} />);

beforeEach(() => replace.mockClear());

describe("CollectionBrowser in the new store", () => {
  it("turns Deals on and off in the page address", () => {
    browse();
    const offers = screen.getByRole("button", { name: "Deals" });
    expect(offers).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(offers);
    expect(replace).toHaveBeenCalledWith("/shop?offers=1", { scroll: false });
  });

  it("does not count Deals among the filters, and the sheet's Clear all keeps it", async () => {
    browse({ offers: true, colours: ["Tan"] });
    expect(screen.getByRole("button", { name: "Deals" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort, 1 on" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "Clear all" }));
    expect(replace).toHaveBeenLastCalledWith("/shop?offers=1", { scroll: false });
  });

  it("holds the sort in the phone sheet, the one in use ticked", async () => {
    browse();
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("radio", { name: "Featured" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(sheet).getByRole("radio", { name: "Price, low to high" }));
    expect(replace).toHaveBeenLastCalledWith("/shop?sort=price_asc", { scroll: false });
  });

  it("leaves out today's foot bar, and today's store keeps it with no Offers chip", () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    const { unmount } = browse();
    expect(screen.queryByRole("button", { name: /^Sort,/ })).toBeNull();
    unmount();
    browse({}, { ...TODAY_BROWSER, Card: NEW_STORE.Card });
    expect(screen.queryByRole("button", { name: "Deals" })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("on today's store, with no Offers chip, counts a shared link's Offers as a filter and clears it", () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    browse({ offers: true }, { ...TODAY_BROWSER, Card: NEW_STORE.Card });
    expect(screen.getByRole("button", { name: "Filter, 1 on" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(replace).toHaveBeenLastCalledWith("/shop", { scroll: false });
    vi.unstubAllGlobals();
  });
});
