import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { markSignInFromCheckout } from "@/features/checkout/use-checkout-steps";

import { EmailSignIn } from "./email-sign-in";

const leaveSignIn = vi.fn();
const replace = vi.fn();
const router = { refresh: vi.fn(), replace };
vi.mock("./send", async (importOriginal) => ({ ...(await importOriginal<typeof import("./send")>()), leaveSignIn: (p: string) => leaveSignIn(p) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const cookie = (name: string, on: boolean) => (document.cookie = `${name}=1; path=/${on ? "" : "; max-age=0"}`);
const answers = (body: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }));

beforeEach(() => {
  leaveSignIn.mockReset();
  replace.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  cookie("nv_bh", false);
  cookie("nv_ah", false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sign in keeps the shopper's path", () => {
  it("comes back to the code after the page loads again, until the code has run out or another email is wanted", async () => {
    answers({ sent: true });
    const first = render(<EmailSignIn next="/checkout" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    await screen.findByLabelText("Code");
    first.unmount();

    const again = render(<EmailSignIn next="/checkout" lead />);
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
    expect(screen.getByText("shopper@example.com")).toBeInTheDocument();
    again.unmount();

    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 10 * 60_000);
    const late = render(<EmailSignIn next="/checkout" lead />);
    expect(screen.queryByLabelText("Code")).toBeNull();
    late.unmount();
    vi.mocked(Date.now).mockRestore();

    render(<EmailSignIn next="/checkout" lead />);
    await userEvent.click(await screen.findByRole("button", { name: "Use another email" }));
    expect(sessionStorage.getItem("nv-code-sent")).toBeNull();
  });

  it("goes on to checkout from the home page and the bag when that is where they were heading", () => {
    markSignInFromCheckout();
    render(<EmailSignIn next="/" lead />).unmount();
    expect(replace).not.toHaveBeenCalled(); // nothing in the bag
    cookie("nv_bh", true);
    render(<EmailSignIn next="/products/hat" lead />).unmount();
    expect(replace).not.toHaveBeenCalled(); // they come back to the piece
    render(<EmailSignIn next="/" lead />).unmount();
    render(<EmailSignIn next="/bag" lead />).unmount();
    expect(replace.mock.calls).toEqual([["/sign-in?next=%2Fcheckout"], ["/sign-in?next=%2Fcheckout"]]);
  });

  it("leaves a shopper who never tapped Checkout where they are", () => {
    cookie("nv_bh", true);
    render(<EmailSignIn next="/" lead />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("asks the server again once another tab signed in, but not over the password offer", async () => {
    answers({ next: "/checkout", is_new: false, has_password: false });
    sessionStorage.setItem("nv-code-sent", `${Date.now()} shopper@example.com`);
    render(<EmailSignIn next="/checkout" lead />);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(leaveSignIn).not.toHaveBeenCalled();
    cookie("nv_ah", true);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(leaveSignIn).toHaveBeenCalledWith(window.location.pathname + window.location.search);
    leaveSignIn.mockReset();
    fireEvent.change(await screen.findByLabelText("Code"), { target: { value: "123456" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Set a password" })).toBeInTheDocument());
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(leaveSignIn).not.toHaveBeenCalled();
  });

  it("checks a code corrected while the wrong one was still being checked", async () => {
    let refuse: (answer: unknown) => void = () => {};
    const f = vi.fn().mockReturnValueOnce(new Promise((r) => (refuse = r))).mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ next: "/checkout", is_new: false, has_password: true }) });
    vi.stubGlobal("fetch", f);
    sessionStorage.setItem("nv-code-sent", `${Date.now()} shopper@example.com`);
    render(<EmailSignIn next="/checkout" lead />);
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "111111" } });
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "123456" } });
    refuse({ ok: false, status: 422, json: async () => ({ error: { code: "CODE_WRONG", message: "That code is not right." } }) });
    await waitFor(() => expect(leaveSignIn).toHaveBeenCalledWith("/checkout"));
    expect(JSON.parse(f.mock.calls[1][1].body as string)).toEqual({ code: "123456" });
  });
});
