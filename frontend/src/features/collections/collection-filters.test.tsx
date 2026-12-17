import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type CollectionQuery, DEFAULT_QUERY } from "@/lib/api/collection-query";

import { type Facets, FilterPanel } from "./collection-filters";
import { priceEnds } from "./price-range";

const SIZES = ["UK 4", "UK 5", "UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "32", "34", "S"];
const facets: Facets = { sizes: SIZES, colours: ["Tan"], price_min_paise: 110000, price_max_paise: 749900, states: ["ready", "notify"], discounts: [10, 25] };
const panel = (opts: { showInStock?: boolean; query?: CollectionQuery; facets?: Facets } = {}) => {
  const onChange = vi.fn();
  render(<FilterPanel facets={opts.facets ?? facets} query={opts.query ?? DEFAULT_QUERY} onChange={onChange} onClear={vi.fn()} showInStock={opts.showInStock} />);
  return onChange;
};
const openSection = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));

describe("FilterPanel sections", () => {
  it("starts with every section folded, and opens one on a tap", () => {
    panel();
    for (const name of ["Price", "Availability", "Discount", "Size", "Colour"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toHaveAttribute("aria-expanded", "false");
    }
    expect(screen.queryByRole("checkbox", { name: "In stock only" })).toBeNull();
    openSection("Availability");
    expect(screen.getByRole("button", { name: /^Availability/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("checkbox", { name: "In stock only" })).toBeInTheDocument();
  });

  it("opens a section that already has a pick, with the count on it", () => {
    panel({ query: { ...DEFAULT_QUERY, sizes: ["UK 5"], discount: 25 } });
    expect(screen.getByRole("button", { name: "Size, 1 on" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Discount, 1 on" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "25% off or more" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^Price/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("leaves out what the list cannot use: one sell state, one price, no discount, nothing to buy", () => {
    panel({ showInStock: false, facets: { ...facets, states: ["notify"], price_max_paise: 110000, discounts: [], colours: [] } });
    for (const name of ["Price", "Availability", "Discount", "Colour"]) expect(screen.queryByRole("button", { name: new RegExp(`^${name}`) })).toBeNull();
    openSection("Size");
    expect(screen.getByRole("button", { name: "UK 4" })).toBeInTheDocument();
  });
});

describe("FilterPanel choices", () => {
  it("adds a sell state and keeps In stock only beside it", () => {
    const onChange = panel();
    openSection("Availability");
    fireEvent.click(screen.getByRole("checkbox", { name: "Ready to ship" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_QUERY, states: ["ready"] });
    expect(screen.queryByRole("checkbox", { name: "Pre-order" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Coming soon" })).toBeInTheDocument();
  });

  it("picks one discount, lets it go on a second tap, and Any deal is the Deals switch", () => {
    const onChange = panel({ query: { ...DEFAULT_QUERY, discount: 10 } });
    // Nothing reads as picked unless it is on: Any deal is off while every piece shows.
    expect(screen.getByRole("button", { name: "Any deal" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "25% off or more" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_QUERY, discount: 25 });
    fireEvent.click(screen.getByRole("button", { name: "10% off or more" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_QUERY, discount: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Any deal" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_QUERY, offers: true });
  });

  it("shows Any deal picked while Deals is on, and lets it go", () => {
    const onChange = panel({ query: { ...DEFAULT_QUERY, offers: true } });
    expect(screen.getByRole("button", { name: "Discount, 1 on" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Any deal" }));
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_QUERY);
  });

  it("shows eight sizes, then all of them on Show all", () => {
    panel();
    openSection("Size");
    expect(screen.queryByRole("button", { name: "34" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getByRole("button", { name: "34" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows every size at once when a picked one is past the first eight", () => {
    panel({ query: { ...DEFAULT_QUERY, sizes: ["S"] } });
    expect(screen.getByRole("button", { name: "S" })).toHaveAttribute("aria-pressed", "true");
  });

  it("names both price handles in rupees", () => {
    panel({ query: { ...DEFAULT_QUERY, minPrice: 2000 } });
    // The handles stay unseen until the browser has measured the track, which the test page never does.
    const [low, high] = screen.getAllByRole("slider", { hidden: true });
    expect(low).toHaveAttribute("aria-label", "Lowest price");
    expect(low).toHaveAttribute("aria-valuetext", "₹2,000");
    expect(high).toHaveAttribute("aria-valuetext", "₹7,500");
  });
});

describe("priceEnds", () => {
  it("rounds out to whole hundreds around every price", () => {
    expect(priceEnds(110000, 749900)).toEqual([1100, 7500]);
    expect(priceEnds(129900, 129900)).toEqual([1200, 1300]);
  });
});
