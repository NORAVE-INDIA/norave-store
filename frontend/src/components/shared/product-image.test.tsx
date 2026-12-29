import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

describe("a photo shown over a file already here", () => {
  it("lets that file go once its own is in, so nothing shows round a see through photo", async () => {
    render(<ProductImage image={fixtureImage()} sizes="50vw" ready="/small.webp" />);
    const img = screen.getByAltText("A belt");
    expect(img.style.backgroundImage).toContain("/small.webp");
    fireEvent.load(img);
    await waitFor(() => expect(img.style.backgroundImage).toBe(""));
  });
});

describe("a photo that changes into another", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("comes from the store's own address, and from the photo host when that fails", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://photos.test");
    const image = { ...fixtureImage(), sources: [320, 640].map((width) => ({ width, src: `https://photos.test/media/a/${width}.webp` })) };
    render(<ProductImage image={image} sizes="50vw" own />);
    const img = screen.getByAltText("A belt");
    expect(img.getAttribute("src")).toContain("/media/media/a/");
    fireEvent.error(img);
    expect(img.getAttribute("src")).toMatch(/^https:\/\/photos\.test\/media\/a\//);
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
