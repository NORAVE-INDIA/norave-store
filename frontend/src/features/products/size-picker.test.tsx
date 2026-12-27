import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { fixtureProduct } from "@/test/fixtures";

vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

import { ProductPurchase } from "./product-purchase";
import { SizePicker } from "./size-picker";

import { BagProvider } from "@/features/bag/bag-provider";

/** Renders inside the bag, as the page frame does. */
const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

describe("size picker in the purchase block", () => {
  it("disables sold out sizes where they cannot be waited for, and still announces them", () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    const soldOut = screen.getByRole("radio", { name: "36, sold out" });
    expect(soldOut).toBeDisabled();
  });
  it("marks the shopper's own size by name, and never picks it for them", () => {
    render(<SizePicker variants={fixtureProduct().variants} selectedId={null} onSelect={() => {}} yourSize="34" />);
    expect(screen.getByRole("radio", { name: "34, your size" })).not.toBeChecked();
  });
  it("starts on the first size in stock", () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    expect(screen.getByRole("radio", { name: "32" })).toBeChecked();
    expect(screen.getByText("₹3,499")).toBeInTheDocument();
  });
  it("updates the price and shows how many are left", async () => {
    renderBag(<ProductPurchase product={fixtureProduct()} />);
    await userEvent.click(screen.getByRole("radio", { name: "34" }));
    expect(screen.getByText("₹3,599")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
  });
  it("shows Sold out and no selection when every size is gone", () => {
    const p = fixtureProduct({ stock: "sold_out", variants: fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const, left: null })) });
    renderBag(<ProductPurchase product={p} />);
    // The stock line says Sold out, and so does the button, which cannot be pressed.
    expect(screen.getAllByText("Sold out")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  });
});

