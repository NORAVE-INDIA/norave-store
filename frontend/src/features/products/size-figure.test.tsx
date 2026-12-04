import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SizeFigure } from "./size-figure";

const points = [
  { key: "head", label: "Head", x: 100, y: 60, n: 1 },
  { key: "brim", label: "Brim", x: 150, y: 90, n: 2 },
];

describe("size figure dots", () => {
  it("lights a dot on a tap that focused it first, and on Enter or Space, never turning it off again", () => {
    const onActive = vi.fn();
    render(<SizeFigure kind="hats" points={points as never} active="head" onActive={onActive} />);
    const dot = screen.getAllByRole("button", { name: "Head" })[0];
    expect(dot).not.toHaveAttribute("aria-pressed");
    // A phone tap: focus first (lights it), then the click, which must not toggle it off.
    fireEvent.click(dot);
    fireEvent.keyDown(dot, { key: "Enter" });
    fireEvent.keyDown(dot, { key: " " });
    expect(onActive.mock.calls.map((c) => c[0])).toEqual(["head", "head", "head"]);
  });
});
