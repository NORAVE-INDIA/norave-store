import { describe, expect, it } from "vitest";

import { plainDescription, shareImages, socialMetadata } from "./meta";

describe("plainDescription", () => {
  it("turns Markdown into plain words", () => {
    expect(plainDescription("# Belt\n\nA **full grain** belt with a [brass buckle](https://x.co).\n\n- Hand stitched\n- Lasts")).toBe(
      "Belt A full grain belt with a brass buckle. Hand stitched Lasts",
    );
  });
  it("keeps a short text whole", () => {
    expect(plainDescription("Soft wool felt hat.")).toBe("Soft wool felt hat.");
  });
  it("cuts a long text at a whole word near 155 characters and adds an ellipsis", () => {
    const long = "word ".repeat(60).trim();
    const out = plainDescription(long);
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.length).toBeGreaterThan(140);
    expect(out.endsWith("…")).toBe(true);
    expect(out.slice(0, -1).split(" ").every((w) => w === "word")).toBe(true);
  });
  it("never breaks a long word in half", () => {
    const out = plainDescription(`${"a".repeat(150)} supercalifragilistic ${"b".repeat(30)}`);
    expect(out).toBe(`${"a".repeat(150)}…`);
  });
  it("is empty for empty or markup only text", () => {
    expect(plainDescription("")).toBe("");
    expect(plainDescription("  \n ")).toBe("");
  });
  it("drops raw HTML tags and keeps the words", () => {
    expect(plainDescription("Hello <b>there</b>")).toBe("Hello there");
  });
});

describe("shareImages", () => {
  const image = (alt: string, widths: number[]) => ({
    alt,
    width: 2000,
    height: 1000,
    sources: widths.map((width) => ({ width, src: `https://cdn.x/p-${width}.jpg` })),
  });
  it("uses the first photo, picking the size nearest 1200 wide, with its alt", () => {
    expect(shareImages([image("Belt front", [400, 800, 1200, 1600]), image("Back", [800])])).toEqual([
      { url: "https://cdn.x/p-1200.jpg", width: 1200, height: 600, alt: "Belt front" },
    ]);
  });
  it("takes the largest when none reaches 1200", () => {
    expect(shareImages([image("", [400, 800])])[0]).toMatchObject({ url: "https://cdn.x/p-800.jpg", width: 800 });
  });
  it("is empty with no photo", () => {
    expect(shareImages([])).toEqual([]);
  });
});

describe("socialMetadata", () => {
  it("builds Open Graph and a large Twitter card when there is an image", () => {
    const m = socialMetadata({ siteName: "NORAVE", title: "Belt", description: "d", url: "/products/belt", images: [{ url: "https://i/x.jpg", alt: "a" }] });
    expect(m.openGraph).toMatchObject({ siteName: "NORAVE", locale: "en_IN", type: "website", title: "Belt", description: "d", url: "/products/belt" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Belt", images: [{ url: "https://i/x.jpg", alt: "a" }] });
  });
  it("uses a plain summary card without an image", () => {
    const m = socialMetadata({ siteName: "NORAVE", title: "Home", description: "", url: "/", images: [] });
    expect(m.twitter).toMatchObject({ card: "summary" });
    expect(m.openGraph?.description).toBeUndefined();
  });
});
