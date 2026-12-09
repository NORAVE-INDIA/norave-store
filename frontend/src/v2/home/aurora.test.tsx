import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { lineWords } from "@/lib/markdown";

import { lastWordItalic } from "./aurora-opening";
import { RailCue } from "./rail-cue";
import { V2Home } from "./v2-home";

// The hat is a 3D scene and the rest of the page is drawn by the section list; neither is what these tests read.
vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => <div data-testid="sections" />, featuredCards: async () => new Map() }));
vi.mock("@/lib/api/products-load", () => ({ loadProducts: async () => [] }));

/** Observers the test drives: for a watched part of the page, whether it is in view and where its top is. */
const watched = new Map<Element, (inView: boolean, top: number) => void>();
class DrivenObserver {
  constructor(private cb: IntersectionObserverCallback) {}
  observe(el: Element) {
    watched.set(el, (inView, top) => this.cb([{ isIntersecting: inView, boundingClientRect: { top } } as IntersectionObserverEntry], this as never));
  }
  disconnect() {}
}
const report = (part: Element | null, inView: boolean, top = 0) => act(() => watched.get(part!)?.(inView, top));
const railHeading = () => screen.getByRole("heading", { name: "On the rail this week" });
const openingWords = () => screen.getByText("The House of Western Couture");

/** The page as the arrow finds it: the opening's words, then the rail's section with its heading from Mission Control. */
function Page({ rail = true }: { rail?: boolean }) {
  return (
    <>
      <RailCue />
      <p data-opening-words>The House of Western Couture</p>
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
  watched.clear();
});

describe("the arrow down to the rail", () => {
  it("is a link to the rail named after its own heading, and is left out when the page has no rail", () => {
    const { unmount } = render(<Page />);
    expect(screen.getByRole("link", { name: "On the rail this week" })).toHaveAttribute("href", "#trending-heading");
    unmount();
    render(<Page rail={false} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("leaves once the rail is in view or scrolled past, and comes back above it", async () => {
    render(<Page />);
    report(railHeading(), true, 300);
    await waitFor(() => expect(screen.queryByRole("link")).toBeNull());
    report(railHeading(), false, -900);
    expect(screen.queryByRole("link")).toBeNull();
    report(railHeading(), false, 1200);
    expect(await screen.findByRole("link", { name: "On the rail this week" })).toBeInTheDocument();
  });

  it("waits while the opening's words sit in its spot on a short screen, and shows once they move up", async () => {
    render(<Page />);
    report(openingWords(), true);
    await waitFor(() => expect(screen.queryByRole("link")).toBeNull());
    report(openingWords(), false);
    expect(await screen.findByRole("link", { name: "On the rail this week" })).toBeInTheDocument();
  });

  it("glides the page on a tap without moving the focus, and from the keyboard hands it to the rail's heading", async () => {
    render(<Page />);
    await userEvent.click(screen.getByRole("link", { name: "On the rail this week" }));
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
    // Let the glide finish (its shortest run is 0.6 seconds), so a focus handed over at the end would show here.
    await act(() => new Promise((r) => setTimeout(r, 800)));
    expect(screen.getByRole("heading", { name: "On the rail this week" })).not.toHaveFocus();
    // A key press reaches the button as a click with no count.
    fireEvent.click(screen.getByRole("link", { name: "On the rail this week" }), { detail: 0 });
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

describe("the home page's opening", () => {
  const SITE = { frame: FRAME_WORDS, notify: {} } as unknown as Site;
  const hero = (hat: boolean): Section => ({ type: "hero", id: "h", eyebrow: "Estd 2026", headline: "The House of Western Couture", body: "", cta: null, hat });

  it("draws the Aurora opening for a hero on its own, the hat first when Mission Control asks for it, and no promise row", async () => {
    const { unmount } = render(await V2Home({ site: SITE, sections: [hero(true)], page: "" }));
    expect(screen.getByRole("heading", { level: 1, name: "The House of Western Couture" })).toBeInTheDocument();
    expect(screen.getByTestId("hat")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Our promises" })).toBeNull();
    // no small line in a pill above the headline (owner, 9 Dec 2026): it sits under the logo
    expect(screen.queryByText("Estd 2026")).toBeNull();
    unmount();
    render(await V2Home({ site: SITE, sections: [hero(false)], page: "" }));
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByTestId("hat")).toBeNull();
  });

  it("leaves any other first section to the section list", async () => {
    render(await V2Home({ site: SITE, sections: [{ type: "lookbook", id: "l", heading: "Looks" }], page: "" }));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getAllByTestId("sections").length).toBeGreaterThan(0);
  });
});
