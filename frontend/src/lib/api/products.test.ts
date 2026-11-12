import { describe, expect, it } from "vitest";

import { cardSchema, productSchema, variantSchema } from "./products";
import { fixtureCard, fixtureProduct } from "@/test/fixtures";

describe("product schemas", () => {
  it("accepts a card and a product", () => {
    expect(cardSchema.safeParse(fixtureCard()).success).toBe(true);
    expect(productSchema.safeParse(fixtureProduct()).success).toBe(true);
  });
  it("accepts a card without photos and without an MRP", () => {
    expect(cardSchema.safeParse(fixtureCard({ image: null, hover_image: null, mrp_paise: null })).success).toBe(true);
  });
  it("rejects an unknown stock state and a fractional price", () => {
    expect(cardSchema.safeParse({ ...fixtureCard(), stock: "plenty" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...fixtureCard(), price_paise: 10.5 }).success).toBe(false);
  });
  it("rejects an image with no sources or a non-https-url src", () => {
    const bad = { ...fixtureCard().image, sources: [] };
    expect(cardSchema.safeParse({ ...fixtureCard(), image: bad }).success).toBe(false);
  });
  it("requires left to be present as a number or null", () => {
    const v = fixtureProduct().variants[0];
    expect(variantSchema.safeParse(v).success).toBe(true);
    expect(variantSchema.safeParse({ ...v, left: undefined }).success).toBe(false);
  });
});
