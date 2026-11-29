import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AddressForm } from "./address-form";

const STATES = [
  { code: "07", name: "Delhi" },
  { code: "36", name: "Telangana" },
];

function answer(body: object) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("typing the pin code", () => {
  it("fills in the city and state", async () => {
    answer({ pincode: "500032", city: "Hyderabad", state_code: "36", state_codes: ["36"] });
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "500032" } });
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Hyderabad"));
    expect(screen.getByText("Telangana")).toBeTruthy();
  });

  it("never overwrites a city the shopper typed", async () => {
    answer({ pincode: "500032", city: "Hyderabad", state_code: "36", state_codes: ["36"] });
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Secunderabad" } });
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "500032" } });
    await waitFor(() => expect(screen.getByText("Telangana")).toBeTruthy());
    expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Secunderabad");
  });

  it("asks nothing until the pin code has six digits", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "50003" } });
    expect(f).not.toHaveBeenCalled();
  });
});
