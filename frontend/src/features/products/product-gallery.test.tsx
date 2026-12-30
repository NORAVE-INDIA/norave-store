import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { ProductGallery } from "./product-gallery";

describe("ProductGallery loading", () => {
  it("loads the first photo at once and at high priority in both the phone strip and the desktop view, never lazy", () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const firsts = [...container.querySelectorAll("img")].filter((i) => i.alt === "one");
    expect(firsts).toHaveLength(2);
    for (const img of firsts) {
      expect(img.getAttribute("loading")).not.toBe("lazy");
      expect(img.getAttribute("fetchpriority")).toBe("high");
    }
  });

  it("shows the small copy under the first photo until its own file is in, and only there", () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const small = fixtureImage().sources[0].src;
    const imgs = [...container.querySelectorAll("img")];
    const firsts = imgs.filter((i) => i.alt === "one");
    for (const img of firsts) expect(img.style.backgroundImage).toContain(small);
    for (const img of imgs.filter((i) => i.alt === "two")) expect(img.style.backgroundImage).toBe("");
  });

  it("opens on the card's own file when it grew from a card", () => {
    const { container } = render(<ProductGallery name="Belt" ready="/card-640.webp" images={[fixtureImage({ alt: "one" })]} />);
    expect(container.querySelector("img")?.style.backgroundImage).toContain("/card-640.webp");
  });

  it("keeps later photos lazy", () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const second = [...container.querySelectorAll("img")].find((i) => i.alt === "two");
    expect(second?.getAttribute("loading")).toBe("lazy");
  });

  // The phone strip's photo comes first in the page, the desktop view's after it.
  const strip = (container: HTMLElement, alt: string) => [...container.querySelectorAll("img")].find((i) => i.alt === alt)!;

  it("gives the first photo the line to itself, then brings the ones to swipe to", async () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(strip(container, "one")).not.toHaveClass("hidden");
    expect(strip(container, "two")).toHaveClass("hidden", "noscript:block");
    fireEvent.load(strip(container, "one"));
    await waitFor(() => expect(strip(container, "two")).not.toHaveClass("hidden"));
  });

  it("shows a later photo's small copy under it while its own file is on the way", async () => {
    const { container } = render(<ProductGallery strip name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const two = strip(container, "two");
    expect(two.style.backgroundImage).toContain(fixtureImage().sources[0].src);
    fireEvent.load(two);
    await waitFor(() => expect(two.style.backgroundImage).toBe(""));
  });

  it("holds the place of the small photos until the first photo is in", async () => {
    const { container } = render(<ProductGallery strip name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const small = container.querySelector('button[aria-label="Show photo 2 of 2"] img');
    expect(small).toHaveClass("hidden");
    fireEvent.load(strip(container, "one"));
    await waitFor(() => expect(small).not.toHaveClass("hidden"));
  });

  it("slides the row of small photos, not the page, so the one opened on stands in the middle", () => {
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(44);
    const left = vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(316);
    const room = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(320);
    const scrollTo = vi.spyOn(Element.prototype, "scrollTo");
    render(<ProductGallery strip start={6} name="Belt" images={Array.from({ length: 7 }, () => fixtureImage())} />);
    // 316 along, less the room left of a 44 wide photo in the middle of 320.
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 178, behavior: "auto" }));
    for (const spy of [width, left, room, scrollTo]) spy.mockRestore();
  });

  it("brings them at a touch, at a swipe, or when the first photo never arrives", () => {
    for (const move of [fireEvent.pointerDown, fireEvent.scroll, (list: Element) => fireEvent.error(list.querySelector("img")!)]) {
      const { container, unmount } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
      move(container.querySelector("ul")!);
      expect(strip(container, "two")).not.toHaveClass("hidden");
      unmount();
    }
  });
});
