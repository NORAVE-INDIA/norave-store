import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sendAccount } from "@/features/account/send";
import type { Summary } from "@/lib/api/checkout";
import { CHECKOUT_WORDS } from "@/lib/checkout-words";

import { Categories } from "@/v2/frame/categories";

import { CheckoutView, newKey } from "./checkout-view";
import { markSignInFromCheckout } from "./use-checkout-steps";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/checkout" }));
vi.mock("@/features/account/send", () => ({ goSignInAgain: vi.fn(), goTo: vi.fn(), sendAccount: vi.fn() }));
vi.mock("./order-card", () => ({ OrderBar: () => null, OrderCard: () => null, PlanSum: () => null }));

const summary: Summary = {
  plan: { lines: [], left_out: 0, subtotal_paise: 349900, discount_paise: 0, total_paise: 349900, code: "", code_tried: "", code_problem: "" },
  addresses: [
    {
      id: "a1",
      full_name: "Asha Rao",
      phone: "9876543210",
      line1: "12 Hill Road",
      line2: "",
      landmark: "",
      city: "Pune",
      state_code: "MH",
      pincode: "411001",
      note: "",
      gstin: "",
      is_default: true,
    },
  ],
  email: "asha@example.invalid",
  name: "Asha Rao",
  states: [{ code: "MH", name: "Maharashtra" }],
  test: false,
};

// Checkout's steps sit in the header (owner, 19 Dec 2026), so each view is drawn under the header's lower row.
const withHeader = (view: ReactElement) => (
  <>
    <Categories nav={[]} />
    {view}
  </>
);
const current = () => screen.getAllByRole("button").find((b) => b.getAttribute("aria-current") === "step")?.textContent;
const tab = (name: string) => screen.getByRole("button", { name: new RegExp(`^\\d\\d${name}$`) });

afterEach(() => history.replaceState(null, "", "/checkout"));

// The browser scrolls the step that opens to the top; jsdom has no scrolling, so this records which element went.
const scrolled = vi.fn();
Element.prototype.scrollIntoView = scrolled;

