import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

const APP = join(__dirname, "..", "app");
const TODAY = join(APP, "(site)");
const V2 = join(APP, "(v2)", "v2");
/** The files Next turns into what a shopper meets: pages, their frame and states, and routes. */
const ROUTE_FILE = /^(page|layout|loading|error|not-found)\.tsx$|^route\.ts$/;

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => ROUTE_FILE.test(basename(f)))
    .sort();
}

/**
 * The guard of Phase 19 (STORE-V2-PLAN.md): the new store is built beside today's, and nothing of today's may be
 * left behind. Every page, frame, state and route of app/(site) needs its file in app/(v2)/v2, so a page added to
 * today's store, or one forgotten, fails here.
 */
describe("the new store covers today's", () => {
  it("has a file for every page, frame, state and route of today's store", () => {
    const missing = routeFiles(TODAY).filter((f) => !existsSync(join(V2, f)));
    expect(missing, "each needs its file in app/(v2)/v2 (STORE-V2-COVERAGE.md)").toEqual([]);
  });

  it("finds today's store, so a moved folder never passes by finding nothing", () => {
    expect(routeFiles(TODAY).length).toBeGreaterThan(20);
  });
});
