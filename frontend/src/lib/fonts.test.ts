import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// next/font only runs inside a Next.js build; each loader here hands back its variable class.
const loaded = vi.hoisted(() => [] as { variable: string; weight?: unknown; subsets?: string[] }[]);
vi.mock("next/font/google", () => {
  const loader = (opts: { variable: string; weight?: unknown; subsets?: string[] }) => (loaded.push(opts), {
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

  it("loads the house fonts as variable fonts, with no weights listed, so each style is one file", () => {
    for (const v of ["--font-gelasio", "--font-cormorant", "--font-inter"]) {
      const opts = loaded.find((o) => o.variable === v);
      expect(opts).toBeDefined();
      expect(opts?.weight).toBeUndefined();
    }
  });

  it("preloads only the plain Latin set of the headline font, and keeps the extended set for the rupee sign in body text", () => {
    expect(loaded.find((o) => o.variable === "--font-cormorant")?.subsets).toEqual(["latin"]);
    expect(loaded.find((o) => o.variable === "--font-inter")?.subsets).toContain("latin-ext");
  });

  it("preloads Gelasio upright only; its italic is declared in the same family and downloads when a page draws it", () => {
    const upright = loaded.find((o) => o.variable === "--font-gelasio") as { style?: string[]; preload?: boolean };
    const italic = loaded.find((o) => o.variable === "--font-gelasio-italic") as { style?: string[]; preload?: boolean };
    expect(upright.style).toEqual(["normal"]);
    expect(upright.preload).not.toBe(false);
    expect(italic.style).toEqual(["italic"]);
    expect(italic.preload).toBe(false);
    expect(fontVariables).toContain("--font-gelasio-italic");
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

  it("waits only for picked fonts, by their own family name and the faces pages draw", () => {
    expect(fontWaitScript({ heading: "house", body: "inter" })).toBeNull();
    expect(fontWaitScript({ heading: "", body: "" })).toBeNull();
    const script =
      fontWaitScript({ heading: "playfair", body: "manrope" }) ?? "";
    expect(script).toContain(
      `["1em 'playfair'","300 1em 'playfair'","italic 1em 'playfair'","1em 'manrope'","500 1em 'manrope'"]`,
    );
    expect(script).not.toContain("Fallback");
    expect(
      fontWaitScript({ heading: 'x"</script>', body: "constructor" }),
    ).toBeNull();
  });

  describe("while the fonts load", () => {
    const real = Object.getOwnPropertyDescriptor(document, "fonts");
    const html = document.documentElement.classList;
    let loaded: () => void = () => {};
    const run = (alreadyHere: boolean) => {
      const arrived = new Promise((r) => (loaded = () => r([])));
      Object.defineProperty(document, "fonts", {
        configurable: true,
        value: { load: () => (alreadyHere ? Promise.resolve([]) : arrived) },
      });
      new Function(fontWaitScript({ heading: "playfair", body: "" }) ?? "")();
    };
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      vi.useRealTimers();
      html.remove("fonts-pending", "fonts-wait");
      document.body.inert = false;
      if (real) Object.defineProperty(document, "fonts", real);
      else Reflect.deleteProperty(document, "fonts");
    });

    it("hides the page at once and never shows the skeleton for fonts that are already here", async () => {
      run(true);
      expect(html.contains("fonts-pending")).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(html.contains("fonts-pending")).toBe(false);
      await vi.advanceTimersByTimeAsync(500);
      expect(html.contains("fonts-wait")).toBe(false);
    });

    it("shows the skeleton after a moment, with the page inert, and lifts both when the fonts are in", async () => {
      run(false);
      await vi.advanceTimersByTimeAsync(150);
      expect(html.contains("fonts-wait")).toBe(true);
      expect(document.body.inert).toBe(true);
      loaded();
      await vi.advanceTimersByTimeAsync(0);
      expect(
        html.contains("fonts-wait") || html.contains("fonts-pending"),
      ).toBe(false);
      expect(document.body.inert).toBe(false);
    });

    it("gives up after 3 seconds so a stuck font never blocks the page", async () => {
      run(false);
      await vi.advanceTimersByTimeAsync(3000);
      expect(
        html.contains("fonts-wait") || html.contains("fonts-pending"),
      ).toBe(false);
      expect(document.body.inert).toBe(false);
    });
  });
});