describe("CheckoutView one step at a time (the new store)", () => {
  it("starts the first address with the account's name, and opens on the saved ones when there are some (U1)", () => {
    history.replaceState(null, "", "/checkout");
    const { unmount } = render(withHeader(<CheckoutView summary={{ ...summary, addresses: [] }} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(screen.getByLabelText("Full name")).toHaveValue("Asha Rao");
    unmount();
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(screen.queryByLabelText("Full name")).toBeNull();
  });

  it("opens on Address, then Continue opens Pay with the address in one line, and Change or Back returns", async () => {
    history.replaceState(null, "", "/checkout");
    scrolled.mockClear();
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));

    expect(current()).toContain("Address");
    expect(screen.getByRole("radio", { name: /Asha Rao/ })).toBeChecked();
    expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
    // Only the open step shows: the email belongs to You.
    expect(screen.queryByText("asha@example.invalid")).toBeNull();

    // Continue from the bar at the foot, the step's top scrolled out of sight above: the new step's top comes up.
    const step = document.getElementById("checkout-step")!;
    const above = vi.spyOn(step, "getBoundingClientRect").mockReturnValue({ top: -400, bottom: 900 } as DOMRect);
    fireEvent.click(screen.getAllByRole("button", { name: "Continue" })[0]);
    expect(current()).toContain("Pay");
    expect(window.location.hash).toBe("#pay");
    expect(screen.getAllByRole("button", { name: "Pay ₹3,499" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText(/Delivering to/)).toHaveTextContent("Delivering to Asha Rao, Pune 411001");
    expect(document.activeElement?.id).toBe("step-3");
    expect(scrolled.mock.contexts.at(-1)).toHaveProperty("id", "checkout-step");
    expect(scrolled).toHaveBeenLastCalledWith({ block: "start" });
    above.mockRestore();

    // Change goes back through the browser, so Back and Change agree; a step whose top is in sight stays just where it is.
    scrolled.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Change the address" })));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Asha Rao/ })).toBeInTheDocument());
    expect(current()).toContain("Address");
    expect(document.activeElement?.id).toBe("step-2");
    expect(scrolled).not.toHaveBeenCalled();

    // Forward to Pay while a new address is being written keeps the form open, so the shopper is never stuck.
    fireEvent.click(screen.getByRole("button", { name: "Add a new address" }));
    act(() => {
      history.pushState(null, "", "#pay");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(current()).toContain("Address");
    expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
  });

  it("switches the open step from the tabs, one step at a time", async () => {
    history.replaceState(null, "", "/checkout");
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));

    fireEvent.click(tab("You"));
    expect(current()).toContain("You");
    expect(window.location.hash).toBe("#you");
    expect(screen.getByText("asha@example.invalid")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(document.activeElement?.id).toBe("step-1");

    fireEvent.click(tab("Pay"));
    expect(current()).toContain("Pay");
    expect(window.location.hash).toBe("#pay");
    expect(screen.queryByText("asha@example.invalid")).toBeNull();

    // Address is the page itself, so its tab goes back rather than adding another entry.
    await act(async () => fireEvent.click(tab("Address")));
    await waitFor(() => expect(current()).toContain("Address"));
    expect(window.location.hash).toBe("");
    expect(screen.getByRole("radio", { name: /Asha Rao/ })).toBeChecked();
  });

  it("keeps Pay open when Back is pressed while a payment is under way", async () => {
    // The payment never answers, so it stays under way.
    vi.mocked(sendAccount).mockReturnValue(new Promise(() => {}));
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    fireEvent.click(screen.getAllByRole("button", { name: "Continue" })[0]);
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Pay ₹3,499" })[0]));
    expect(screen.getByRole("button", { name: "Change the address" })).toBeDisabled();
    act(() => {
      history.replaceState(null, "", "/checkout");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(current()).toContain("Pay");
    expect(window.location.hash).toBe("#pay");
  });

  it("starts at Address again after a reload on Pay", () => {
    history.replaceState(null, "", "/checkout#pay");
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(current()).toContain("Address");
    expect(window.location.hash).toBe("");
  });

  it("opens on You just after signing in from checkout, once, and Continue goes on to Address (U1)", async () => {
    history.replaceState(null, "", "/checkout");
    markSignInFromCheckout();
    const { unmount } = render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(current()).toContain("You");
    expect(window.location.hash).toBe("");
    expect(screen.getByText("asha@example.invalid")).toBeInTheDocument();
    expect(document.activeElement?.id).toBe("step-1");
    const entries = history.length;
    fireEvent.click(screen.getAllByRole("button", { name: "Continue" })[0]);
    expect(current()).toContain("Address");
    // Address is the page itself: going on from You adds nothing to Back.
    expect(history.length).toBe(entries);
    unmount();
    // The mark is spent: the next checkout opens on Address as usual.
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(current()).toContain("Address");
  });

  it("opens on Address when the sign in from checkout was left long ago (U1)", () => {
    history.replaceState(null, "", "/checkout");
    sessionStorage.setItem("norave.checkout-from-sign-in", String(Date.now() - 31 * 60_000));
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    expect(current()).toContain("Address");
    expect(window.location.hash).toBe("");
    expect(sessionStorage.getItem("norave.checkout-from-sign-in")).toBeNull();
  });

  it("opens Address with the reason when the Pay tab is tapped before an address is chosen", async () => {
    history.replaceState(null, "", "/checkout");
    render(withHeader(<CheckoutView summary={{ ...summary, addresses: [] }} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    fireEvent.click(tab("You"));
    expect(current()).toContain("You");
    await act(async () => fireEvent.click(tab("Pay")));
    await waitFor(() => expect(current()).toContain("Address"));
    expect(screen.getByRole("alert")).toHaveTextContent("Fill in the address, then tap Deliver here.");
    expect(window.location.hash).toBe("");
  });

  it("goes back once when Address is tapped twice before the page moved, never out of checkout", async () => {
    history.replaceState(null, "", "/checkout");
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    fireEvent.click(tab("Pay"));
    const back = vi.spyOn(history, "back");
    act(() => {
      fireEvent.click(tab("Address"));
      fireEvent.click(screen.getByRole("button", { name: "Change the address" }));
    });
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(current()).toContain("Address"));
    back.mockRestore();
  });

  it("keeps an address half written while You is looked at, and Continue on You still works", async () => {
    history.replaceState(null, "", "/checkout");
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    fireEvent.click(screen.getByRole("button", { name: "Add a new address" }));
    fireEvent.change(screen.getByRole("textbox", { name: /full name/i }), { target: { value: "Meera Iyer" } });

    // Pay waits for the form and says so on Address itself.
    fireEvent.click(tab("Pay"));
    expect(current()).toContain("Address");
    expect(screen.getByRole("alert")).toHaveTextContent("Save or cancel the address first.");

    fireEvent.click(tab("You"));
    expect(screen.queryByRole("textbox", { name: /full name/i })).toBeNull();
    const onward = screen.getAllByRole("button", { name: "Continue" });
    for (const b of onward) expect(b).toBeEnabled();
    await act(async () => fireEvent.click(onward[0]));
    await waitFor(() => expect(current()).toContain("Address"));
    expect(screen.getByRole("textbox", { name: /full name/i })).toHaveValue("Meera Iyer");
  });

  it("asks for an address before Pay when there is none to choose", () => {
    render(withHeader(<CheckoutView summary={{ ...summary, addresses: [] }} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    // The new address form is open, so Continue waits for it.
    for (const b of screen.getAllByRole("button", { name: "Continue" })) expect(b).toBeDisabled();
    expect(screen.getByText("Fill in the address, then tap Deliver here.")).toBeInTheDocument();
  });

  it("puts the focus on the chosen address when the address form closes", () => {
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} stepped />));
    fireEvent.click(screen.getByRole("button", { name: "Add a new address" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("radio", { name: /Asha Rao/ })).toHaveFocus();
  });
});

describe("CheckoutView as today", () => {
  it("shows every step at once, Pay beside the address", () => {
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    expect(screen.getByRole("radio", { name: /Asha Rao/ })).toBeChecked();
    expect(screen.getAllByRole("button", { name: "Pay ₹3,499" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(screen.getByText("We send the order and its updates to this email.")).toBeInTheDocument();
  });

  it("gives the pre-order promise at Pay only when the bag holds a piece from a batch (U6)", () => {
    const line = { name: "Classic Belt", size: "32", colour: "Black", quantity: 1, price_paise: 349900, total_paise: 349900, preorder: false, promise: "", discount_paise: 0, slug: "classic-belt", image: null };
    const promise = /every rupee comes back to you/;
    const { unmount } = render(withHeader(<CheckoutView summary={{ ...summary, plan: { ...summary.plan, lines: [line] } }} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    expect(screen.queryByText(promise)).toBeNull();
    unmount();
    render(withHeader(<CheckoutView summary={{ ...summary, plan: { ...summary.plan, lines: [line, { ...line, preorder: true, batch_number: 1 }] } }} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    expect(screen.getByText(promise)).toBeInTheDocument();
  });
});

describe("a gift at Pay (U7)", () => {
  it("opens a note with the house line when switched on, and Pay sends the gift with its note", async () => {
    vi.mocked(sendAccount).mockResolvedValue({ ok: false, status: 409, code: "BAG_CHANGED", message: "Your bag changed.", fields: {} } as never);
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    const gift = screen.getByRole("switch", { name: "This is a gift" });
    expect(gift).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByLabelText("A note for the card, if you like")).toBeNull();
    fireEvent.click(gift);
    expect(gift).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(CHECKOUT_WORDS.gift_line)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("A note for the card, if you like"), { target: { value: "Happy birthday, Riya." } });
    expect(screen.getByText("21 of 200 letters")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Pay ₹3,499" })[0]);
    await waitFor(() => expect(sendAccount).toHaveBeenCalled());
    expect(vi.mocked(sendAccount).mock.calls.at(-1)?.[2]).toMatchObject({ gift: true, gift_note: "Happy birthday, Riya." });
  });

  it("holds Pay while the note is longer than the card, and brings the reason into sight", () => {
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    fireEvent.click(screen.getByRole("switch", { name: "This is a gift" }));
    scrolled.mockClear();
    fireEvent.change(screen.getByLabelText("A note for the card, if you like"), { target: { value: "a\nb\nc\nd\ne" } });
    expect(screen.getByText("5 lines, the card holds 4")).toBeInTheDocument();
    expect(scrolled.mock.contexts.at(-1)).toHaveTextContent("5 lines, the card holds 4");
    for (const b of screen.getAllByRole("button", { name: "Pay ₹3,499" })) expect(b).toBeDisabled();
  });

  it("keeps the same Pay key when the note changes only by spaces, and a new one for new words", async () => {
    vi.mocked(sendAccount).mockClear();
    vi.mocked(sendAccount).mockResolvedValue({ ok: false, status: 409, code: "BAG_CHANGED", message: "Your bag changed.", fields: {} } as never);
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    fireEvent.click(screen.getByRole("switch", { name: "This is a gift" }));
    const note = screen.getByLabelText("A note for the card, if you like");
    const keys: string[] = [];
    for (const value of ["For you", "For you  ", "For you, always"]) {
      fireEvent.change(note, { target: { value } });
      fireEvent.click(screen.getAllByRole("button", { name: "Pay ₹3,499" })[0]);
      await waitFor(() => expect(sendAccount).toHaveBeenCalledTimes(keys.length + 1));
      keys.push((vi.mocked(sendAccount).mock.calls.at(-1)?.[2] as { key: string }).key);
    }
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("sends no gift when the switch is off", async () => {
    vi.mocked(sendAccount).mockClear();
    vi.mocked(sendAccount).mockResolvedValue({ ok: false, status: 409, code: "BAG_CHANGED", message: "Your bag changed.", fields: {} } as never);
    render(withHeader(<CheckoutView summary={summary} brand="NORAVÉ" words={CHECKOUT_WORDS} />));
    fireEvent.click(screen.getAllByRole("button", { name: "Pay ₹3,499" })[0]);
    await waitFor(() => expect(sendAccount).toHaveBeenCalled());
    expect(vi.mocked(sendAccount).mock.calls.at(-1)?.[2]).not.toHaveProperty("gift");
  });
});

describe("the checkout key", () => {
  it("is made on a phone opening the store over the Wi-Fi address, where randomUUID does not exist", () => {
    vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const a = newKey();
      expect(a).toMatch(/^[0-9a-f]{32}$/);
      expect(newKey()).not.toBe(a);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
