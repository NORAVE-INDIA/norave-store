import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SIDE_KEY } from "@/lib/side/side";

import { SideSwitch } from "./side-switch";

const at = vi.hoisted(() => ({ path: "/", search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("next/link", () => ({
  default: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(e) => {
        onClick?.(e);
        e.preventDefault();
      }}
    />
  ),
}));

const root = document.documentElement;
beforeEach(() => {
  root.setAttribute("data-women", "");
  root.setAttribute("data-side", "men");
  Object.assign(at, { path: "/", search: "" });
});
afterEach(() => {
  ["data-women", "data-side"].forEach((a) => root.removeAttribute(a));
  document.cookie = `${SIDE_KEY}=; Path=/; Max-Age=0`;
  sessionStorage.clear();
});

const link = (name: string) => screen.getByRole("link", { name });

describe("the Men and Women switch", () => {
  it("says which side is open, and leads each way from where the shopper is", () => {
    Object.assign(at, { path: "/search", search: "q=belt" });
    render(<SideSwitch menus={["/women/journal"]} />);
    expect(link("Men")).toHaveAttribute("aria-current", "true");
    expect(link("Women")).not.toHaveAttribute("aria-current");
    expect(link("Women")).toHaveAttribute("href", "/search?q=belt&for=women");
  });

  it("turns the page at the tap and keeps the choice, before the other page has loaded", async () => {
    render(<SideSwitch menus={["/women/journal"]} />);
    fireEvent.click(link("Women"));
    expect(root).toHaveAttribute("data-side", "women");
    await waitFor(() => expect(link("Women")).toHaveAttribute("aria-current", "true"));
    expect(document.cookie).toContain(`${SIDE_KEY}=women`);
  });

  it("a tap that opens a new tab leaves this page and the choice as they are", () => {
    render(<SideSwitch menus={["/women/journal"]} />);
    fireEvent.click(link("Women"), { metaKey: true });
    expect(root).toHaveAttribute("data-side", "men");
    expect(document.cookie).not.toContain(SIDE_KEY);
  });

  it("tapped fast from side to side, it ends on the last one tapped", () => {
    render(<SideSwitch menus={[]} />);
    for (const name of ["Women", "Men", "Women", "Men"]) fireEvent.click(link(name));
    expect(root).toHaveAttribute("data-side", "men");
    expect(document.cookie).toContain(`${SIDE_KEY}=men`);
  });
});
