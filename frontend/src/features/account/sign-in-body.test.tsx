import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SignInWays } from "@/lib/api/account";

import { isCheckoutNext, loadSignIn, loadWelcome, SignInWaysBlock } from "./sign-in-body";

const state = vi.hoisted(() => ({
  ua: "",
  session: false,
  me: { ok: false, status: 0 },
  ways: { enabled: true, google: true, email: false } as SignInWays,
  account: { state: "signed_out" } as { state: string; me?: unknown },
}));

vi.mock("next/headers", () => ({ headers: async () => ({ get: () => state.ua }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
  usePathname: () => "/sign-in",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/account-server", () => ({ hasSessionCookie: async () => state.session, callAccount: async () => state.me }));
vi.mock("@/lib/api/account-load", () => ({ loadSignInWays: async () => state.ways, loadAccount: async () => state.account }));

const params = (p: Record<string, string>) => Promise.resolve(p);
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";

beforeEach(() => {
  state.ua = "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
  state.session = false;
  state.me = { ok: false, status: 0 };
  state.ways = { enabled: true, google: true, email: false };
  state.account = { state: "signed_out" };
});

describe("loadSignIn", () => {
  it("keeps where to go next, and sends Keep shopping home rather than back into the account pages", async () => {
    expect((await loadSignIn(params({ next: "/bag" }))).back).toBe("/bag");
    const view = await loadSignIn(params({ next: "/account/orders" }));
    expect(view.next).toBe("/account/orders");
    expect(view.back).toBe("/");
    // Checkout and an order page need a sign in too, so Keep shopping must not lead straight back here (U1).
    expect((await loadSignIn(params({ next: "/checkout" }))).back).toBe("/");
    expect((await loadSignIn(params({ next: "/orders/NRV-1042" }))).back).toBe("/");
    expect((await loadSignIn(params({ next: "/checkout-guide" }))).back).toBe("/checkout-guide");
  });

  it("knows when sign in is on the way to checkout (U1)", () => {
    for (const yes of ["/checkout", "/checkout/", "/checkout?step=pay", "/checkout#pay"]) expect(isCheckoutNext(yes)).toBe(true);
    for (const no of ["/", "/checkout-guide", "/bag", "/account?next=/checkout"]) expect(isCheckoutNext(no)).toBe(false);
  });

  it("sends a signed in shopper straight on, and forgets a session that ended", async () => {
    state.session = true;
    state.me = { ok: true, status: 200 };
    await expect(loadSignIn(params({}))).rejects.toThrow("went to /account");
    await expect(loadSignIn(params({ next: "/bag" }))).rejects.toThrow("went to /bag");
    state.me = { ok: false, status: 401 };
    await expect(loadSignIn(params({ next: "/bag" }))).rejects.toThrow("went to /auth/ended?next=%2Fbag");
  });

  it("says only that sign in is closed while it is, whatever the earlier problem", async () => {
    expect((await loadSignIn(params({ error: "cancelled" }))).shown).toBe("cancelled");
    state.ways = { enabled: false, google: false, email: false };
    expect((await loadSignIn(params({ error: "cancelled" }))).shown).toBe("off");
  });

  it("leaves Google out inside an app's own browser", async () => {
    state.ua = INSTAGRAM;
    const view = await loadSignIn(params({}));
    expect(view.google).toBe(false);
    expect(view.app?.app).toBe("Instagram");
  });
});

describe("SignInWaysBlock", () => {
  it("shows Continue with Google and the small print in a real browser", async () => {
    render(<SignInWaysBlock view={await loadSignIn(params({}))} />);
    expect(screen.getByRole("link", { name: /Continue with Google/ })).toBeInTheDocument();
    expect(screen.getByText(/Accounts are for people 18 and over/)).toBeInTheDocument();
  });

  it("shows the note on opening the page in Chrome or Safari inside Instagram, never a Google button that would fail", async () => {
    state.ua = INSTAGRAM;
    render(<SignInWaysBlock view={await loadSignIn(params({}))} />);
    expect(screen.queryByRole("link", { name: /Continue with Google/ })).toBeNull();
    expect(screen.getByText("Google does not allow signing in here")).toBeInTheDocument();
  });
});

describe("loadWelcome", () => {
  it("asks a guest to sign in first and comes back to the welcome, never into the welcome itself", async () => {
    await expect(loadWelcome(params({ next: "/bag" }))).rejects.toThrow(`went to /sign-in?next=${encodeURIComponent("/account/welcome?next=%2Fbag")}`);
    await expect(loadWelcome(params({ next: "/account/welcome" }))).rejects.toThrow(`went to /sign-in?next=${encodeURIComponent("/account/welcome")}`);
  });

  it("forgets a session that ended, skips the welcome when the store cannot answer, and greets a signed in shopper", async () => {
    state.session = true;
    await expect(loadWelcome(params({ next: "/bag" }))).rejects.toThrow(`went to /auth/ended?next=${encodeURIComponent("/account/welcome?next=%2Fbag")}`);
    state.account = { state: "unavailable" };
    await expect(loadWelcome(params({ next: "/bag" }))).rejects.toThrow("went to /bag");
    const me = { name: "Test Shopper", batch_emails: false };
    state.account = { state: "ready", me };
    expect(await loadWelcome(params({ next: "/bag" }))).toEqual({ next: "/bag", mark: "", me });
  });
});
