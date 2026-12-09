import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FrameWords } from "@/lib/frame-words";

import { Dock } from "./dock";

const at = vi.hoisted(() => ({ path: "/shop", search: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.search) }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: 0 } }), useBagUi: () => ({ setOpen: vi.fn() }) }));
vi.mock("../search/search-sheet", () => ({ SearchSheet: () => null }));

const words = { dock_home: "Home", dock_offers: "Offers", dock_bag: "Bag", search_label: "Search", search_placeholder: "" } as FrameWords;

const offersAt = (path: string, search = "") => {
  Object.assign(at, { path, search });
  render(<Dock words={words} />);
  return screen.getByRole("link", { name: "Offers" });
};

describe("Dock, Offers", () => {
  it("is lit on the page it leads to", () => {
    expect(offersAt("/shop", "offers=1")).toHaveAttribute("aria-current", "page");
  });

  it("is not lit on the whole shop", () => {
    expect(offersAt("/shop")).not.toHaveAttribute("aria-current");
  });

  it("is not lit on a collection's offers, as it leads to the shop's", () => {
    expect(offersAt("/collections/belts", "offers=1")).not.toHaveAttribute("aria-current");
  });
});
