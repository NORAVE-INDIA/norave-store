import { describe, expect, it, vi } from "vitest";

// next/font only runs inside a Next.js build; each loader here hands back its variable class.
vi.mock("next/font/google", () => {
  const loader = (opts: { variable: string }) => ({
    variable: opts.variable,
    className: "",
    style: { fontFamily: "" },
  });
  return {
    Cormorant_Garamond: loader,
    DM_Sans: loader,
    EB_Garamond: loader,
    Gelasio: loader,
    Inter: loader,
    Manrope: loader,
    Playfair_Display: loader,
    Source_Sans_3: loader,
  };
});

const { fontCSS, fontVariables } = await import("./fonts");

describe("store fonts", () => {
  it("adds nothing for the house fonts or an empty pick", () => {
    expect(fontCSS({ heading: "", body: "" })).toBeNull();
    expect(fontCSS({ heading: "house", body: "inter" })).toBeNull();
  });

  it("puts a picked heading font on headings and headlines, never the wordmark", () => {
    const css = fontCSS({ heading: "playfair", body: "" });
    expect(css).toContain("--font-display:var(--font-playfair)");
    expect(css).toContain("--font-headline:var(--font-playfair)");
    expect(css).not.toContain("--font-wordmark");
    expect(css).not.toContain("--font-body");
  });

  it("puts a picked body font on body text", () => {
    expect(fontCSS({ heading: "house", body: "manrope" })).toBe(
      ':root{--font-body:var(--font-manrope), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif}',
    );
  });

  it("never writes an unknown key into the page", () => {
    expect(
      fontCSS({ heading: "x;}body{display:none", body: "constructor" }),
    ).toBeNull();
    expect(fontCSS({ heading: "toString", body: "__proto__" })).toBeNull();
  });

  it("sets every bundled font's variable on the page", () => {
    for (const v of [
      "--font-gelasio",
      "--font-inter",
      "--font-cormorant",
      "--font-playfair",
      "--font-eb-garamond",
      "--font-dm-sans",
      "--font-manrope",
      "--font-source-sans",
    ])
      expect(fontVariables).toContain(v);
  });
});
