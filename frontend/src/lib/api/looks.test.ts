import { describe, expect, it } from "vitest";

import { lookPieceSchema, lookSchema } from "./looks";
import { productSchema } from "./products";
import { fixtureProduct } from "@/test/fixtures";

const image = { alt: "Model", width: 640, height: 960, sources: [{ width: 640, src: "https://cdn.test/l/640.webp" }] };
const piece = { slug: "hat", name: "Hat", price_paise: 129900, mrp_paise: null, image, x: 0.25, y: 0.75 };
const look = { id: "7b1f0f0e-0000-4000-8000-000000000001", title: "Desert dusk", image, pieces: [piece] };

/** A copy of the object without the named keys. */
function without<T extends object>(obj: T, ...keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

describe("look schemas", () => {
  it("accepts a look from the API", () => {
    // An answer from before looks had sides is a men's cut-out with no line and no closer photos.
    expect(lookSchema.parse(look)).toEqual({ ...look, side: "men", kind: "cut_out", line: "", focus: "50% 50%", shots: [] });
  });
  it.each([
    ["no photo", { ...look, image: undefined }],
    ["an empty id", { ...look, id: "" }],
    ["no id", { ...look, id: undefined }],
    ["a pin past the right edge", { ...look, pieces: [{ ...piece, x: 1.2 }] }],
    ["a pin above the top", { ...look, pieces: [{ ...piece, y: -0.1 }] }],
    ["a pin with a text place", { ...look, pieces: [{ ...piece, x: "0.5" }] }],
    ["a piece with no name", { ...look, pieces: [{ ...piece, name: "" }] }],
  ])("rejects %s", (_name, bad) => {
    expect(lookSchema.safeParse(bad).success).toBe(false);
  });
  it("keeps the pin edges and fills a missing title and place", () => {
    expect(lookPieceSchema.parse({ ...piece, x: 0, y: 1 })).toMatchObject({ x: 0, y: 1 });
    expect(lookPieceSchema.parse(without(piece, "x", "y"))).toMatchObject({ x: 0.5, y: 0.5 });
    expect(lookSchema.parse(without(look, "title")).title).toBe("");
  });
});

describe("product lookbook", () => {
  it("still parses old data with no id, title or pin place", () => {
    const old = { image, pieces: [without(piece, "x", "y")] };
    const p = productSchema.parse({ ...fixtureProduct(), lookbook: [old] });
    expect(p.lookbook[0]).toMatchObject({ id: "", title: "" });
    expect(p.lookbook[0].pieces[0]).toMatchObject({ x: 0.5, y: 0.5 });
  });
  it("carries the id, title and pin place when sent", () => {
    const p = productSchema.parse({ ...fixtureProduct(), lookbook: [look] });
    expect(p.lookbook[0]).toMatchObject({ id: look.id, title: "Desert dusk" });
    expect(p.lookbook[0].pieces[0]).toMatchObject({ x: 0.25, y: 0.75 });
  });
  it("defaults to no looks when the field is missing", () => {
    expect(productSchema.parse(without(fixtureProduct(), "lookbook")).lookbook).toEqual([]);
  });
});
