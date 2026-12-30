import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initialOf } from "./avatar";
import { CodeForm } from "./code-form";
import { EmailSignIn } from "./email-sign-in";
import { PasswordForm } from "./password-form";

const leaveSignIn = vi.fn();
vi.mock("./send", async (importOriginal) => ({ ...(await importOriginal<typeof import("./send")>()), leaveSignIn: (p: string) => leaveSignIn(p) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));

type Reply = { status: number; body: unknown };
/** A fetch that answers each call in turn, and keeps what was sent. */
function replies(...list: Reply[]) {
  const f = vi.fn();
  for (const r of list) f.mockResolvedValueOnce({ ok: r.status < 300, status: r.status, json: async () => r.body });
  vi.stubGlobal("fetch", f);
  return f;
}
const sent = (f: ReturnType<typeof vi.fn>, i: number) => ({ path: f.mock.calls[i][0] as string, body: JSON.parse(f.mock.calls[i][1].body as string) as unknown });

beforeEach(() => {
  leaveSignIn.mockReset();
  sessionStorage.clear(); // a code sent in one test is not waiting in the next
});
afterEach(() => vi.unstubAllGlobals());

describe("sign in with an email", () => {
  it("asks the browser for the shopper's email with one valid hint", () => {
    render(<EmailSignIn next="/" lead />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
  });

  it("checks the email, then sends a code, the same for every email", async () => {
    const f = replies({ status: 200, body: { sent: true } });
    render(<EmailSignIn next="/collections/hats" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(screen.getByRole("alert")).toHaveTextContent("check the email");
    await userEvent.click(screen.getByRole("button", { name: "Use my password instead" }));
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(f).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Email"), ".com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
    expect(screen.getByText("shopper@example.com")).toBeInTheDocument();
    expect(sent(f, 0)).toEqual({ path: "/api/account/email/start", body: { email: "shopper@example.com", next: "/collections/hats" } });
  });

  it("stays on the email with the reason when no code could be sent", async () => {
    replies({ status: 429, body: { error: { code: "RATE_LIMITED", message: "x" } } });
    render(<EmailSignIn next="/" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please wait a moment");
    expect(screen.getByLabelText("Email")).toHaveValue("shopper@example.com");
  });

  it("signs in with a password and goes where the shopper was going", async () => {
    const f = replies({ status: 200, body: { next: "/collections/hats" } });
    render(<EmailSignIn next="/collections/hats" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Use my password instead" }));
    await userEvent.type(await screen.findByLabelText("Password"), "boots and a felt hat");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(leaveSignIn).toHaveBeenCalledWith("/collections/hats"));
    expect(sent(f, 0)).toEqual({ path: "/api/account/password/sign-in", body: { email: "shopper@example.com", password: "boots and a felt hat", next: "/collections/hats" } });
  });

  it("says a wrong password plainly and offers the code", async () => {
    replies({ status: 401, body: { error: { code: "PASSWORD_WRONG", message: "That email and password don't match. Email me a code to sign in." } } });
    render(<EmailSignIn next="/" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Use my password instead" }));
    await userEvent.type(await screen.findByLabelText("Password"), "wrong one here");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("don't match");
    expect(leaveSignIn).not.toHaveBeenCalled();
  });

  it("sends a code when the password is left empty, then offers a password to an account without one", async () => {
    const f = replies(
      { status: 200, body: { sent: true } },
      { status: 200, body: { next: "/", is_new: false, has_password: false } },
      { status: 200, body: { set: true } },
    );
    render(<EmailSignIn next="/" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "shopper@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Use my password instead" }));
    await userEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
    expect(sent(f, 0)).toEqual({ path: "/api/account/email/start", body: { email: "shopper@example.com", next: "/" } });
    // Six digits are checked at once, with no button press.
    await userEvent.type(screen.getByLabelText("Code"), "48 29 13");
    expect(await screen.findByText("You already have a NORAVÉ account")).toBeInTheDocument();
    expect(sent(f, 1)).toEqual({ path: "/api/account/email/finish", body: { code: "482913" } });
    await userEvent.type(screen.getByLabelText("New password"), "boots and a felt hat");
    await userEvent.click(screen.getByRole("button", { name: "Set a password" }));
    await waitFor(() => expect(leaveSignIn).toHaveBeenCalledWith("/"));
  });

  it("takes a new account to the welcome, keeping where it was going", async () => {
    replies({ status: 200, body: { sent: true } }, { status: 200, body: { next: "/products/ranch-hat", is_new: true, has_password: false } });
    render(<EmailSignIn next="/products/ranch-hat" lead />);
    await userEvent.type(screen.getByLabelText("Email"), "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    await userEvent.type(await screen.findByLabelText("Code"), "123456");
    await waitFor(() => expect(leaveSignIn).toHaveBeenCalledWith("/account/welcome?next=%2Fproducts%2Franch-hat"));
  });
});

describe("the code", () => {
  it("shows a wrong code plainly and lets the shopper try again", async () => {
    replies({ status: 422, body: { error: { code: "CODE_WRONG", message: "That code is not right. Please check it and try again." } } });
    const onDone = vi.fn();
    render(<CodeForm email="a@example.com" resend={async () => ({ ok: true })} onDone={onDone} />);
    await userEvent.type(screen.getByLabelText("Code"), "111111");
    expect(await screen.findByRole("alert")).toHaveTextContent("not right");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("lets a new code be sent only after the wait", async () => {
    const resend = vi.fn(async () => ({ ok: true as const }));
    render(<CodeForm email="a@example.com" resend={resend} onDone={vi.fn()} resendAfter={1} />);
    expect(screen.getByRole("button", { name: "Send a new code in 1 second" })).toBeDisabled();
    await userEvent.click(await screen.findByRole("button", { name: "Send a new code" }, { timeout: 2500 }));
    expect(resend).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent("A new code is on its way");
  });
});

describe("setting a password", () => {
  it("says the rule before asking the store, and sends a code first when the store asks", async () => {
    const f = replies({ status: 403, body: { error: { code: "CONFIRM_FIRST", message: "For your safety, please confirm it is you with a code first." } } });
    const onConfirmFirst = vi.fn();
    render(<PasswordForm label="Set a password" onDone={vi.fn()} onConfirmFirst={onConfirmFirst} />);
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Set a password" }));
    expect(screen.getByRole("alert")).toHaveTextContent("at least 10 characters");
    expect(f).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("New password"), " and long enough");
    await userEvent.click(screen.getByRole("button", { name: "Set a password" }));
    await waitFor(() => expect(onConfirmFirst).toHaveBeenCalled());
  });

  it("shows and hides the password", async () => {
    render(<PasswordForm label="Set a password" onDone={vi.fn()} onConfirmFirst={vi.fn()} />);
    const field = screen.getByLabelText("New password");
    expect(field).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(field).toHaveAttribute("type", "text");
  });
});

describe("the initial", () => {
  it("is the first letter of the name, in capitals", () => {
    expect(initialOf("simran")).toBe("S");
    expect(initialOf("  ākash")).toBe("Ā");
    expect(initialOf("")).toBe("");
    expect(initialOf("!!!")).toBe("");
  });
});
