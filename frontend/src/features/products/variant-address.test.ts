import { describe, expect, it } from "vitest";

import type { ProductVariant } from "@/lib/api/products";

import { addressWith, startVariant } from "./variant-address";

const v = (id: string, size: string, stock: ProductVariant["stock"] = "in_stock", colour: string | null = null): ProductVariant => ({
  id,
  sku: id.toUpperCase(),
  size,
  colour,
  price_paise: 149900,
  mrp_paise: null,
  stock,
  left: null,
});

describe("startVariant", () => {
  const sizes = [v("s", "S", "sold_out"), v("m", "M"), v("l", "L")];
  it("opens on the size named in the address, sold out or not", () => {
    expect(startVariant(sizes, "L")).toBe("l");
    expect(startVariant(sizes, "S")).toBe("s");
  });
  it("falls back to the first size in stock", () => {
    expect(startVariant(sizes)).toBe("m");
    expect(startVariant(sizes, "XL")).toBe("m");
  });
  it("matches the colour too when the address names one", () => {
    expect(startVariant([v("mb", "M", "in_stock", "Black"), v("mt", "M", "in_stock", "Tan")], "M", "Tan")).toBe("mt");
  });
  it("is empty when nothing can be chosen", () => {
    expect(startVariant([v("s", "S", "sold_out")])).toBeNull();
  });
});

describe("addressWith", () => {
  it("puts the size and colour in the address and keeps the rest", () => {
    expect(addressWith("https://shop.example/products/hat?utm_source=ig#look", { size: "M", colour: "Tan" })).toBe(
      "/products/hat?utm_source=ig&size=M&colour=Tan#look",
    );
  });
  it("takes them out when the choice has none", () => {
    expect(addressWith("https://shop.example/products/hat?size=M&colour=Tan", { size: "", colour: null })).toBe("/products/hat");
  });
});
