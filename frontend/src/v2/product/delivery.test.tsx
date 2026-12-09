import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fixtureProduct } from "@/test/fixtures";

import { DeliveryDates } from "./delivery";

const arrival = { arrive_from: "2026-11-25", arrive_by: "2026-12-02" };

/** The pin code route answering one place, or a status. */
function pinRoute(answer: { city: string } | number) {
  const fetch = vi.fn(async () => (typeof answer === "number" ? new Response("{}", { status: answer }) : Response.json({ pincode: "141001", ...answer })));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("when the piece arrives", () => {
  it("says the days for a piece ready to ship", () => {
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    expect(screen.getByText(/Arrives between/)).toHaveTextContent("Arrives between Wed 25 Nov and Wed 2 Dec");
  });

  it("says nothing for a pre-order, a sold out piece, or when the store cannot say", () => {
    const { container, rerender } = render(<DeliveryDates product={fixtureProduct({ sell_state: "preorder" })} arrival={arrival} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeliveryDates product={fixtureProduct({ sell_state: "ready", stock: "sold_out" })} arrival={arrival} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("checks a pin code, names the town and keeps it for the next page", async () => {
    pinRoute({ city: "Hyderabad" });
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    await userEvent.click(screen.getByRole("button", { name: "Check your pin code" }));
    await userEvent.type(screen.getByLabelText("Pin code"), "14a1001");
    await userEvent.click(screen.getByRole("button", { name: "Check" }));
    expect(await screen.findByText("Delivering to Hyderabad 141001")).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem("norave.pin") ?? "")).toEqual({ pin: "141001", city: "Hyderabad" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Change" })).toHaveFocus());
  });

  it("says plainly when a pin code is short, unknown or cannot be checked", async () => {
    const fetch = pinRoute(404);
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    await userEvent.click(screen.getByRole("button", { name: "Check your pin code" }));
    await userEvent.type(screen.getByLabelText("Pin code"), "1410{Enter}");
    expect(screen.getByRole("alert")).toHaveTextContent("six digits");
    expect(fetch).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Pin code"), "01{Enter}");
    // The alert is already on screen with the last words, so wait for the new words, not for an alert.
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not find this pin code"));
    pinRoute(503);
    await userEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Please try again"));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Check your pin code" })).toBeInTheDocument();
  });

  it("shows the pin code checked before on this device", async () => {
    window.localStorage.setItem("norave.pin", JSON.stringify({ pin: "141001", city: "Hyderabad" }));
    const fetch = pinRoute({ city: "Hyderabad" });
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    expect(await screen.findByText("Delivering to Hyderabad 141001")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
