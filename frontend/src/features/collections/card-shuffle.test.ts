import { beforeEach, describe, expect, it, vi } from "vitest";

const animate = vi.fn();
vi.mock("motion/react", () => ({ animate: (...a: unknown[]) => animate(...a) }));

const { placesOf, shuffle } = await import("./card-shuffle");

/** A grid whose cards stand at the given tops, 100 wide side by side. */
function grid(tops: number[]): HTMLUListElement {
  const ul = document.createElement("ul");
  tops.forEach((top, i) => {
    const li = document.createElement("li");
    li.getBoundingClientRect = () => ({ left: i * 100, top, right: i * 100 + 100, bottom: top + 100, width: 100, height: 100, x: i * 100, y: top, toJSON: () => ({}) });
    ul.append(li);
  });
  return ul;
}

beforeEach(() => animate.mockClear());

describe("shuffle", () => {
  it("slides a card that stays from where it stood, and settles a new one in", () => {
    const from = placesOf(grid([0, 0]), ["a", "b"]);
    // "b" is now first, "c" is new; "a" left.
    shuffle(grid([0, 0]), ["b", "c"], from);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0][1]).toEqual({ x: [100, 0], y: [0, 0] });
    expect(animate.mock.calls[1][1]).toEqual({ opacity: [0, 1], scale: [0.9, 1] });
    // One after another.
    expect(animate.mock.calls[1][2].delay).toBeGreaterThan(animate.mock.calls[0][2].delay);
  });

  it("snaps a card that stayed back into place, and leaves cards off screen alone", () => {
    const from = placesOf(grid([0, 5000]), ["a", "b"]);
    shuffle(grid([0, 5000]), ["a", "b"], from);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0][1]).toEqual({ opacity: [0.55, 1], scale: [0.95, 1] });
  });
});
