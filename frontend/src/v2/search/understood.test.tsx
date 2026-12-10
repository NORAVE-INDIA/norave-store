import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Understood } from "@/lib/api/collections";

import { droppedLine, partsOf, pieceOf, UnderstoodChips } from "./understood";

const read = (u: Partial<Understood>): Understood => ({
  by: "ai",
  words: [],
  collections: [],
  colours: [],
  sizes: [],
  min_price_paise: null,
  max_price_paise: null,
  offers: false,
  ready: false,
  occasion: "",
  sort: "",
  dropped: [],
  ...u,
});

// The owner's example as the store reads it: boots, black, size 32 (no boot comes in it), for a wedding.
const owners = read({ collections: [{ slug: "boots", name: "Boots" }], colours: ["Black"], sizes: ["32"], occasion: "wedding", dropped: ["sizes"] });

describe("what the search understood", () => {
  it("names the piece for the headline, never the whole sentence", () => {
    expect(pieceOf(owners)).toBe("Boots");
    expect(pieceOf(read({ words: ["wallet"] }))).toBe("Wallet");
    expect(pieceOf(read({ colours: ["Black"] }))).toBeNull();
  });

  it("names every part in plain words, prices in rupees", () => {
    expect(partsOf(owners).map((p) => p.label)).toEqual(["Boots", "Black", "Size 32", "For wedding"]);
    const full = read({
      words: ["chelsea"],
      colours: ["maroon", "Tan"],
      sizes: ["UK 9", "UK 10"],
      min_price_paise: 200000,
      max_price_paise: 450000,
      offers: true,
      ready: true,
      sort: "price_asc",
    });
    expect(partsOf(full).map((p) => p.label)).toEqual(["“chelsea”", "Maroon or Tan", "Size UK 9 or UK 10", "₹2,000 to ₹4,500", "On offer", "Ready to ship", "Lowest price first"]);
    expect(partsOf(read({ max_price_paise: 500000 }))[0].label).toBe("Under ₹5,000");
    expect(partsOf(read({ min_price_paise: 300000, sort: "price_desc" })).map((p) => p.label)).toEqual(["From ₹3,000", "Highest price first"]);
  });

  it("says calmly which wish was let go", () => {
    expect(droppedLine(owners)).toBe("None in size 32, so here is every size.");
    expect(droppedLine(read({ colours: ["maroon"], dropped: ["colours"] }))).toBe("None in maroon, so here is every colour.");
    expect(droppedLine(read({ colours: ["Black"], dropped: ["colours"] }))).toBe("None in black, so here is every colour.");
    expect(droppedLine(read({}))).toBeNull();
  });

  it("closes a part in place, and shows a let go part struck with no close", () => {
    const onDrop = vi.fn();
    render(<UnderstoodChips understood={owners} onDrop={onDrop} />);
    fireEvent.click(screen.getByRole("button", { name: "Search without Black" }));
    expect(onDrop).toHaveBeenCalledWith("colours");
    expect(screen.queryByRole("button", { name: "Search without Size 32" })).toBeNull();
    expect(screen.getByText("Size 32").className).toContain("line-through");
    expect(screen.getByRole("status").textContent).toBe("None in size 32, so here is every size.");
  });

  it("closes by a link on the search page, so it works before scripts load", () => {
    render(<UnderstoodChips understood={owners} dropHref={(part) => `/search?q=x&drop=${part}`} />);
    expect(screen.getByRole("link", { name: "Search without Boots" }).getAttribute("href")).toBe("/search?q=x&drop=collections");
  });

  it("shows nothing when nothing was read", () => {
    const { container } = render(<UnderstoodChips understood={read({})} />);
    expect(container.innerHTML).toBe("");
  });
});
