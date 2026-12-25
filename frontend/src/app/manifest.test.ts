import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
let name: string | null = "NORAVÉ";
vi.mock("@/lib/api/site", () => ({ loadSite: async () => (name === null ? { state: "unavailable" } : { state: "ready", site: { brand: { name } } }) }));

import manifest from "./manifest";

afterEach(() => {
  name = "NORAVÉ";
});

/** Width, height and the colour type (2: solid colour, no see-through part) from a PNG's own header. */
function png(path: string) {
  const d = readFileSync(path);
  return { width: d.readUInt32BE(16), height: d.readUInt32BE(20), colourType: d[25] };
}

describe("the Home Screen app's details", () => {
  it("is named by Mission Control's brand name and opens the store full screen", async () => {
    name = "NORAVÉ House";
    const m = await manifest();
    expect(m).toMatchObject({ name: "NORAVÉ House", short_name: "NORAVÉ House", id: "/", start_url: "/", scope: "/", display: "standalone" });
  });

  it("keeps the accent when the store cannot be read", async () => {
    name = null;
    expect((await manifest()).name).toBe("NORAVÉ");
  });

  it("lists icons that exist, at the size it says, with nothing see-through (a phone paints that black)", async () => {
    const { icons = [] } = await manifest();
    expect(icons.map((i) => i.purpose ?? "any")).toEqual(["any", "any", "maskable"]);
    for (const icon of icons) {
      const file = join(process.cwd(), "public", icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      const { width, height, colourType } = png(file);
      expect(`${width}x${height}`).toBe(icon.sizes);
      expect(colourType, icon.src).toBe(2);
    }
  });
});
