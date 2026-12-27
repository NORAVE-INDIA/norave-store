import { existsSync } from "node:fs";

import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seasonSchema } from "@/lib/api/season";

import { SeasonWindow } from "./window";

vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => null }));
vi.mock("motion/react", async (real) => ({ ...(await real<object>()), useReducedMotion: () => false }));

/** The pictures the page names before its styles, as the server sends it. */
const named = (over: object) => {
  vi.stubGlobal("window", undefined);
  const html = renderToString(<SeasonWindow season={seasonSchema.parse({ look: "christmas", ...over })}>words</SeasonWindow>);
  return (html.match(/<link rel="preload"[^>]*>/g) ?? []).map((l) => l.match(/href="([^"]+)"/)?.[1]);
};

afterEach(() => vi.unstubAllGlobals());

describe("the window's first picture", () => {
  it.each([
    [{}, "christmas-dark"],
    [{ look: "new_year", strength: "quiet" }, "new-year-dark-quiet"],
  ])("is named early where new visitors open at night: %o", (over, file) => {
    const paths = [`/brand/season/${file}-phone.webp`, `/brand/season/${file}-computer.webp`];
    expect(named({ evening: true, ...over })).toEqual(paths);
    vi.unstubAllGlobals();
    for (const p of paths) expect(existsSync(`public${p}`)).toBe(true);
  });

  it("is left to the styles when visitors keep their device's theme, and with no look on", () => {
    expect(named({ evening: false })).toEqual([]);
    expect(named({ evening: true, look: "off" })).toEqual([]);
  });
});
