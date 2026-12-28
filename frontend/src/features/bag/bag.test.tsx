import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Bag, type BagLine, totals } from "@/lib/api/bag";

import { AddToBag } from "./add-to-bag";
import { BagButton, BagDrawer, noteWords } from "./bag-drawer";
import { BagProvider } from "./bag-provider";

vi.mock("next/navigation", () => ({ usePathname: () => "/products/ranch-hat", useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const line = (over: Partial<BagLine> = {}): BagLine => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  slug: "ranch-hat",
  name: "Ranch Felt Cowboy Hat",
  size: "M",
  other_sizes: false,
  colour: "",
  quantity: 1,
  max: 10,
  price_paise: 349900,
  mrp_paise: null,
  batch: null,
  price_added_paise: 349900,
  image: null,
  note: "",
  discount_paise: 0,
  ...over,
});
const bagOf = (lines: BagLine[]): Bag => totals(lines);

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  document.cookie = "nv_bh=; max-age=0";
});
afterEach(() => vi.unstubAllGlobals());

function Page({ variant = "aaaaaaaa-0000-4000-8000-000000000001", signInOn = false }: { variant?: string | null; signInOn?: boolean }) {
  return (
    <BagProvider>
      <BagButton />
      <BagButton />
      <BagDrawer signInOn={signInOn} />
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

  it("keeps the new store's bag button in place with no bag, and it opens the empty bag", async () => {
    vi.stubGlobal("fetch", vi.fn());
    render(
      <BagProvider>
        <BagButton v2 />
        <BagDrawer v2 />
      </BagProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Bag, 0 pieces" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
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

  it("changes a quantity at once, and reads the store's bag again with its words when refused", async () => {
    document.cookie = "nv_bh=1";
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer(bagOf([line()])))
      .mockResolvedValueOnce(answer({ error: { code: "NOT_FOUND", message: "That is not in your bag any more." } }, 404))
      .mockResolvedValueOnce(answer(bagOf([line()])));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await userEvent.click(screen.getByRole("button", { name: "One more Ranch Felt Cowboy Hat" }));
    expect(f).toHaveBeenNthCalledWith(2, "/api/bag/lines/bbbbbbbb-0000-4000-8000-000000000001", expect.objectContaining({ method: "PATCH" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That is not in your bag any more.");
    // The bag is read again, so the drawer ends on what the store really holds.
    await waitFor(() => expect(f).toHaveBeenLastCalledWith("/api/bag", expect.objectContaining({ method: "GET" })));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Bag, 1 piece", hidden: true })).toHaveLength(2));
  });

  it("sends quick taps one after another and never shows the number going back", async () => {
    document.cookie = "nv_bh=1";
    let answerFirst: (r: Response) => void = () => {};
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer(bagOf([line()])))
      .mockReturnValueOnce(new Promise<Response>((resolve) => (answerFirst = resolve)))
      .mockResolvedValueOnce(answer(bagOf([line({ quantity: 3 })])));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    const more = screen.getByRole("button", { name: "One more Ranch Felt Cowboy Hat" });
    await userEvent.click(more);
    await userEvent.click(more);
    // Both taps show at once; the second waits for the first answer before it is sent.
    expect(screen.getByRole("dialog")).toHaveTextContent("3");
    expect(f).toHaveBeenCalledTimes(2);
    await act(async () => answerFirst(answer(bagOf([line({ quantity: 2 })]))));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(3));
    expect(f.mock.calls[2][1]).toEqual(expect.objectContaining({ method: "PATCH", body: JSON.stringify({ quantity: 3 }) }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Bag, 3 pieces", hidden: true })).toHaveLength(2));
    expect(screen.queryAllByRole("button", { name: "Bag, 2 pieces", hidden: true })).toHaveLength(0);
  });

  it("reads the bag again when it opens, unless it was just read", async () => {
    document.cookie = "nv_bh=1";
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer(bagOf([line()])))
      .mockResolvedValueOnce(answer(bagOf([line({ note: "price_changed", price_added_paise: 299900 })])));
    vi.stubGlobal("fetch", f);
    const start = Date.now();
    render(<Page />);
    await screen.findAllByRole("button", { name: "Bag, 1 piece" });
    const now = vi.spyOn(Date, "now").mockReturnValue(start + 60_000);
    await userEvent.click(screen.getAllByRole("button", { name: "Bag, 1 piece" })[0]);
    expect(await screen.findByText("The price changed from ₹2,999 since you added it.")).toBeInTheDocument();
    expect(f).toHaveBeenCalledTimes(2);
    now.mockRestore();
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
    expect(noteWords(line({ note: "batch_full", batch: { label: "Batch 01", dispatch_by: "2027-01-15" } }))).toBe("Every piece of Batch 01 is reserved.");
    expect(noteWords(line({ note: "batch_closed" }))).toBe("Reservations for this piece are closed for now.");
    expect(noteWords(line())).toBeNull();
  });
  it("leaves a line whose batch is full or closed out of the count and the subtotal", () => {
    const b = totals([line(), line({ id: "x", note: "batch_full" }), line({ id: "y", note: "batch_closed" })]);
    expect(b.count).toBe(1);
    expect(b.subtotal_paise).toBe(349900);
  });
});

describe("the bag with accounts", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.cookie = "nv_ah=; max-age=0";
  });

  it("tells a guest once, quietly, that signing in keeps the bag on every device", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer(bagOf([line()]))));
    const first = render(<Page signInOn />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    const link = await screen.findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/sign-in?next=%2Fproducts%2Franch-hat");
    expect(screen.getByRole("dialog")).toHaveTextContent("to keep your bag on every device.");
    first.unmount();
    // Seen once: never again on this browser.
    render(<Page signInOn />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Your bag is kept on this device for 30 days.");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("says nothing about signing in when sign in is off, or to a signed in shopper", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer(bagOf([line()]))));
    const off = render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    off.unmount();
    document.cookie = "nv_ah=abc123";
    render(<Page signInOn />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Your bag is kept with your account for 30 days");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("says once, even later, when signing in left some pieces from this device out", async () => {
    document.cookie = "nv_bh=1";
    // Only the first read (the header's, on page load) says so; the drawer reads the bag again when it opens.
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer({ ...bagOf([line()]), merge_full: true }))
      .mockImplementation(async () => answer(bagOf([line()])));
    vi.stubGlobal("fetch", f);
    const first = render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(await screen.findByText("Some pieces from this device could not be added.", { exact: false })).toHaveAttribute("role", "status");
    first.unmount();
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await screen.findByRole("dialog");
    expect(screen.queryByText(/Some pieces from this device could not be added/)).toBeNull();
  });

  it("shows no price for a piece that is gone, and no dispatch day when the batch has none", async () => {
    document.cookie = "nv_bh=1";
    const lines = [line({ note: "gone", price_paise: 0, max: 0 }), line({ id: "bbbbbbbb-0000-4000-8000-000000000002", batch: { label: "Batch 01", dispatch_by: null } })];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer({ ...totals(lines) })));
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent("₹0");
    expect(within(dialog).getByText("Batch 01")).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent("dispatched by");
  });
});

