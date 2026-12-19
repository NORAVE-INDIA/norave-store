import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_BAG } from "@/lib/api/bag";
import { Categories } from "@/v2/frame/categories";

import { CheckoutStart } from "./checkout-start";
import { HeaderStepRow } from "./header-steps";
import { FinishProfile } from "./finish-profile";

const bag = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/sign-in" }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: bag.data, isPending: bag.data === undefined }) }));
const mark = vi.hoisted(() => ({ now: "m1" }));
vi.mock("@/features/account/use-signed-in", () => ({ useAccountMark: () => mark.now }));

beforeEach(() => {
  bag.data = undefined;
  mark.now = "m1";
  localStorage.clear();
});

describe("checkout's steps in the header (U1, owner 19 Dec 2026)", () => {
  it("only say where the shopper is outside checkout: You lit, nothing to tap", () => {
    render(<HeaderStepRow steps={{ stage: "you" }} />);
    const list = screen.getByRole("list", { name: "Checkout steps" });
    expect(list.textContent).toBe("01You02Address03Pay");
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByText("You").closest("[aria-current]")).toHaveAttribute("aria-current", "step");
  });

  it("are buttons inside checkout, and a busy checkout keeps only the open one", async () => {
    const go = vi.fn();
    const { rerender } = render(<HeaderStepRow steps={{ stage: "address", go }} />);
    await userEvent.click(screen.getByRole("button", { name: /Pay/ }));
    expect(go).toHaveBeenCalledWith("pay");
    rerender(<HeaderStepRow steps={{ stage: "address", go, busy: true }} />);
    expect(screen.getByRole("button", { name: /You/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Address/ })).toBeEnabled();
  });

  it("take the menu's place while sign in from checkout is open, and give it back after", async () => {
    const nav = [{ label: "Shop", href: "/shop" }];
    const { rerender } = render(
      <>
        <Categories nav={nav} />
        <CheckoutStart />
      </>,
    );
    expect(await screen.findByRole("list", { name: "Checkout steps" })).toBeInTheDocument();
    expect(screen.getByText("You").closest("[aria-current]")).toHaveAttribute("aria-current", "step");
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    rerender(<Categories nav={nav} />);
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("list", { name: "Checkout steps" })).toBeNull());
  });
});

describe("the start of checkout above sign in (U1)", () => {
  it("names what the bag holds once it is read", () => {
    bag.data = { ...EMPTY_BAG, count: 2, total_paise: 599800 };
    render(<CheckoutStart />);
    expect(screen.getByText(/Your bag: 2 pieces,/)).toHaveTextContent("Your bag: 2 pieces, ₹5,998");
  });

  it("holds the line's place while the bag is read, and says nothing of an empty bag", async () => {
    const { container, rerender } = render(<CheckoutStart />);
    expect(screen.queryByText(/Your bag/)).toBeNull();
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    bag.data = EMPTY_BAG;
    rerender(<CheckoutStart />);
    expect(screen.queryByText(/Your bag/)).toBeNull();
    await waitFor(() => expect(container.querySelector('[data-slot="skeleton"]')).toBeNull());
  });

  it("marks this tab so checkout opens on You once the shopper is signed in", () => {
    sessionStorage.clear();
    render(<CheckoutStart />);
    expect(Number(sessionStorage.getItem("norave.checkout-from-sign-in"))).toBeGreaterThan(0);
  });
});

describe("Finish your profile on Order confirmed (U1)", () => {
  it("leads to the profile, and Not now keeps it away for this sign in only", async () => {
    const { unmount } = render(<FinishProfile />);
    expect(screen.getByRole("link", { name: "Finish your profile" })).toHaveAttribute("href", "/account?tab=details#profile");
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Finish your profile" })).toBeNull());
    unmount();
    render(<FinishProfile />);
    expect(screen.queryByRole("link", { name: "Finish your profile" })).toBeNull();
  });

  it("asks again after a new sign in, and never while signed out", () => {
    localStorage.setItem("norave.profile-later", "m1");
    mark.now = "m2";
    const { unmount } = render(<FinishProfile />);
    expect(screen.getByRole("link", { name: "Finish your profile" })).toBeInTheDocument();
    unmount();
    mark.now = "";
    render(<FinishProfile />);
    expect(screen.queryByRole("link", { name: "Finish your profile" })).toBeNull();
  });
});
