import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BagProvider, useBagUi } from "@/features/bag/bag-provider";
import type { TrendingItem } from "@/lib/api/trending";
import { NOTIFY_DEFAULTS } from "@/lib/notify-defaults";
import { fixtureCard, fixtureProduct } from "@/test/fixtures";

import { RailDetail } from "./rail-detail";

vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const ITEM: TrendingItem = { ...fixtureCard(), sizes: ["32", "34"], rail: null };

/** The store's product route answering the piece (or failing), and the bag answering an empty bag. */
function routes(status = 200) {
  const product = fixtureProduct({ description: "Cut from one strip.", details: [{ label: "Material", value: "Full grain leather" }] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.startsWith("/api/products/")) return status === 200 ? Response.json({ product, notify: NOTIFY_DEFAULTS }) : new Response("{}", { status });
      return Response.json({ lines: [], count: 0 });
    }),
  );
}

/** Stands in for Add to bag in the purchase block, which opens the bag. */
function OpenBag() {
  const { setOpen } = useBagUi();
  return (
    <button type="button" onClick={() => setOpen(true)}>
      Open the bag
    </button>
  );
}

/** The rail as it uses the sheet: a stage that takes the focus back, and the piece put back on close. */
function Rail() {
  const stage = useRef<HTMLDivElement>(null);
  const [item, setItem] = useState<TrendingItem | null>(ITEM);
  return (
    <>
      <div ref={stage} tabIndex={0} data-testid="stage" />
      <RailDetail item={item} index={0} total={6} side="right" returnFocus={stage} onClose={() => setItem(null)} />
      <OpenBag />
    </>
  );
}

const renderRail = () => render(<Rail />, { wrapper: BagProvider });

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.removeAttribute("data-store");
});

describe("a piece opened from the rail", () => {
  it("shows the rail's own price, sizes and link in today's store, the price as the sheet's description", () => {
    routes();
    renderRail();
    const sheet = screen.getByRole("dialog");
    expect(sheet).toHaveAccessibleDescription(/₹/);
    expect(within(sheet).getByRole("list", { name: "Sizes" })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: /View product/ })).toHaveAttribute("href", "/products/test-belt");
    expect(within(sheet).queryByText("See the whole piece")).toBeNull();
  });

  it("in the new store loads the piece's story, details and purchase, still described by its price", async () => {
    routes();
    document.body.setAttribute("data-store", "v2");
    renderRail();
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(await within(sheet).findByText("Cut from one strip.")).toBeInTheDocument();
    expect(within(sheet).getByText("Full grain leather")).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "See the whole piece" })).toHaveAttribute("href", "/products/test-belt");
    expect(sheet).toHaveAccessibleDescription(/₹/);
  });

  it("in the new store falls back to the rail's own price, sizes and link when the piece cannot load", async () => {
    routes(503);
    document.body.setAttribute("data-store", "v2");
    renderRail();
    const sheet = screen.getByRole("dialog");
    expect(await within(sheet).findByRole("link", { name: /View product/ })).toHaveAttribute("href", "/products/test-belt");
    expect(within(sheet).getByRole("list", { name: "Sizes" })).toBeInTheDocument();
  });

  it("closes when the bag opens and leaves the focus to the bag, but hands it back to the rail on Escape", async () => {
    routes();
    document.body.setAttribute("data-store", "v2");
    const first = renderRail();
    await screen.findByText("Cut from one strip.");
    // A click only, as the purchase block does it: no press outside the sheet that would close it another way.
    fireEvent.click(screen.getByText("Open the bag"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("stage")).not.toHaveFocus();
    first.unmount();

    renderRail();
    await screen.findByText("Cut from one strip.");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByTestId("stage")).toHaveFocus());
  });
});
