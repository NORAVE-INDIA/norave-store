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

  it("puts the pin code's city over one already there, so city and state never disagree", async () => {
    // Staging, 11 Dec 2026: City said Pune, the pin code 147202 was typed, State became Punjab and City stayed Pune.
    answer({ pincode: "147202", city: "Patiala", state_code: "03", state_codes: ["03"] });
    render(<AddressForm states={[...STATES, { code: "03", name: "Punjab" }]} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Pune" } });
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "147202" } });
    await waitFor(() => expect(screen.getByText("Punjab")).toBeTruthy());
    expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Patiala");
  });

  it("keeps the city there when the pin code's answer has none", async () => {
    answer({ pincode: "500032", city: "", state_code: "36", state_codes: ["36"] });
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Secunderabad" } });
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "500032" } });
    await waitFor(() => expect(screen.getByText("Telangana")).toBeTruthy());
    expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Secunderabad");
  });

  it("keeps a city the shopper changes after the pin code filled it", async () => {
    answer({ pincode: "500032", city: "Hyderabad", state_code: "36", state_codes: ["36"] });
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.change(screen.getByLabelText("Pin code"), { target: { value: "500032" } });
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("City").value).toBe("Hyderabad"));
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Secunderabad" } });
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

describe("saving with fields to fix", () => {
  it("moves the focus to the first field the store marked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { code: "INVALID", message: "Please check the address.", fields: { phone: "Please add a 10 digit mobile number.", city: "Please add the city." } } }), { status: 422 })),
    );
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.submit(screen.getByLabelText("City").closest("form")!);
    await waitFor(() => expect(screen.getByLabelText("Mobile number, 10 digits after +91")).toHaveFocus());
  });

  it("drops the line about marked fields once none is marked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { code: "INVALID", message: "Please check the address.", fields: { city: "Please add the city." } } }), { status: 422 })),
    );
    render(<AddressForm states={STATES} onSaved={() => {}} next="/checkout" />);
    fireEvent.submit(screen.getByLabelText("City").closest("form")!);
    expect(await screen.findByText("Please check the fields marked above.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Pune" } });
    expect(screen.queryByText("Please check the fields marked above.")).toBeNull();
  });
});
