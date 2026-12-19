import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fixtureCard } from "@/test/fixtures";

import { clearViewed, forgetViewed, rememberViewed, VIEWED_KEPT, viewedList, viewedSnapshot } from "./recent";
import { RecentlyViewed } from "./recently-viewed";

vi.mock("../kit/product-card", () => ({
  ProductCard: ({ card }: { card: { name: string; slug: string } }) => (
    <li>
      <a href={`/products/${card.slug}`}>{card.name}</a>
    </li>
  ),
  ProductCardSkeleton: () => <li>loading piece</li>,
}));

const kept = () => viewedList(viewedSnapshot());
const keep = (slugs: string[]) => localStorage.setItem("norave.viewed", JSON.stringify(slugs));

function renderRow(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/** The store's answer: the cards for the slugs asked that are still on the store. */
function storeHolds(...live: string[]) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const asked = new URL(String(input), "http://store.test").searchParams.get("slugs")?.split(",") ?? [];
    const products = asked.filter((s) => live.includes(s)).map((slug) => fixtureCard({ slug, name: `Piece ${slug}` }));
    return new Response(JSON.stringify({ products }));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the pieces kept on the device (U3)", () => {
  it("puts the last piece first, once, keeps twelve and leaves odd entries out", () => {
    keep(["b", "a", "Not A Slug", "b"]);
    expect(kept()).toEqual(["b", "a"]);
    rememberViewed("a");
    expect(kept()).toEqual(["a", "b"]);
    for (let i = 0; i < 20; i++) rememberViewed(`p${i}`);
    expect(kept()).toHaveLength(VIEWED_KEPT);
    expect(kept()[0]).toBe("p19");
    forgetViewed(["p19", "p18"]);
    expect(kept()[0]).toBe("p17");
    clearViewed();
    expect(localStorage.getItem("norave.viewed")).toBeNull();
  });

  it("does not write again when the piece is already first, so a reload leaves the list alone", () => {
    rememberViewed("a");
    const set = vi.spyOn(Storage.prototype, "setItem");
    rememberViewed("a");
    expect(set).not.toHaveBeenCalled();
  });
});

describe("RecentlyViewed (U3)", () => {
  it("shows the pieces looked at before, newest first, without the open one, and remembers the open one", async () => {
    keep(["hat", "belt", "boot"]);
    const fetched = storeHolds("hat", "belt", "boot");
    renderRow(<RecentlyViewed current="belt" />);
    expect(await screen.findByText("Piece hat")).toBeInTheDocument();
    const names = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(names.filter((h) => h?.startsWith("/products/"))).toEqual(["/products/hat", "/products/boot"]);
    expect(fetched).toHaveBeenCalledWith("/api/products?slugs=hat,boot");
    expect(kept()).toEqual(["belt", "hat", "boot"]);
  });

  it("stays away, and asks the store nothing, until two pieces other than the open one were looked at", () => {
    keep(["belt", "hat"]);
    const fetched = storeHolds("hat", "belt");
    const { container } = renderRow(<RecentlyViewed current="belt" />);
    expect(container).toBeEmptyDOMElement();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("drops a piece the store no longer shows, and closes when fewer than two remain", async () => {
    keep(["hat", "gone", "boot"]);
    storeHolds("hat");
    renderRow(<RecentlyViewed />);
    await waitFor(() => expect(kept()).toEqual(["hat"]));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Recently viewed" })).toBeNull());
  });

  it("keeps the list when the store cannot answer, and shows nothing", async () => {
    keep(["hat", "boot"]);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 503 }));
    renderRow(<RecentlyViewed />);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Recently viewed" })).toBeNull());
    expect(kept()).toEqual(["hat", "boot"]);
  });

  it("forgets every piece on Clear and lets the row go", async () => {
    keep(["hat", "boot"]);
    storeHolds("hat", "boot");
    renderRow(<RecentlyViewed />);
    await screen.findByText("Piece boot");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Clear" })));
    expect(kept()).toEqual([]);
    await waitFor(() => expect(screen.queryByText("Piece boot")).toBeNull());
  });
});
