import { describe, expect, it } from "vitest";

import { greyCSS } from "./greys";

describe("greyCSS", () => {
  it("adds nothing for today's neutral greys, an empty key or an unknown one", () => {
    expect(greyCSS("neutral")).toBeNull();
    expect(greyCSS("")).toBeNull();
    expect(greyCSS("pink")).toBeNull();
    expect(greyCSS("constructor")).toBeNull();
    expect(greyCSS("warm;}body{display:none")).toBeNull();
  });
  it("sets the six grey tokens for light, dark and a device in dark mode with no saved choice", () => {
    const css = greyCSS("warm")!;
    expect(css).toContain(':root,:root[data-theme="light"]{--brand-grey:#7d776f;');
    expect(css).toContain(':root[data-theme="dark"]{--brand-grey:#948c82;');
    expect(css).toContain("@media (prefers-color-scheme: dark){:root:not([data-theme]){--brand-grey:#948c82;");
    for (const t of ["--surface:", "--surface-strong:", "--muted-foreground:", "--border:", "--border-strong:"]) expect(css.split(t)).toHaveLength(4);
  });
  it("never touches background, text, ink or the badge", () => {
    const css = greyCSS("cool")!;
    for (const t of ["--background", "--foreground", "--ink", "--badge", "--primary"]) expect(css).not.toContain(t);
  });
  it("writes only hex colours", () => {
    const values = [...greyCSS("cool")!.matchAll(/:([^;{}]+)[;}]/g)].map((m) => m[1]).filter((v) => !v.startsWith("root"));
    expect(values.every((v) => /^#[0-9a-f]{6}$/.test(v) || v === " dark)")).toBe(true);
  });
});