describe("hearing when a sold out size is back (G3)", () => {
  const wait = { button: "Tell me when it is back", done: "You are on the list.", line: <p>HOW WE USE IT</p> };
  const gone = (n = 3) => fixtureProduct({ stock: "sold_out", variants: fixtureProduct().variants.slice(0, n).map((v) => ({ ...v, stock: "sold_out" as const, left: null })) });

  it("lets a sold out size be picked, and trades Add to bag for the join, and back", async () => {
    renderBag(<ProductPurchase product={fixtureProduct()} sizeWait={wait} />);
    expect(screen.queryByText("HOW WE USE IT")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "36, sold out" }));
    expect(screen.getByRole("radio", { name: "36, sold out" })).toBeChecked();
    expect(await screen.findByRole("button", { name: "Tell me when it is back" })).toBeEnabled();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sold out" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "34" }));
    expect(await screen.findByRole("button", { name: "Add to bag" })).toBeEnabled();
  });
  it("asks for the size first when every size is gone, and not when there is only one", async () => {
    const { unmount } = renderBag(<ProductPurchase product={gone()} sizeWait={wait} />);
    expect(screen.getByText("Choose your size to hear when it is back.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    unmount();
    renderBag(<ProductPurchase product={gone(1)} sizeWait={wait} />);
    expect(screen.getByRole("textbox", { name: "Mobile number or email" })).toBeInTheDocument();
  });
  it("joins the size by its id", async () => {
    const product = fixtureProduct();
    const f = vi.fn(async () => new Response(JSON.stringify({ joined: true, contact: "r•••@x.in" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    renderBag(<ProductPurchase product={product} sizeWait={wait} />);
    await userEvent.click(screen.getByRole("radio", { name: "36, sold out" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Mobile number or email" }), "riya@example.in");
    await userEvent.click(screen.getByRole("button", { name: "Tell me when it is back" }));
    expect(await screen.findByText("You are on the list.")).toBeInTheDocument();
    const sent = (f.mock.calls as unknown as [string, RequestInit][]).find(([u]) => u === "/api/notify");
    expect(JSON.parse(sent?.[1].body as string)).toMatchObject({ list: { kind: "variant", slug: product.variants.find((v) => v.size === "36")?.id }, contact: "riya@example.in" });
    vi.unstubAllGlobals();
  });
});

describe("selling state in the purchase block", () => {
  const notify = <p>JOIN BLOCK</p>;
  it("Notify me shows the join, no stock line, and every size can be picked", () => {
    const p = fixtureProduct({ sell_state: "notify" });
    renderBag(<ProductPurchase product={p} notifySlot={notify} />);
    expect(screen.getByText("JOIN BLOCK")).toBeInTheDocument();
    expect(screen.queryByText("In stock")).toBeNull();
    expect(screen.queryByText("Only 2 left")).toBeNull();
    expect(screen.getByRole("radio", { name: "36" })).toBeEnabled();
    expect(screen.getByText("₹3,499")).toBeInTheDocument();
  });
  it("Notify me starts on the first size even when every size has no stock", () => {
    const p = fixtureProduct({ sell_state: "notify", variants: fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const })) });
    renderBag(<ProductPurchase product={p} notifySlot={notify} />);
    expect(screen.getByRole("radio", { name: "32" })).toBeChecked();
  });
  const open = { label: "Batch 01", pieces: 30, reserved: 12, go_ahead: 20, closes_on: "2026-11-30", dispatch_by: "2027-01-15", new_date: true, state: "taking" as const };
  it("Pre-order with a batch taking reservations shows the batch and Reserve yours, with no join and no stock line", async () => {
    const live = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ batch: { ...open, reserved: 13 } })));
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch: open })} notifySlot={notify} />);
    expect(screen.getByText("Batch 01")).toBeInTheDocument();
    expect(screen.getByText("12 of 30 reserved")).toBeInTheDocument();
    expect(screen.getByText("Made once 20 are reserved.")).toBeInTheDocument();
    expect(screen.getByText("30 Nov 2026")).toBeInTheDocument();
    expect(screen.getByText("15 Jan 2027")).toBeInTheDocument();
    expect(screen.getByText("New date")).toBeInTheDocument();
    expect(screen.getByRole("meter", { name: /12 of 30 pieces reserved/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reserve yours" })).toBeEnabled();
    expect(screen.getByText(/every rupee comes back to you/)).toBeInTheDocument();
    expect(screen.queryByText("JOIN BLOCK")).toBeNull();
    expect(screen.queryByText("In stock")).toBeNull();
    // The count is read live and the block follows it.
    expect(await screen.findByText("13 of 30 reserved")).toBeInTheDocument();
    expect(live).toHaveBeenCalledWith("/api/products/test-belt/batch", expect.objectContaining({ cache: "no-store" }));
    live.mockRestore();
  });
  it("Pre-order with a full batch says so and shows the join for the next batch", () => {
    const live = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ batch: { ...open, reserved: 30, state: "full" } })));
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch: { ...open, reserved: 30, state: "full" } })} notifySlot={notify} />);
    expect(screen.getByText(/Batch 01 is full\. Every piece is reserved\./)).toBeInTheDocument();
    expect(screen.getByText("JOIN BLOCK")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reserve yours" })).toBeNull();
    expect(screen.queryByText(/every rupee comes back to you/)).toBeNull();
    live.mockRestore();
  });
  it("Pre-order with no batch yet says reservations open soon and shows the join", () => {
    const live = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ batch: null })));
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder" })} notifySlot={notify} />);
    expect(screen.getByText(/Reservations open soon\./)).toBeInTheDocument();
    expect(screen.getByText("JOIN BLOCK")).toBeInTheDocument();
    live.mockRestore();
  });
  it("Pre-order links to How pre-orders work only when that page is published", () => {
    const live = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ batch: open })));
    const { unmount } = renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch: open })} notifySlot={notify} preorderGuide />);
    expect(screen.getByRole("link", { name: "How pre-orders work" })).toHaveAttribute("href", "/pages/pre-orders");
    unmount();
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch: open })} notifySlot={notify} />);
    expect(screen.queryByRole("link", { name: "How pre-orders work" })).toBeNull();
    live.mockRestore();
  });
  it("Ready to ship shows the stock line and no join", () => {
    renderBag(<ProductPurchase product={fixtureProduct({ sell_state: "ready" })} notifySlot={notify} />);
    expect(screen.getByText("In stock")).toBeInTheDocument();
    expect(screen.queryByText("JOIN BLOCK")).toBeNull();
  });
});

