import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { FocusGrid } from "./focus-grid";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const photos = Array.from({ length: 9 }, (_, i) => fixtureImage({ sources: [{ width: 640, src: `https://media.example.test/${i}.webp` }] }));

/** A mouse (or not), and observers that say the grid is on screen at once. */
function device(mouse: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: mouse && q.includes("hover"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
      observe() {
        this.cb([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
}

/** A mouse moving over the grid, as the lens hears it. */
function mouseOver(el: Element) {
  const e = new MouseEvent("pointermove", { bubbles: true, clientX: 10, clientY: 10 });
  Object.defineProperty(e, "pointerType", { value: "mouse" });
  act(() => {
    el.dispatchEvent(e);
  });
}

const view = () => render(<FocusGrid photos={photos} href="/products/belt" columns={3} rows={3} />);

beforeEach(() => push.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("the featured lens", () => {
  it("loads its photos only where a mouse can hover", () => {
    device(false);
    const { container } = view();
    expect([...container.querySelectorAll("img")].every((img) => !img.getAttribute("src"))).toBe(true);
  });

  it("puts the main photo in the middle tile", () => {
    device(true);
    const { container } = view();
    expect(container.querySelectorAll("img")[4]).toHaveAttribute("src", "https://media.example.test/0.webp");
  });

  it("opens the piece on the clicked photo once open, and leaves a shut grid to the link", () => {
    device(true);
    const { container } = view();
    const root = container.firstElementChild!;
    const tiles = [...root.children] as HTMLElement[];
    // Tiles 100 square, so the bottom right one sits at 200 to 300 both ways.
    tiles.forEach((t, i) => (t.getBoundingClientRect = () => ({ left: (i % 3) * 100, right: (i % 3) * 100 + 100, top: Math.floor(i / 3) * 100, bottom: Math.floor(i / 3) * 100 + 100 }) as DOMRect));
    fireEvent.click(root, { clientX: 250, clientY: 250 });
    expect(push).not.toHaveBeenCalled();
    mouseOver(root);
    fireEvent.click(root, { clientX: 250, clientY: 250 });
    expect(push).toHaveBeenCalledWith("/products/belt?photo=5");
    // The middle tile is the main photo: the link opens the piece as it is.
    push.mockClear();
    fireEvent.click(root, { clientX: 150, clientY: 150 });
    expect(push).not.toHaveBeenCalled();
    // A click for a new tab keeps the link's own way.
    fireEvent.click(root, { clientX: 250, clientY: 250, metaKey: true });
    expect(push).not.toHaveBeenCalled();
  });
});
