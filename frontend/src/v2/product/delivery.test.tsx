import { render as plain, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { fixtureProduct } from "@/test/fixtures";

import { DeliveryDates } from "./delivery";

const arrival = { arrive_from: "2026-11-25", arrive_by: "2026-12-02" };

const render = (ui: React.ReactElement) => plain(ui, { wrapper: BagProvider });

/** The pin code route answering one place, or a status; the day for a pin code answers `to`, or 204 by default. */
function pinRoute(answer: { city: string } | number, to?: object) {
  const fetch = vi.fn(async (url: string) => {
    if (url.startsWith("/api/delivery/")) return to ? Response.json(to) : new Response(null, { status: 204 });
    return typeof answer === "number" ? new Response("{}", { status: answer }) : Response.json({ pincode: "141001", ...answer });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
const placesAsked = (fetch: ReturnType<typeof pinRoute>) => fetch.mock.calls.filter(([url]) => url.startsWith("/api/pincodes/"));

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
    expect(placesAsked(fetch)).toHaveLength(0);
    await userEvent.type(screen.getByLabelText("Pin code"), "01{Enter}");
    // The alert is already on screen with the last words, so wait for the new words, not for an alert.
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("could not find this pin code"));
    pinRoute(503);
    await userEvent.click(screen.getByRole("button", { name: "Check" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Please try again"));
    await userEvent.keyboard("{Escape}");
    // The field closes with its leaving motion first, so wait for the button to come back.
    expect(await screen.findByRole("button", { name: "Check your pin code" })).toBeInTheDocument();
  });

  it("still closes with Esc after a slow check, as the Check button keeps the keyboard's place", async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (answer = r))));
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    await userEvent.click(screen.getByRole("button", { name: "Check your pin code" }));
    await userEvent.type(screen.getByLabelText("Pin code"), "141001");
    const check = screen.getByRole("button", { name: "Check" });
    await userEvent.click(check);
    await waitFor(() => expect(check).toHaveAttribute("aria-busy", "true"));
    await userEvent.click(check); // a second tap meanwhile asks nothing more
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(check).toBeEnabled();
    expect(check).toHaveFocus();
    answer(new Response("{}", { status: 503 }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please try again");
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Check your pin code" })).toBeInTheDocument();
  });

  it("shows the pin code checked before on this device", async () => {
    window.localStorage.setItem("norave.pin", JSON.stringify({ pin: "141001", city: "Hyderabad" }));
    const fetch = pinRoute({ city: "Hyderabad" });
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    expect(await screen.findByText("Delivering to Hyderabad 141001")).toBeInTheDocument();
    expect(placesAsked(fetch)).toHaveLength(0);
  });

  it("gives the day the courier reaches the pin code, and keeps the general days when the store cannot say", async () => {
    window.localStorage.setItem("norave.pin", JSON.stringify({ pin: "141001", city: "Hyderabad" }));
    const fetch = pinRoute({ city: "Hyderabad" }, { reaches: true, arrive_by: "2026-11-27" });
    const { unmount } = render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    expect(await screen.findByText(/Arrives by/)).toHaveTextContent("Arrives by Fri 27 Nov");
    expect(fetch).toHaveBeenCalledWith("/api/delivery/141001");
    unmount();
    pinRoute({ city: "Hyderabad" });
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    await waitFor(() => expect(screen.getByText(/Arrives between/)).toHaveTextContent("Arrives between Wed 25 Nov and Wed 2 Dec"));
  });

  it("says the team arranges it when no courier reaches the pin code", async () => {
    window.localStorage.setItem("norave.pin", JSON.stringify({ pin: "900001", city: "Far Town" }));
    pinRoute({ city: "Far Town" }, { reaches: false });
    render(<DeliveryDates product={fixtureProduct({ sell_state: "ready" })} arrival={arrival} />);
    expect(await screen.findByText(/arranges delivery to this pin code/)).toBeInTheDocument();
    expect(screen.queryByText(/Arrives/)).not.toBeInTheDocument();
  });
});
