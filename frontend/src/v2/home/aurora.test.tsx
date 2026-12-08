import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FRAME_WORDS } from "@/lib/frame-words";
import { lineWords } from "@/lib/markdown";

import { lastWordItalic } from "./aurora-opening";
import { PromiseRow } from "./promise-row";
import { RailCue } from "./rail-cue";

/** An observer the test drives: it reports whether the rail is in view and where its top is. */
let report: ((inView: boolean, top: number) => void) | null = null;
class DrivenObserver {
  constructor(private cb: IntersectionObserverCallback) {
    report = (inView, top) => this.cb([{ isIntersecting: inView, boundingClientRect: { top } } as IntersectionObserverEntry], this as never);
  }
  observe() {}
  disconnect() {}
}

/** The page as the arrow finds it: the rail's section with its heading from Mission Control. */
function Page({ rail = true }: { rail?: boolean }) {
  return (
    <>
      <RailCue />
      {rail ? (
        <section>
          <h2 id="trending-heading">On the rail this week</h2>
        </section>
      ) : null}
    </>
  );
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", DrivenObserver);
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  report = null;
});

describe("the arrow down to the rail", () => {
  it("is named after the rail's own heading, and is left out when the page has no rail", () => {
    const { unmount } = render(<Page />);
    expect(screen.getByRole("button", { name: "On the rail this week" })).toBeInTheDocument();
    unmount();
    render(<Page rail={false} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("leaves once the rail is in view or scrolled past, and comes back above it", async () => {
    render(<Page />);
    act(() => report?.(true, 300));
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    act(() => report?.(false, -900));
    expect(screen.queryByRole("button")).toBeNull();
    act(() => report?.(false, 1200));
    expect(await screen.findByRole("button", { name: "On the rail this week" })).toBeInTheDocument();
  });

  it("glides the page on a tap without moving the focus, and from the keyboard hands it to the rail's heading", async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole("button", { name: "On the rail this week" }));
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
    // Let the glide finish (its shortest run is 0.6 seconds), so a focus handed over at the end would show here.
    await act(() => new Promise((r) => setTimeout(r, 800)));
    expect(screen.getByRole("heading", { name: "On the rail this week" })).not.toHaveFocus();
    // A key press reaches the button as a click with no count.
    fireEvent.click(screen.getByRole("button", { name: "On the rail this week" }), { detail: 0 });
    await waitFor(() => expect(screen.getByRole("heading", { name: "On the rail this week" })).toHaveFocus());
  });
});

describe("the opening's headline", () => {
  it("sets its last word in italic, unless Mission Control already set its own italic", () => {
    const set = lastWordItalic(lineWords("The House of Western Couture"));
    expect(set.at(-1)?.every((r) => r.em)).toBe(true);
    expect(set.slice(0, -1).every((w) => w.every((r) => !r.em))).toBe(true);
    const own = lineWords("The *House* of Western Couture");
    expect(lastWordItalic(own)).toEqual(own);
    expect(lastWordItalic([])).toEqual([]);
  });
});

describe("the home page's glass promises", () => {
  it("shows Mission Control's three lines, each on a glass card", () => {
    render(<PromiseRow words={FRAME_WORDS} glass />);
    const cards = screen.getAllByRole("listitem");
    expect(cards.map((c) => c.textContent)).toEqual([FRAME_WORDS.promise_1, FRAME_WORDS.promise_2, FRAME_WORDS.promise_3]);
    for (const c of cards) expect(c).toHaveAttribute("data-glass");
  });
});
