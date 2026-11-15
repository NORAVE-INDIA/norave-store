import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Bag, BagLine } from "@/lib/api/bag";

import { AddToBag } from "./add-to-bag";
import { BagButton, BagDrawer, noteWords } from "./bag-drawer";
import { BagProvider } from "./bag-provider";

const line = (over: Partial<BagLine> = {}): BagLine => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  slug: "ranch-hat",
  name: "Ranch Felt Cowboy Hat",
  size: "M",
  colour: "",
  quantity: 1,
  max: 10,
  price_paise: 349900,
  mrp_paise: null,
  price_added_paise: 349900,
  image: null,
  note: "",
  ...over,
});
const bagOf = (lines: BagLine[]): Bag => ({ lines, count: lines.reduce((n, l) => n + l.quantity, 0), subtotal_paise: lines.reduce((n, l) => n + l.quantity * l.price_paise, 0) });

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  document.cookie = "nv_bh=; max-age=0";
});
afterEach(() => vi.unstubAllGlobals());

function Page({ variant = "aaaaaaaa-0000-4000-8000-000000000001" }: { variant?: string | null }) {
  return (
    <BagProvider>
      <BagButton />
      <BagButton />
      <BagDrawer />
      <AddToBag variantId={variant} soldOut={false} />
    </BagProvider>
  );
}

describe("the bag", () => {
  it("shows no bag button and asks nothing until this browser has a bag", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Bag/ })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("asks for a size first", () => {
    vi.stubGlobal("fetch", vi.fn());
    render(<Page variant={null} />);
    expect(screen.getByRole("button", { name: "Choose a size" })).toBeDisabled();
  });

  it("adds the chosen size and opens the bag with it", async () => {
    const f = vi.fn().mockResolvedValue(answer(bagOf([line()])));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "Add to bag" }));
    expect(f).toHaveBeenCalledWith("/api/bag", expect.objectContaining({ method: "POST", body: JSON.stringify({ variant: "aaaaaaaa-0000-4000-8000-000000000001", quantity: 1 }) }));
    const dialog = await screen.findByRole("dialog");
    // Two bag buttons (phone and computer layouts), one drawer.
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(within(dialog).getByText("Ranch Felt Cowboy Hat")).toBeInTheDocument();
    expect(within(dialog).getAllByText("₹3,499").length).toBeGreaterThan(0);
    // The open bag hides the page behind it from screen readers, the bag button included.
    expect(screen.getAllByRole("button", { name: "Bag, 1 piece", hidden: true })).toHaveLength(2);
  });

  it("changes a quantity at once, and puts it back with the store's words when refused", async () => {
    document.cookie = "nv_bh=1";
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer(bagOf([line()])))
      .mockResolvedValueOnce(answer({ error: { code: "NOT_FOUND", message: "That is not in your bag any more." } }, 404));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await userEvent.click(screen.getByRole("button", { name: "One more Ranch Felt Cowboy Hat" }));
    expect(f).toHaveBeenLastCalledWith("/api/bag/lines/bbbbbbbb-0000-4000-8000-000000000001", expect.objectContaining({ method: "PATCH" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That is not in your bag any more.");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Bag, 1 piece", hidden: true })).toHaveLength(2));
  });

  it("removes a line", async () => {
    document.cookie = "nv_bh=1";
    const f = vi.fn().mockResolvedValueOnce(answer(bagOf([line()]))).mockResolvedValueOnce(answer(bagOf([])));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(f).toHaveBeenLastCalledWith("/api/bag/lines/bbbbbbbb-0000-4000-8000-000000000001", expect.objectContaining({ method: "DELETE" }));
    expect(await screen.findByText("Your bag is empty.")).toBeInTheDocument();
  });
});

describe("noteWords", () => {
  it("says what changed in plain words", () => {
    expect(noteWords(line({ note: "price_changed", price_added_paise: 299900 }))).toBe("The price changed from ₹2,999 since you added it.");
    expect(noteWords(line({ note: "lowered", quantity: 2 }))).toBe("Only 2 left, so your bag holds 2.");
    expect(noteWords(line({ note: "gone" }))).toBe("No longer available.");
    expect(noteWords(line())).toBeNull();
  });
});