// Phase 7, 7b2: the code box in the bag.
describe("a redeem code in the bag", () => {
  const withCode = (b: Bag, code: string, perLine: number): Bag => {
    const lines = b.lines.map((l) => ({ ...l, discount_paise: perLine * l.quantity }));
    const saving = lines.reduce((n, l) => n + l.discount_paise, 0);
    return { ...b, lines, code, code_keep: true, discount_paise: saving, total_paise: b.subtotal_paise - saving };
  };

  it("says why a wrong code gives nothing, beside the field, and keeps nothing", async () => {
    document.cookie = "nv_bh=1";
    const wrong = { ...bagOf([line()]), code_tried: "NOPE1234", code_problem: "That code does not work. Check the letters, or it may have ended." };
    const f = vi.fn().mockResolvedValueOnce(answer(bagOf([line()]))).mockResolvedValueOnce(answer(wrong));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await userEvent.click(screen.getByRole("button", { name: "Have a code?" }));
    // Apply with nothing typed asks for the code, and sends nothing.
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Please type the code first.");
    expect(f).toHaveBeenCalledTimes(1);
    // A space typed in the code never lands, so "nope 1234" is sent as one word.
    await userEvent.type(screen.getByLabelText("Code"), "nope 1234{Enter}");
    expect(f).toHaveBeenLastCalledWith("/api/bag/code", expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "nope1234" }) }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code does not work.");
    expect(screen.getByLabelText("Code")).toHaveValue("nope1234");
    expect(screen.queryByText("Saving")).toBeNull();
  });

  it("shows the code with its saving on the line and in the sums, and Remove takes it away", async () => {
    document.cookie = "nv_bh=1";
    const plain = bagOf([line()]);
    const f = vi
      .fn()
      .mockResolvedValueOnce(answer(plain))
      .mockResolvedValueOnce(answer(withCode(plain, "WELCOME10", 34900)))
      .mockResolvedValueOnce(answer(plain));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    await userEvent.click(screen.getByRole("button", { name: "Have a code?" }));
    await userEvent.type(screen.getByLabelText("Code"), "welcome10{Enter}");
    const dialog = screen.getByRole("dialog");
    // Said once to a screen reader, from the box's own live region, and shown as the code with Remove.
    expect(await within(dialog).findByText("Code WELCOME10 applied.")).toHaveAttribute("role", "status");
    expect(await within(dialog).findByRole("button", { name: "Remove the code WELCOME10" })).toHaveFocus();
    expect(within(dialog).getByText("Saving")).toBeInTheDocument();
    expect(within(dialog).getByText("−₹349")).toBeInTheDocument();
    // The line shows its old price struck through and the new one; the total is the new one.
    expect(within(dialog).getAllByText("₹3,150").length).toBe(2);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove the code WELCOME10" }));
    expect(f).toHaveBeenLastCalledWith("/api/bag/code", expect.objectContaining({ method: "DELETE" }));
    await waitFor(() => expect(within(dialog).queryByText("Saving")).toBeNull());
    // Focus moves to "Have a code?", so a keyboard shopper carries on from the same place.
    expect(await within(dialog).findByRole("button", { name: "Have a code?" })).toHaveFocus();
    expect(within(dialog).getByText("Code removed.")).toBeInTheDocument();
  });

  it("keeps a code that gives nothing yet, with why, and a way to remove it", async () => {
    document.cookie = "nv_bh=1";
    const held = { ...bagOf([line()]), code_tried: "BIG500", code_problem: "Add ₹1,501 more to use this code.", code_keep: true };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(answer(held)));
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(screen.getByText("BIG500")).toBeInTheDocument();
    expect(screen.getByText("Add ₹1,501 more to use this code.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove the code BIG500" })).toBeInTheDocument();
  });

  // G2: the codes a shopper may use, shown by the bag itself.
  const offer = (code: string, saves: number, over = {}) => ({ code, saves_paise: saves, short_paise: 0, first_order: false, ...over });

  it("shows the best code by itself, uses it in one tap, and keeps the rest folded", async () => {
    document.cookie = "nv_bh=1";
    const plain = { ...bagOf([line()]), offers: [offer("WELCOME10", 34900, { first_order: true }), offer("HAT200", 20000), offer("BIG500", 0, { short_paise: 100000 })] };
    const f = vi.fn().mockResolvedValueOnce(answer(plain)).mockResolvedValueOnce(answer(withCode(plain, "WELCOME10", 34900)));
    vi.stubGlobal("fetch", f);
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    const codes = screen.getByRole("list", { name: "Codes for this bag" });
    expect(within(codes).getAllByRole("listitem")).toHaveLength(1);
    expect(codes).toHaveTextContent("WELCOME10 saves you ₹349 on your first order");
    await userEvent.click(screen.getByRole("button", { name: "Show 2 more codes" }));
    expect(within(codes).getAllByRole("listitem")).toHaveLength(3);
    // One the bag is short of says how much more, and cannot be used yet.
    expect(codes).toHaveTextContent("Add ₹1,000 more to use BIG500");
    expect(screen.queryByRole("button", { name: "Use the code BIG500" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Use the code WELCOME10" }));
    expect(f).toHaveBeenLastCalledWith("/api/bag/code", expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "WELCOME10" }) }));
    expect(await screen.findByRole("button", { name: "Remove the code WELCOME10" })).toHaveFocus();
  });

  it("offers a better code to use instead of the one in use, never both", async () => {
    document.cookie = "nv_bh=1";
    const held = { ...withCode(bagOf([line()]), "HAT200", 20000), offers: [offer("WELCOME10", 34900)] };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(answer(held)));
    render(<Page />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Bag, 1 piece" }))[0]);
    expect(screen.getByRole("button", { name: "Remove the code HAT200" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use instead the code WELCOME10" })).toHaveTextContent("Use instead");
  });

  it("moves the saving with the pieces at once, before the store answers", () => {
    const b = withCode(bagOf([line({ quantity: 2 })]), "WELCOME10", 34900);
    const more = totals(b.lines.map((l) => ({ ...l, quantity: 3, discount_paise: 34900 * 3 })), b);
    expect(more.code).toBe("WELCOME10");
    expect(more.discount_paise).toBe(104700);
    expect(more.total_paise).toBe(3 * 349900 - 104700);
  });
});
