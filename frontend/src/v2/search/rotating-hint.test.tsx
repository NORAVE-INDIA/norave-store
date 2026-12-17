import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HINTS, RotatingHint } from "./rotating-hint";
import { SearchControls } from "./search-controls";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (load) => ({ ...(await load<typeof import("motion/react")>()), useReducedMotion: () => motion.reduced }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

afterEach(() => {
  vi.useRealTimers();
  motion.reduced = false;
});

describe("RotatingHint", () => {
  it("moves to the next line every few seconds, round and round", () => {
    vi.useFakeTimers();
    render(<RotatingHint />);
    expect(screen.getByText(HINTS[0].split(" ")[0])).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2800));
    expect(screen.getByText(HINTS[1].split(" ")[0])).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2800 * (HINTS.length - 1)));
    expect(screen.getAllByText(HINTS[0].split(" ")[0]).length).toBeGreaterThan(0);
  });

  it("opens with the welcome, the house's name in its serif capitals", () => {
    render(<RotatingHint />);
    expect(screen.getByText("NORAVÉ")).toHaveClass("font-display");
    expect(screen.getByText("welcomes", { exact: false })).not.toHaveClass("font-display");
  });

  it("holds the first line still for less motion", () => {
    motion.reduced = true;
    vi.useFakeTimers();
    render(<RotatingHint />);
    act(() => vi.advanceTimersByTime(2800 * 3));
    expect(screen.getByText(HINTS[0].split(" ")[0])).toBeInTheDocument();
    expect(screen.queryByText(HINTS[1].split(" ")[0])).toBeNull();
  });

  it("gives way once the shopper types, and the field keeps its spoken name", () => {
    render(
      <SearchControls q="" offers={false} sending={null}>
        {null}
      </SearchControls>,
    );
    const field = screen.getByRole("searchbox", { name: "Search the store" });
    expect(screen.getByText(HINTS[0].split(" ")[0])).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "black" } });
    expect(screen.queryByText(HINTS[0].split(" ")[0])).toBeNull();
  });
});
