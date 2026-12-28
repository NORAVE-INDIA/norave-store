import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { NOTIFY_DEFAULTS } from "@/lib/notify-defaults";
import { fixtureCard, fixtureProduct, fixtureVariant } from "@/test/fixtures";

import { QuickAdd } from "./quick-add";

const push = vi.fn();
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push }) }));

const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

/** The quick route answering this product, and the bag answering an empty bag. */
function routes(product = fixtureProduct(), status = 200) {
  const f = vi.fn(async (url: string) => {
    if (url.startsWith("/api/products/")) return status === 200 ? Response.json({ product, notify: NOTIFY_DEFAULTS }) : new Response("{}", { status });
    return Response.json({ lines: [], count: 0 });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

afterEach(() => vi.unstubAllGlobals());
// The sheet's own file loads on demand (a pointer or focus on the button starts it in the browser); here it is
// loaded once up front, so the first open does not wait for the test runner to compile it.
beforeAll(() => import("./quick-sheet"));

describe("the card's one button", () => {
  it("names what it does by how the piece is sold, and offers to tell the shopper when a sold out one is back", () => {
    const { rerender } = renderBag(<QuickAdd card={fixtureCard({ sell_state: "preorder" })} />);
    expect(screen.getByRole("button", { name: "Reserve yours, Test Belt" })).toBeInTheDocument();
    rerender(<QuickAdd card={fixtureCard({ sell_state: "notify" })} />);
    expect(screen.getByRole("button", { name: "Notify me, Test Belt" })).toBeInTheDocument();
    rerender(<QuickAdd card={fixtureCard({ stock: "sold_out" })} />);
    expect(screen.getByRole("button", { name: "Tell me when it is back, Test Belt" })).toBeInTheDocument();
    // Notify me holds no stock, so it never reads as sold out.
    rerender(<QuickAdd card={fixtureCard({ stock: "sold_out", sell_state: "notify" })} />);
    expect(screen.getByRole("button", { name: "Notify me, Test Belt" })).toBeInTheDocument();
  });

  it("opens the page's purchase block in a sheet, and choosing a size leaves the page address alone", async () => {
    routes();
    const before = window.location.href;
    renderBag(<QuickAdd card={fixtureCard()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to bag, Test Belt" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("heading", { name: "Test Belt" })).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "See the whole piece" })).toHaveAttribute("href", "/products/test-belt");
    await userEvent.click(within(sheet).getByRole("radio", { name: /34/ }));
    expect(window.location.href).toBe(before);
  });

  it("stays open when the piece's page is opened in a new tab", async () => {
    routes();
    renderBag(<QuickAdd card={fixtureCard()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to bag, Test Belt" }));
    const sheet = await screen.findByRole("dialog");
    const user = userEvent.setup();
    await user.keyboard("{Meta>}");
    await user.click(within(sheet).getByRole("link", { name: "See the whole piece" }));
    await user.keyboard("{/Meta}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("puts a ready piece with one size straight in the bag", async () => {
    const f = routes(fixtureProduct({ variants: [fixtureVariant({ id: "only" })] }));
    renderBag(<QuickAdd card={fixtureCard()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to bag, Test Belt" }));
    await waitFor(() => expect(f).toHaveBeenCalledWith("/api/bag", expect.objectContaining({ method: "POST", body: JSON.stringify({ variant: "only", quantity: 1 }) })));
  });

  it("opens the join, not the bag, for a sold out piece of one size", async () => {
    routes(fixtureProduct({ stock: "sold_out", variants: [fixtureVariant({ id: "only", stock: "sold_out" })] }));
    renderBag(<QuickAdd card={fixtureCard({ stock: "sold_out" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it is back, Test Belt" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("button", { name: NOTIFY_DEFAULTS.size_button })).toBeInTheDocument();
  });

  it("opens the piece's page when it cannot load", async () => {
    routes(fixtureProduct(), 503);
    renderBag(<QuickAdd card={fixtureCard()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to bag, Test Belt" }));
    // The sheet's code loads alongside the failed call, which can pass a second on a busy machine.
    await waitFor(() => expect(push).toHaveBeenCalledWith("/products/test-belt"), { timeout: 4000 });
  });
});

describe("the button with its words, on the women's cards", () => {
  it.each([
    [{ sell_state: "ready", stock: "in_stock" }, "Add to bag"],
    [{ sell_state: "preorder", stock: "in_stock" }, "Reserve"],
    [{ sell_state: "notify", stock: "in_stock" }, "Notify me"],
    [{ sell_state: "ready", stock: "sold_out" }, "Tell me"],
  ] as const)("%j shows %s, and is told in full", (card, words) => {
    renderBag(<QuickAdd card={fixtureCard(card)} words />);
    const button = screen.getByRole("button");
    expect(button).toHaveTextContent(words);
    // Said to voice control by the words on it (label in name).
    expect(button.getAttribute("aria-label")).toMatch(new RegExp(`^${words}.*, Test Belt$`));
  });
});
