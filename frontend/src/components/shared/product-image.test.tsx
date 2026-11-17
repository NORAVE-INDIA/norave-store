import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { pageSources, pickSource, ProductImage } from "./product-image";

const sources = fixtureImage().sources;

describe("pickSource", () => {
  it("picks the smallest source at least as wide as asked", () => {
    expect(pickSource(sources, 300).width).toBe(320);
    expect(pickSource(sources, 320).width).toBe(320);
    expect(pickSource(sources, 321).width).toBe(640);
  });
  it("falls back to the widest source", () => {
    expect(pickSource(sources, 4000).width).toBe(1280);
  });
});

describe("ProductImage", () => {
  it("renders the alt text from the API", () => {
    render(<ProductImage image={fixtureImage()} sizes="50vw" />);
    expect(screen.getByAltText("A belt")).toBeInTheDocument();
  });
});

describe("pageSources", () => {
  const s = (width: number) => ({ width, src: `/p-${width}.webp` });
  it("keeps files up to 1920 for the page and leaves the larger one to the loupe", () => {
    expect(pageSources([s(640), s(1280), s(1920), s(2560)]).map((x) => x.width)).toEqual([640, 1280, 1920]);
  });
  it("still has a file when every one is larger", () => {
    expect(pageSources([s(2560)]).map((x) => x.width)).toEqual([2560]);
  });
});
