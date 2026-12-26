import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

/**
 * The hosted store's image service asks our own server for a built in picture without the edge's secret and is refused
 * (403), so the picture shows broken there and never on this computer. Built in pictures are served as they are.
 */
it("never sends the store's own pictures through the image service", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  const images = files.flatMap((f) => (readFileSync(`src/${f}`, "utf8").match(/<Image\b[^>]*src="\/[^>]*>/g) ?? []).map((tag) => `${f}: ${tag}`));
  expect(images.length).toBeGreaterThan(1);
  expect(images.filter((tag) => !/\bunoptimized\b/.test(tag))).toEqual([]);
});
