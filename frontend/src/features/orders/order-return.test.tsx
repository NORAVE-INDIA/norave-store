import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type OrderPage, orderPageSchema } from "@/lib/api/checkout";

import { OrderReturn } from "./order-return";
import { requestOf } from "./return-sheet";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

const BOOT = "0190a5c4-0000-7000-8000-00000000000a";
const LARGE = "0190a5c4-0000-7000-8000-00000000000b";
const BELT = "0190a5c4-0000-7000-8000-00000000000c";

function order(change: Partial<Record<string, unknown>> = {}): OrderPage {
  const line = (variant: string, name: string, sizes: unknown[]) => ({
    name, size: "M", colour: "", quantity: 1, price_paise: 149900, total_paise: 149900, preorder: false, piece_numbers: [], promise: "",
    variant_id: variant, sizes,
  });
  return orderPageSchema.parse({
    number: "NRV-1001", status: "delivered", total_paise: 299800, test: false, placed_at: "2026-12-01T10:00:00Z", pieces: 2, refund: "",
    subtotal_paise: 299800, delivery_paise: 0, delivered_at: "2026-12-05T10:00:00Z", can_return: true, return_until: "2026-12-12T18:30:00Z",
    lines: [line(BOOT, "Ranch Boot", [{ variant_id: LARGE, size: "L", available: true }]), line(BELT, "Classic Belt", [])],
    returns: [],
    ...change,
  });
}

describe("requestOf", () => {
  const lines = order().lines;
  it("needs a reason, a size for an exchange and a photo for a damaged piece", () => {
    expect(requestOf(lines, {}, [])).toBeNull();
    expect(requestOf(lines, { [BOOT]: { reason: "", size: "" } }, [])).toBeNull();
    expect(requestOf(lines, { [BOOT]: { reason: "size", size: "" } }, [])).toBeNull();
    expect(requestOf(lines, { [BOOT]: { reason: "size", size: LARGE } }, [])).toEqual({
      lines: [{ variant_id: BOOT, quantity: 1, reason: "size", new_variant_id: LARGE }],
      photos: [],
    });
    expect(requestOf(lines, { [BELT]: { reason: "damaged", size: "" } }, [])).toBeNull();
    expect(requestOf(lines, { [BELT]: { reason: "damaged", size: "" } }, [{ data: "x", preview: "y" }])?.lines).toEqual([
      { variant_id: BELT, quantity: 1, reason: "damaged" },
    ]);
  });
});

