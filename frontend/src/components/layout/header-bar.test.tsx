import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { headerGone, setHeaderAway } from "@/lib/header-away";
import { flyToBag } from "@/v2/season/fly-to-bag";

import { HeaderBar } from "./header-bar";

const now = vi.hoisted(() => ({ path: "/shop", steps: null as object | null, count: 0 }));
vi.mock("next/navigation", () => ({ usePathname: () => now.path }));
vi.mock("@/features/checkout/header-steps", () => ({ useHeaderSteps: () => now.steps }));
vi.mock("@/features/bag/bag-provider", () => ({ useBag: () => ({ data: { count: now.count } }) }));

const SCREEN = 800;
const PAGE = 5000;
const TALL = 150;
const headerAway = () => headerGone() === 1;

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
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: TALL });
  HTMLElement.prototype.getBoundingClientRect = () => ({ top: -TALL * headerGone() }) as DOMRect;
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
  vi.useRealTimers();
  setHeaderAway(false);
});

describe("HeaderBar", () => {
  it("goes away and comes back exactly as far as the shopper scrolls", () => {
    render(bar);
    expect(headerGone()).toBe(0);
    scrollTo(30);
    expect(headerGone()).toBeCloseTo(0.2);
    scrollTo(600);
    expect(headerAway()).toBe(true);
    scrollTo(570);
    expect(headerGone()).toBeCloseTo(0.8);
    for (let y = 568; y >= 510; y -= 2) scrollTo(y);
    expect(headerGone()).toBeCloseTo(0.4);
    scrollTo(400);
    expect(headerGone()).toBe(0);
  });

  it("goes to the nearer side when the page rests with it half way", () => {
    vi.useFakeTimers();
    render(bar);
    scrollTo(600);
    scrollTo(550);
    act(() => vi.runAllTimers());
    expect(headerAway()).toBe(true);
    scrollTo(460);
    act(() => vi.runAllTimers());
    expect(headerGone()).toBe(0);
  });

  it("leaves no empty strip near the top: it comes back there, however much of it has gone", () => {
    vi.useFakeTimers();
    render(bar);
    scrollTo(140);
    expect(headerGone()).toBeCloseTo(140 / TALL);
    act(() => vi.runAllTimers());
    expect(headerGone()).toBe(0);
    scrollTo(3000);
    expect(headerAway()).toBe(true);
    scrollTo(0, Infinity);
    expect(headerGone()).toBe(0);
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
    expect(headerGone()).toBe(0);
    scrollTo(2700);
    expect(headerAway()).toBe(true);
  });

  it("goes away on a slow phone too, whose page moves in leaps", () => {
    render(bar);
    scrollTo(3000, 700);
    expect(headerAway()).toBe(true);
    scrollTo(1600, 700);
    expect(headerGone()).toBe(0);
  });

  it("stays while one of its menus is open", () => {
    render(bar);
    screen.getByRole("button", { name: "Menu" }).setAttribute("aria-expanded", "true");
    scrollTo(600);
    expect(headerGone()).toBe(0);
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
    expect(headerGone()).toBe(0);
    scrollTo(900);
    expect(headerGone()).toBe(0);
    act(() => screen.getByRole("link", { name: "Next" }).focus());
    scrollTo(1100);
    expect(headerAway()).toBe(true);
  });

  it("never leaves checkout, whose steps are always in sight", () => {
    now.steps = { stage: "address" };
    render(bar);
    scrollTo(900);
    expect(headerGone()).toBe(0);
  });

  it("is there on every page that opens, and is back when the page has no header", () => {
    const { rerender, unmount } = render(bar);
    scrollTo(900);
    now.path = "/bag";
    rerender(<HeaderBar>{null}</HeaderBar>);
    expect(headerGone()).toBe(0);
    scrollTo(1200);
    expect(headerAway()).toBe(true);
    unmount();
    expect(headerGone()).toBe(0);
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
    expect(headerGone()).toBe(0);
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
    expect(headerGone()).toBe(0);
    document.querySelector(".season-spark")?.remove();
  });
});
