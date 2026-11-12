import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { pickSource, ProductImage } from "./product-image";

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
