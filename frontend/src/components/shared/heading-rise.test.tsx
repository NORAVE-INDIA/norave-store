import { act, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("motion/react", async (load) => ({ ...(await load<typeof import("motion/react")>()), useReducedMotion: () => motion.reduced }));

import { HeadingRise } from "./heading-rise";

describe("HeadingRise", () => {
  it("sends a heading that is not on the first screen whole, sharp and with every word visible", () => {
    const html = renderToStaticMarkup(<HeadingRise as="h2" text="Western wear made to be worn" />);
    expect(html).toContain("Western");
    expect(html).not.toMatch(/blur\(8px\)/);
    expect(html).not.toMatch(/opacity:\s*0[;"]/);
  });

  it("never waits to rise on the new store, where nothing enters on scroll, while today's store still does", async () => {
    // Far below the first screen, where today's store hides the words until they scroll into view.
    const below = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000, bottom: 5040, left: 0, right: 100, width: 100, height: 40, x: 0, y: 5000, toJSON: () => ({}) });
    const frame = () => act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))));
    try {
      const today = render(<HeadingRise as="h2" text="Today" />);
      await frame();
      await waitFor(() => expect(today.container.querySelector("h2 span")?.getAttribute("style")).toContain("blur(8px)"));
      today.unmount();
      const v2 = render(
        <div data-store="v2">
          <HeadingRise as="h2" text="New" />
        </div>,
      );
      await frame();
      await frame();
      expect(v2.container.querySelector("h2 span")?.getAttribute("style") ?? "").not.toContain("blur(8px)");
    } finally {
      // A failed check must not leave every later test thinking it sits far below the screen.
      below.mockRestore();
    }
  });

  it("is kept sharp by the new store's own styles before any script runs, so a slow connection never leaves it blurred", () => {
    const html = renderToStaticMarkup(<HeadingRise as="h1" immediate text="Shop" />);
    expect(html).toContain("v2:filter-none!");
    expect(html).toContain("v2:transform-none!");
  });

  it("keeps the whole heading readable as one heading", () => {
    render(<HeadingRise as="h2" text="The House of Western Couture" />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("The House of Western Couture");
  });

  it("opens a page's headline for a visitor who asks for less motion without differing from what the server sent", async () => {
    const ui = <HeadingRise as="h1" immediate text="The House" />;
    // The server cannot know the visitor's setting; the browser can, from its first render.
    motion.reduced = false;
    const host = document.createElement("div");
    host.innerHTML = renderToString(ui);
    document.body.append(host);
    motion.reduced = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(host, ui);
    });
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/hydrat|did not match/i);
    errors.mockRestore();
    await waitFor(() => expect(host.querySelector("h1 span")?.getAttribute("style")).toContain("blur(0px)"));
    motion.reduced = false;
    host.remove();
  });
});