describe("a product with nothing to choose", () => {
  it("shows no size buttons when its one piece has no size or colour, and keeps the price", () => {
    const base = fixtureProduct();
    const only = { ...base.variants[0], size: "", colour: "" };
    renderBag(<ProductPurchase product={{ ...base, variants: [only], price_paise: only.price_paise }} />);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
  it("still shows the button when its one piece has a size, like One size", () => {
    const base = fixtureProduct();
    const only = { ...base.variants[0], size: "One size", colour: "", stock: "in_stock" as const };
    renderBag(<ProductPurchase product={{ ...base, variants: [only] }} />);
    expect(screen.getByRole("radio", { name: "One size" })).toBeChecked();
  });
});

// Phase 7, 7b2: a shopper holding a redeem code sees its price under the plain one, for a size it covers.
/** The code's price line: one paragraph, its words split over a few spans. */
const codeLine = (_: string, el: Element | null) => el?.tagName === "P" && /with the code/.test(el.textContent ?? "");

describe("a redeem code's price on the product page", () => {
  it("shows the best code the store offers to a shopper without one, and stays quiet on sizes it leaves out (G2)", async () => {
    const product = fixtureProduct({ slug: "ranch-hat" });
    const body = { known: false, code: "WELCOME10", min_order_paise: 200000, prices: { [product.variants[1].id]: 323900 }, offered: true, first_order: true };
    const f = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal("fetch", f);
    renderBag(<ProductPurchase product={product} />);
    await waitFor(() => expect(f).toHaveBeenCalledWith("/api/bag/code/piece/ranch-hat", expect.anything()));
    const sizes = screen.getAllByRole("radio");
    await userEvent.click(sizes[1]);
    expect(await screen.findByText(codeLine)).toHaveTextContent("₹3,239 with the code WELCOME10 on your first order, on a bag of ₹2,000 or more");
    await userEvent.click(sizes[0]);
    expect(screen.queryByText(codeLine)).toBeNull();
    expect(screen.queryByText(/is for other sizes/)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows the code's price for the chosen size, and only for sizes it covers", async () => {
    document.cookie = "nv_rm=1";
    const answer = { code: "WELCOME10", min_order_paise: 0, prices: { v2: 323900 } };
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify(answer), { status: 200 }));
    vi.stubGlobal("fetch", f);
    renderBag(<ProductPurchase product={fixtureProduct({ slug: "ranch-hat" })} />);
    // The first size in stock starts chosen, and the code does not cover it: its plain price alone.
    await waitFor(() => expect(f).toHaveBeenCalledWith("/api/bag/code/piece/ranch-hat", expect.anything()));
    await waitFor(() => expect(screen.getByText(/is for other sizes of this piece/)).toBeInTheDocument());
    expect(screen.queryByText(codeLine)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /^34/ }));
    expect(await screen.findByText(codeLine)).toHaveTextContent("₹3,239 with the code WELCOME10");
    expect(screen.getByText(codeLine)).not.toHaveTextContent("From");
    await userEvent.click(screen.getByRole("radio", { name: /^32/ }));
    expect(screen.queryByText(codeLine)).toBeNull();
    // A size the code does not cover says so quietly, so the plain price makes sense.
    expect(screen.getByText((_, el) => el?.tagName === "P" && /is for other sizes of this piece/.test(el.textContent ?? ""))).toHaveTextContent("The code WELCOME10 is for other sizes of this piece.");
    document.cookie = "nv_rm=; max-age=0";
    vi.unstubAllGlobals();
  });
});
