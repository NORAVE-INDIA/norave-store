import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import type { SearchPageData } from "@/features/search/load-search";
import { searchSchema, type SearchResult } from "@/lib/api/collections";
import { fixtureCard } from "@/test/fixtures";

import { V2SearchPage } from "./search-page";

vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/search", useSearchParams: () => new URLSearchParams("q=boots") }));

const HERS = fixtureCard({ slug: "rosewater-boot", name: "Rosewater Boot" });
const HIS = fixtureCard({ slug: "ranch-boot", name: "Ranch Boot" });
const found = (over: Partial<SearchResult>): SearchResult => ({ ...searchSchema.parse({ query: "boots", total: 0 }), ...over });
const show = (over: Partial<SearchPageData>) =>
  render(<V2SearchPage data={{ q: "boots", offers: false, drop: [], result: null, failed: false, ...over }} shown={24} trending={null} />, { wrapper: BagProvider });

describe("a search with two sides", () => {
  it("says whose pieces these are, and leads to the same search on the other side", () => {
    show({ side: "women", offers: true, result: found({ for: "women", products: [HERS], total: 1, other_side: 3 }) });
    expect(screen.getByRole("heading", { level: 2, name: "1 piece in Women" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "3 more pieces in Men" })).toHaveAttribute("href", "/search?q=boots&offers=1&for=men");
  });

  it("shows the other side's pieces, under its name, when this one has none", () => {
    show({ side: "women", result: found({ for: "women", other_side: 1, other_products: [HIS] }) });
    expect(screen.getByText("Nothing in Women matches these words.")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "In Men" })).getByRole("heading", { name: "Ranch Boot" })).toBeInTheDocument();
  });

  it("words that name a side get no link to the other, which would only answer the same", () => {
    show({ side: "women", result: found({ for: "men", products: [HIS], total: 1, other_side: 2 }) });
    expect(screen.getByRole("heading", { level: 2, name: "1 piece in Men" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /in Women/ })).toBeNull();
  });

  it("while the store has one side, no side is named", () => {
    show({ result: found({ products: [HIS], total: 1 }) });
    expect(screen.getByRole("heading", { level: 2, name: "1 piece" })).toBeInTheDocument();
  });
});
