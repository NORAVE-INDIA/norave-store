import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { type StoryPiece, StoryReel } from "./story-reel";

// Reduced motion on, so nothing moves by itself; the bars' Motion calls are stubbed.
vi.mock("motion/react", () => ({
  useReducedMotion: () => true,
  useInView: () => true,
  animate: () => ({ pause() {}, play() {}, stop() {} }),
}));

const IMAGE = { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://cdn.example/a.webp" }] };
const piece = (slug: string, name: string): StoryPiece => ({ slug, name, image: IMAGE, price_paise: 149900, mrp_paise: null, stock: "in_stock", sell_state: "ready", button: "View the piece" });
const PIECES = [piece("hat", "Ranch Hat"), piece("belt", "Classic Belt"), piece("boot", "Cognac Boot")];

const shown = () => screen.getAllByRole("group", { hidden: true }).find((g) => !g.hasAttribute("inert"));

describe("StoryReel", () => {
  it("with reduced motion has no pause button, and Next still moves to the next story", () => {
    render(<StoryReel pieces={PIECES} label="The House" />);
    expect(screen.queryByRole("button", { name: /the stories/ })).toBeNull();
    expect(shown()).toHaveAccessibleName("1 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Next piece" }));
    expect(shown()).toHaveAccessibleName("2 of 3");
  });

  it("moves the focus to the next story's link when the arrow key is pressed on a link", () => {
    render(<StoryReel pieces={PIECES} label="The House" />);
    const link = screen.getByRole("link", { name: /View the piece/ });
    link.focus();
    fireEvent.keyDown(link, { key: "ArrowRight" });
    expect(document.activeElement).toHaveAttribute("href", "/products/belt");
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    expect(document.activeElement).toHaveAttribute("href", "/products/hat");
  });
});