describe("Return or exchange on the order page", () => {
  it("asks for another size and says the request is with us", async () => {
    const asked = order({ can_return: false, returns: [{ number: "R-1001", state: "asked", asked_at: "2026-12-06T10:00:00Z", lines: [{ name: "Ranch Boot", size: "M", quantity: 1, reason: "size", new_size: "L" }] }] });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(asked), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<OrderReturn order={order()} />);
    expect(screen.getByText(/until/)).toHaveTextContent("until 12 Dec 2026");
    await userEvent.click(screen.getByRole("button", { name: "Return or exchange" }));
    const send = await screen.findByRole("button", { name: "Send request" });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /Ranch Boot/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Another size" }));
    await userEvent.click(screen.getByRole("radio", { name: "L" }));
    expect(send).toBeEnabled();
    await userEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Request R-1001 is with us."));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ lines: [{ variant_id: BOOT, quantity: 1, reason: "size", new_variant_id: LARGE }], photos: [] });
  });

  it("shows the request when one is already in progress, from a first tap whose answer was lost", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: "RETURN_OPEN", message: "x" } }), { status: 409 })));
    render(<OrderReturn order={order()} />);
    await userEvent.click(screen.getByRole("button", { name: "Return or exchange" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Ranch Boot/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Another size" }));
    await userEvent.click(screen.getByRole("radio", { name: "L" }));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your request is with us."));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for photos for a damaged piece and says when no other size is free", async () => {
    render(<OrderReturn order={order()} />);
    await userEvent.click(screen.getByRole("button", { name: "Return or exchange" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Classic Belt/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Another size" }));
    expect(screen.getByText(/No other size of this piece is free just now/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Damaged" }));
    expect(screen.getByText("Add photos")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send request" })).toBeDisabled();
  });

  it("shows a request with its step, calls it off after a second tap, and shows the refusal's reason", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = { number: "R-1001", asked_at: "2026-12-06T10:00:00Z", lines: [{ name: "Ranch Boot", size: "M", quantity: 1, reason: "size", new_size: "L" }] };
    const { rerender } = render(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "asked" }] })} />);
    expect(screen.getByText("Waiting for our reply")).toBeInTheDocument();
    expect(screen.getByText(/Size M for L/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Call off this request" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, call it off" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ call_off: "R-1001" });
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "refused", refuse_reason: "The piece shows wear.", closed_at: "2026-12-07T10:00:00Z" }] })} />);
    expect(screen.getByText("The piece shows wear.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Call off this request" })).toBeNull();
  });

  it("shows the booked pickup with its day and tracking number, with no call off, then the tracking while it travels", () => {
    const r = { number: "R-1002", asked_at: "2026-12-06T10:00:00Z", lines: [{ name: "Ranch Boot", size: "M", quantity: 1, reason: "size", new_size: "L" }],
      pickup_courier: "Delhivery", pickup_tracking: "1490811234567" };
    const { rerender } = render(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "pickup_booked", pickup_on: "2026-12-11" }] })} />);
    expect(screen.getByText("Pickup booked")).toBeInTheDocument();
    expect(screen.getByText(/Delhivery collects it on Fri 11 Dec\. Tracking number 1490811234567\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Call off this request" })).toBeNull();
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "pickup_booked" }] })} />);
    expect(screen.getByText(/collects it in the next few days/)).toBeInTheDocument();
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "on_its_way" }] })} />);
    expect(screen.getByText("With Delhivery, tracking number 1490811234567.")).toBeInTheDocument();
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...r, state: "arrived" }] })} />);
    expect(screen.getByText("It reached us. We are checking it.")).toBeInTheDocument();
  });

  it("shows a settled request: each piece's outcome, the refund, the exchange order and why a piece was sent back (5b5)", () => {
    const lines = [
      { name: "Ranch Boot", size: "M", quantity: 1, reason: "size", new_size: "L", outcome: "new_size" },
      { name: "Classic Belt", size: "M", quantity: 1, reason: "damaged", outcome: "refund", refund_paise: 149900 },
    ];
    const settled = { number: "R-1003", state: "settled", asked_at: "2026-12-06T10:00:00Z", lines, exchange_number: "NRV-1040", refund: "pending" };
    const { rerender } = render(<OrderReturn order={order({ can_return: false, returns: [settled] })} />);
    expect(screen.getByText("Settled")).toBeInTheDocument();
    expect(screen.getByText(/Size L on its way/)).toBeInTheDocument();
    expect(screen.getByText(/₹1,499 back to you/)).toBeInTheDocument();
    expect(screen.getByText("₹1,499 is on its way back to the way you paid. We email you when it is sent.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "NRV-1040" })).toHaveAttribute("href", "/orders/NRV-1040");
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...settled, refund: "processed" }] })} />);
    expect(screen.getByText(/^₹1,499 has been sent back/)).toBeInTheDocument();
    const back = { ...settled, state: "exchanged", exchange_number: "", refund: "", send_back_reason: "It has been worn, so it cannot be exchanged.",
      lines: [{ ...lines[0], outcome: "send_back" }] };
    rerender(<OrderReturn order={order({ can_return: false, returns: [back] })} />);
    expect(screen.getByText(/Sent back to you/)).toBeInTheDocument();
    expect(screen.getByText("We are sending the Ranch Boot back to you, at our cost. It has been worn, so it cannot be exchanged.")).toBeInTheDocument();
    expect(screen.queryByText(/way you paid/)).toBeNull();
    rerender(<OrderReturn order={order({ can_return: false, returns: [{ ...back, exchange_number: "NRV-1041" }] })} />);
    expect(screen.getByText(/^It comes back to you on order/)).toBeInTheDocument();
    expect(screen.queryByText(/new size/)).toBeNull();
  });

  it("says the window closed once the 7 days are over, and shows nothing on an order not delivered", () => {
    const { rerender, container } = render(<OrderReturn order={order({ can_return: false, returns_closed: true })} />);
    expect(screen.getByText(/closed on/)).toHaveTextContent("closed on 12 Dec 2026");
    rerender(<OrderReturn order={order({ status: "shipped", can_return: false, return_until: null })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
