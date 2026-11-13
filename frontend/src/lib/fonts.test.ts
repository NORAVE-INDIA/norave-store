import { describe, expect, it, vi } from "vitest";

// next/font only runs inside a Next.js build; each loader here hands back its variable class.
vi.mock("next/font/google", () => {
  const loader = (opts: { variable: string }) => ({
    variable: opts.variable,
    className: "",
    // A family named after the variable, like next/font gives: the font, then its fallback.
    style: {
      fontFamily: `'${opts.variable.slice(7)}', '${opts.variable.slice(7)} Fallback'`,
    },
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

const { fontCSS, fontVariables, fontWaitScript } = await import("./fonts");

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

  it("waits only for picked fonts, by their own family name", () => {
    expect(fontWaitScript({ heading: "house", body: "inter" })).toBeNull();
    expect(fontWaitScript({ heading: "", body: "" })).toBeNull();
    const script =
      fontWaitScript({ heading: "playfair", body: "manrope" }) ?? "";
    expect(script).toContain(`["1em 'playfair'","1em 'manrope'"]`);
    expect(script).not.toContain("Fallback");
    expect(script).toContain("setTimeout(done,3000)");
    expect(
      fontWaitScript({ heading: 'x"</script>', body: "constructor" }),
    ).toBeNull();
  });

  it("shows the skeleton only while waiting, and lifts it when the fonts are in", async () => {
    const script = fontWaitScript({ heading: "playfair", body: "" }) ?? "";
    let loaded: () => void = () => {};
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: {
        check: () => false,
        load: () => new Promise<void>((r) => (loaded = r)),
      },
    });
    new Function(script)();
    expect(document.documentElement.classList.contains("fonts-wait")).toBe(
      true,
    );
    loaded();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.classList.contains("fonts-wait")).toBe(
      false,
    );
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { check: () => true, load: () => Promise.resolve() },
    });
    new Function(script)();
    expect(document.documentElement.classList.contains("fonts-wait")).toBe(
      false,
    );
  });
});
