import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SortFilterBar } from "./sort-filter-bar";

type Seen = (entries: { isIntersecting: boolean; boundingClientRect: { top: number } }[]) => void;
let seen: Seen = () => {};

class FakeObserver {
  constructor(cb: Seen) {
    seen = cb;
  }
  observe() {}
  disconnect() {}
}

afterEach(() => vi.unstubAllGlobals());

const setup = (picked = 0) => {
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  const onSort = vi.fn();
  const onFilter = vi.fn();
  render(<SortFilterBar toolbar={document.createElement("div")} sort="featured" picked={picked} onSort={onSort} onFilter={onFilter} />);
  return { onSort, onFilter };
};

describe("SortFilterBar", () => {
  it("stays hidden until the top row has scrolled up out of view", () => {
    setup();
    expect(screen.queryByRole("button", { name: /filter/i })).toBeNull();
    // Below the screen, not yet reached: still hidden.
    act(() => seen([{ isIntersecting: false, boundingClientRect: { top: 900 } }]));
    expect(screen.queryByRole("button", { name: /filter/i })).toBeNull();
    act(() => seen([{ isIntersecting: false, boundingClientRect: { top: -40 } }]));
    expect(screen.getByRole("button", { name: /filter/i })).toBeInTheDocument();
  });

  it("shows how many filters are on and opens the filter sheet", () => {
    const { onFilter } = setup(2);
    act(() => seen([{ isIntersecting: false, boundingClientRect: { top: -40 } }]));
    fireEvent.click(screen.getByRole("button", { name: "Filter, 2 on" }));
    expect(onFilter).toHaveBeenCalledOnce();
  });

  it("opens the sorts with the one in use ticked, and applies another", async () => {
    const { onSort } = setup();
    act(() => seen([{ isIntersecting: false, boundingClientRect: { top: -40 } }]));
    fireEvent.click(screen.getByRole("button", { name: "Sort, Featured" }));
    expect(await screen.findByRole("radio", { name: "Featured" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Price, high to low" }));
    expect(onSort).toHaveBeenCalledWith("price_desc");
  });
});
