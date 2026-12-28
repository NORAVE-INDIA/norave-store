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
  return (html.match(/<link rel="preload"[^>]*>/g) ?? []).map((l) => ({ href: l.match(/href="([^"]+)"/)?.[1], media: l.match(/media="([^"]+)"/)?.[1]?.replace(/&lt;/g, "<").replace(/&gt;/g, ">") }));
};

afterEach(() => vi.unstubAllGlobals());

describe("the window's first picture", () => {
  it.each([
    [{}, "christmas", ""],
    [{ look: "new_year", strength: "quiet" }, "new-year", "-quiet"],
  ])("is named early, each for its own theme and screen: %o", (over, look, quiet) => {
    const sent = named(over);
    expect(sent.map((l) => l.media)).toEqual(["light", "dark"].flatMap((t) => ["(width < 48rem)", "(width >= 48rem)"].map((w) => `${w} and (prefers-color-scheme: ${t})`)));
    expect(sent.map((l) => l.href)).toEqual(["light", "dark"].flatMap((t) => ["phone", "computer"].map((s) => `/brand/season/${look}-${t}${quiet}-${s}.webp`)));
    vi.unstubAllGlobals();
    for (const { href } of sent) expect(existsSync(`public${href}`)).toBe(true);
  });

  it("is not named with no look on", () => {
    expect(named({ look: "off" })).toEqual([]);
  });
});
