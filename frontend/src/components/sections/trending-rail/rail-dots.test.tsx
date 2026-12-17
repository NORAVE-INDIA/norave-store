import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { nearestDot } from "@/lib/use-scrub";

import { RailDots } from "./rail-dots";
import { TODAY_RAIL } from "./rail-head";

describe("nearestDot", () => {
  it("picks the dot under the finger, and the end ones past either end", () => {
    const centres = [22, 70, 118, 166];
    expect(nearestDot(centres, 75)).toBe(1);
    expect(nearestDot(centres, 140)).toBe(2);
    expect(nearestDot(centres, -50)).toBe(0);
    expect(nearestDot(centres, 900)).toBe(3);
  });
});

/** jsdom lays nothing out, so each dot is given its place: 48 px apart from 0. */
function placeDots(group: HTMLElement) {
  [...group.children].forEach((d, i) => {
    (d as HTMLElement).getBoundingClientRect = () => ({ left: i * 48, width: 44, top: 0, height: 44, right: i * 48 + 44, bottom: 44, x: i * 48, y: 0, toJSON: () => ({}) });
  });
  let held = false;
  group.setPointerCapture = () => {
    held = true;
  };
  group.releasePointerCapture = () => {
    held = false;
  };
  group.hasPointerCapture = () => held;
}

describe("RailDots", () => {
  const names = ["Ranch hat", "Prairie hat", "Belt", "Boot", "Wallet"];

  it("scrubs: a finger slid along the row picks each dot it passes once, in order", () => {
    const onPick = vi.fn();
    render(<RailDots names={names} current={0} onPick={onPick} dress={TODAY_RAIL} />);
    const group = screen.getByRole("group", { name: "Pieces" });
    placeDots(group);
    fireEvent.pointerDown(group, { pointerId: 1, button: 0, clientX: 20 });
    for (const x of [30, 60, 70, 110, 150, 200, 260]) fireEvent.pointerMove(group, { pointerId: 1, clientX: x });
    fireEvent.pointerUp(group, { pointerId: 1 });
    expect(onPick.mock.calls.map(([i]) => i)).toEqual([0, 1, 2, 3, 4]);
    // Once let go, moving over the row picks nothing.
    fireEvent.pointerMove(group, { pointerId: 1, clientX: 20 });
    expect(onPick).toHaveBeenCalledTimes(5);
  });

  it("marks the current piece for a screen reader and picks a dot clicked without a press", () => {
    const onPick = vi.fn();
    render(<RailDots names={names} current={2} onPick={onPick} dress={TODAY_RAIL} />);
    expect(screen.getByRole("button", { name: "Belt" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "Boot" }), { detail: 0 });
    expect(onPick).toHaveBeenCalledWith(3);
  });
});
