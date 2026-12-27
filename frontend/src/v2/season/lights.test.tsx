import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BagCount } from "@/features/bag/bag-count";
import { seasonSchema } from "@/lib/api/season";
import { setFestiveLights } from "@/lib/season-lights";
import { showLook } from "@/lib/season-look";
import { fixtureImage } from "@/test/fixtures";

import { CardLight } from "./card-light";
import { flyToBag } from "./fly-to-bag";
import { FootLight } from "./foot-light";
import { PhotoGlow } from "./photo-glow";
import { ReadingLine } from "./reading-line";

const at = { path: "/" };
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));

/** What the device says about itself: a finger or a pointer, and less movement or not. */
const device = (says: Record<string, boolean>) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: says[q] ?? false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));

beforeEach(() => {
  at.path = "/";
  device({});
});
afterEach(() => {
  act(() => {
    showLook(null);
    setFestiveLights(true);
  });
  vi.unstubAllGlobals();
});

describe("the reading line (W4)", () => {
  it("is under the header only while the header is lit", () => {
    const { container } = render(<header><ReadingLine /></header>);
    expect(container.querySelector(".season-line")).toBeNull();
    act(() => showLook("christmas", "christmas header"));
    expect(container.querySelectorAll(".season-line")).toHaveLength(2);
  });
});

describe("the lamp behind a piece's photo (W4)", () => {
  it("is painted from the photo's small copy, never a second photo on the page", async () => {
    const drawImage = vi.fn();
    const pen = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as null);
    const asked: string[] = [];
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = 320;
        naturalHeight = 480;
        onload: (() => void) | null = null;
        set src(src: string) {
          asked.push(src);
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    const { container } = render(<PhotoGlow image={fixtureImage()} />);
    expect(container).toBeEmptyDOMElement();
    await act(async () => showLook("christmas", "christmas product"));
    expect(asked).toEqual([fixtureImage().sources[0].src]);
    expect(container.querySelector("img")).toBeNull();
    // A taller photo fills the frame and loses its top and bottom evenly, as the photo in front of it does.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, -4, 32, 48);
    pen.mockRestore();
  });
});

describe("the foot of the page (W4)", () => {
  const season = { ...seasonSchema.parse({ look: "christmas" }), at: Date.parse("2026-12-26T06:00:00Z") };

  it("says the look's closing words, and folds away where a shopper is doing something", async () => {
    const { rerender } = render(<FootLight season={season} words={{ christmas: "Good night." }} />);
    expect(screen.getByText("Good night.")).toBeInTheDocument();
    at.path = "/account/orders";
    rerender(<FootLight season={season} words={{ christmas: "Good night." }} />);
    await waitFor(() => expect(screen.queryByText("Good night.")).toBeNull());
  });

  it("says nothing for a look without closing words", () => {
    const { container } = render(<FootLight season={season} words={{ new_year: "To the year ahead." }} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the light behind a card on a phone (W4)", () => {
  it("lights the card at reading height when the page moves, and puts it out with the shopper's switch", () => {
    device({ "(hover: none)": true });
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => (run(), 1));
    render(
      <ul>
        <li className="season-pool" data-testid="card"><span>A</span></li>
        <li className="season-pool" data-testid="far">B</li>
        <CardLight />
      </ul>,
    );
    const card = screen.getByTestId("card");
    document.elementFromPoint = () => card.firstElementChild;
    act(() => showLook("christmas", "christmas product"));
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(card).toHaveAttribute("data-lit");
    expect(screen.getByTestId("far")).not.toHaveAttribute("data-lit");

    act(() => setFestiveLights(false));
    expect(card).not.toHaveAttribute("data-lit");
  });
});

describe("the light that flies to the bag (W4)", () => {
  it("is done at once, with nothing left on the page, when there is no bag to fly to or less movement was asked for", async () => {
    await flyToBag(document.body);
    device({ "(prefers-reduced-motion: reduce)": true });
    const bag = document.body.appendChild(document.createElement("button"));
    bag.setAttribute("data-bag-target", "");
    bag.getClientRects = () => [{}] as unknown as DOMRectList;
    await flyToBag(document.body);
    expect(document.querySelector(".season-spark")).toBeNull();
    bag.remove();
  });
});

describe("the number on the bag (W4)", () => {
  it("shows only while the bag holds something", () => {
    const { container, rerender } = render(<BagCount count={0} className="count" />);
    expect(container.querySelector(".count")).toBeNull();
    rerender(<BagCount count={2} className="count" />);
    expect(container.querySelector(".count")).toHaveTextContent("2");
  });
});
