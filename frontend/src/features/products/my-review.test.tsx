import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ACCOUNT_MARK } from "@/lib/api/account";

import { MyReview } from "./my-review";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}
const answer = (body: unknown, status = 200) => vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = `${ACCOUNT_MARK}=; max-age=0; path=/`;
});

describe("the shopper's own review on a piece's page", () => {
  it("asks a signed out visitor to sign in and come back to the reviews, without asking the server", () => {
    const fetchMock = answer({});
    vi.stubGlobal("fetch", fetchMock);
    wrap(<MyReview slug="classic-belt" name="Classic Belt" />);
    expect(screen.getByRole("link", { name: "Write a review" })).toHaveAttribute("href", "/sign-in?next=%2Fproducts%2Fclassic-belt%23reviews");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets a signed in visitor who has not bought it write one", async () => {
    document.cookie = `${ACCOUNT_MARK}=abc123; path=/`;
    vi.stubGlobal("fetch", answer({ review: null, kept_order: "" }));
    wrap(<MyReview slug="classic-belt" name="Classic Belt" />);
    expect(await screen.findByRole("button", { name: /write a review/i })).toBeInTheDocument();
  });

  it("sends someone who kept the piece to their order to review it as a verified buyer", async () => {
    document.cookie = `${ACCOUNT_MARK}=abc123; path=/`;
    vi.stubGlobal("fetch", answer({ review: null, kept_order: "NRV-1042" }));
    wrap(<MyReview slug="classic-belt" name="Classic Belt" />);
    expect(await screen.findByRole("link", { name: "Review it from your order" })).toHaveAttribute("href", "/orders/NRV-1042");
    expect(screen.queryByRole("button", { name: /write a review/i })).toBeNull();
  });

  it("treats a session that ended as signed out", async () => {
    document.cookie = `${ACCOUNT_MARK}=abc123; path=/`;
    vi.stubGlobal("fetch", answer({}, 401));
    wrap(<MyReview slug="classic-belt" name="Classic Belt" />);
    expect(await screen.findByText("Sign in to share how it wears.")).toBeInTheDocument();
  });
});
