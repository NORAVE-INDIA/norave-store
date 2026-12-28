import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

/**
 * The hosted store's image service asks our own server for a built in picture without the edge's secret and is refused
 * (403), so the picture shows broken there and never on this computer. Built in pictures are served as they are.
 */
it("never sends the store's own pictures through the image service", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"));
  // Every picture of a file that names a built in one, as the ribbon picks its bow by side.
  const images = files.flatMap((f) => {
    const src = readFileSync(`src/${f}`, "utf8");
    return /["'`]\/brand\//.test(src) ? (src.match(/<Image\b[^>]*>/g) ?? []).map((tag) => `${f}: ${tag}`) : [];
  });
  expect(images.length).toBeGreaterThan(1);
  expect(images.filter((tag) => !/\bunoptimized\b/.test(tag))).toEqual([]);
});
