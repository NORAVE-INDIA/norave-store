import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { headerAway, setHeaderAway } from "@/lib/header-away";
import { flyToBag } from "@/v2/season/fly-to-bag";

import { HeaderBar } from "./header-bar";

const now = vi.hoisted(() => ({ path: "/shop", steps: null as object | null, count: 0 }));
vi.mock("next/navigation", () => ({ usePathname: () => now.path }));
vi.mock("@/features/checkout/header-steps", () => ({ useHeaderSteps: () => now.steps }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: now.count } }) }));

const SCREEN = 800;
const PAGE = 5000;

/** The page moves to y, in a finger's steps; in one, however far, with Infinity. */
function scrollTo(y: number, step = 100) {
  act(() => {
    let at = window.scrollY;
    do {
      at = Math.abs(y - at) <= step ? y : at + Math.sign(y - at) * step;
      Object.defineProperty(window, "scrollY", { configurable: true, value: at });
      fireEvent.scroll(window);
    } while (at !== y);
  });
}

const bar = (
  <HeaderBar>
    <button type="button">Search</button>
    <button type="button" aria-expanded="false">
      Menu
    </button>
    <button type="button" data-bag-target>
      Bag
    </button>
  </HeaderBar>
);

beforeEach(() => {
  Object.assign(now, { path: "/shop", steps: null, count: 0 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: SCREEN });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: PAGE });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 150 });
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  setHeaderAway(false);
});

describe("HeaderBar", () => {
  it("goes away on the way down and is back the moment the shopper moves up", () => {
    render(bar);
    expect(headerAway()).toBe(false);
    scrollTo(600);
    expect(headerAway()).toBe(true);
    scrollTo(580);
    expect(headerAway()).toBe(false);
    scrollTo(700);
    expect(headerAway()).toBe(true);
  });

  it("stays while the page is still under it, and is there at the top however the shopper got there", () => {
    render(bar);
    scrollTo(140);
    expect(headerAway()).toBe(false);
    scrollTo(3000);
    expect(headerAway()).toBe(true);
    scrollTo(0, Infinity);
    expect(headerAway()).toBe(false);
  });

  it("does not answer a resting thumb, either way", () => {
    render(bar);
    scrollTo(600);
    for (const y of [595, 600, 592, 600]) scrollTo(y);
    expect(headerAway()).toBe(true);
    scrollTo(500);
    for (const y of [506, 500, 508, 500]) scrollTo(y);
    expect(headerAway()).toBe(false);
  });

  it("adds up a slow move, however small its steps", () => {
    render(bar);
    scrollTo(600);
    for (let y = 598; y >= 586; y -= 2) scrollTo(y);
    expect(headerAway()).toBe(false);
  });

  it("does not take an iPhone's bounce at the end of the page for a move up", () => {
    render(bar);
    const end = PAGE - SCREEN;
    scrollTo(end);
    scrollTo(end + 90);
    scrollTo(end);
    expect(headerAway()).toBe(true);
  });

  it("is there on a page that opens part way down, by Back or a link to one part of it", () => {
    render(bar);
    scrollTo(2500, Infinity);
    expect(headerAway()).toBe(false);
    scrollTo(2600);
    expect(headerAway()).toBe(true);
  });

  it("goes away on a slow phone too, whose page moves in leaps", () => {
    render(bar);
    scrollTo(3000, 700);
    expect(headerAway()).toBe(true);
    scrollTo(1600, 700);
    expect(headerAway()).toBe(false);
  });

  it("stays while one of its menus is open", () => {
    render(bar);
    screen.getByRole("button", { name: "Menu" }).setAttribute("aria-expanded", "true");
    scrollTo(600);
    expect(headerAway()).toBe(false);
  });

  it("comes back for a keyboard that steps into it, and stays until the keyboard leaves", async () => {
    render(
      <>
        {bar}
        <a href="#next">Next</a>
      </>,
    );
    scrollTo(600);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Search" })).toHaveFocus();
    expect(headerAway()).toBe(false);
    scrollTo(900);
    expect(headerAway()).toBe(false);
    act(() => screen.getByRole("link", { name: "Next" }).focus());
    scrollTo(1000);
    expect(headerAway()).toBe(true);
  });

  it("never leaves checkout, whose steps are always in sight", () => {
    now.steps = { stage: "address" };
    render(bar);
    scrollTo(900);
    expect(headerAway()).toBe(false);
  });

  it("is there on every page that opens, and leaves no mark behind when the page has no header", () => {
    const { rerender, unmount } = render(bar);
    scrollTo(900);
    now.path = "/bag";
    rerender(<HeaderBar>{null}</HeaderBar>);
    expect(headerAway()).toBe(false);
    scrollTo(1200);
    expect(headerAway()).toBe(true);
    unmount();
    expect(headerAway()).toBe(false);
  });

  it("comes back with the new number when a piece goes in the bag it shows, and only then", () => {
    const { rerender } = render(bar);
    const show = (count: number) => {
      now.count = count;
      rerender(<HeaderBar>{bar.props.children}</HeaderBar>);
    };
    const bag = screen.getByRole("button", { name: "Bag" });
    // A phone's header holds no bag: nothing of it is drawn.
    bag.getClientRects = () => [] as unknown as DOMRectList;
    scrollTo(600);
    show(1);
    expect(headerAway()).toBe(true);
    bag.getClientRects = () => [{}] as unknown as DOMRectList;
    show(2);
    expect(headerAway()).toBe(false);
    scrollTo(900);
    show(1);
    expect(headerAway()).toBe(true);
  });

  it("comes back for the light that flies to the bag", async () => {
    render(bar);
    screen.getByRole("button", { name: "Bag" }).getClientRects = () => [{}] as unknown as DOMRectList;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    scrollTo(600);
    void flyToBag(document.body);
    expect(headerAway()).toBe(false);
    document.querySelector(".season-spark")?.remove();
  });
});
