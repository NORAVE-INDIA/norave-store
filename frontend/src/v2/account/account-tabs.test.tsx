import { fireEvent, render, screen } from "@testing-library/react";
import { Heart, Package, UserRound } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountTabs, tabFor } from "./account-tabs";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const TABS = [
  { value: "orders", label: "Orders", icon: <Package />, parts: ["orders"], content: <p>Your orders here</p> },
  { value: "details", label: "Details", icon: <UserRound />, parts: ["details", "addresses"], content: <p id="addresses">Your addresses here</p> },
  { value: "saved", label: "Saved", icon: <Heart />, parts: ["saved"], content: <p>Your saved pieces here</p> },
];

beforeEach(() => window.history.replaceState(null, "", "/account"));

describe("Your account's tabs", () => {
  it("opens the tab the address names, or Orders", () => {
    expect(tabFor(TABS, "saved")).toBe("saved");
    expect(tabFor(TABS, null)).toBe("orders");
    expect(tabFor(TABS, "nonsense")).toBe("orders");
  });

  it("starts on Orders and keeps the other tabs in the page, hidden", () => {
    render(<AccountTabs tabs={TABS} />);
    expect(screen.getByRole("tab", { name: "Orders" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Your orders here")).toBeVisible();
    expect(screen.getByText("Your saved pieces here")).not.toBeVisible();
  });

  it("puts the chosen tab in the address, and Orders back to the plain address", () => {
    const { rerender } = render(<AccountTabs tabs={TABS} />);
    fireEvent.click(screen.getByRole("tab", { name: "Saved" }));
    expect(window.location.search).toBe("?tab=saved");
    rerender(<AccountTabs tabs={TABS} />);
    expect(screen.getByText("Your saved pieces here")).toBeVisible();
    fireEvent.click(screen.getByRole("tab", { name: "Orders" }));
    expect(window.location.pathname + window.location.search).toBe("/account");
  });

  it("opens the tab of a part a link names, so /account#addresses lands on Details", () => {
    window.history.replaceState(null, "", "/account#addresses");
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    const { rerender } = render(<AccountTabs tabs={TABS} />);
    expect(window.location.search).toBe("?tab=details");
    // The # is dropped, so a later refresh of the page never scrolls there again.
    expect(window.location.hash).toBe("");
    rerender(<AccountTabs tabs={TABS} />);
    expect(scrolled).toHaveBeenCalledTimes(1);
    rerender(<AccountTabs tabs={TABS} />);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it("opens the tab of a part linked from another tab on the page itself", () => {
    const { rerender } = render(<AccountTabs tabs={TABS} />);
    window.history.replaceState(null, "", "/account?tab=saved#addresses");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(window.location.search + window.location.hash).toBe("?tab=details");
    rerender(<AccountTabs tabs={TABS} />);
    expect(screen.getByText("Your addresses here")).toBeVisible();
  });
});
