import { describe, expect, it } from "vitest";

import { fixtureProduct, fixtureVariant } from "@/test/fixtures";

import { feedItems, feedXml } from "./feed";

const opts = { siteUrl: "https://norave.example/", brand: "NORAVÉ" };

describe("Merchant Center feed", () => {
  it("makes one item per size with its own id, link, price and sale price, grouped by product", () => {
    const p = fixtureProduct({
      sell_state: "ready",
      variants: [fixtureVariant({ sku: "TB-32", size: "32" }), fixtureVariant({ id: "v2", sku: "TB-34", size: "34", stock: "sold_out", mrp_paise: null })],
      details: [{ label: "Material", value: "Full grain leather" }],
    });
    const [a, b] = feedItems(p, opts);
    expect(a).toContain("<g:id>TB-32</g:id>");
    expect(a).toContain("<g:item_group_id>test-belt</g:item_group_id>");
    expect(a).toContain("<g:link>https://norave.example/products/test-belt?size=32</g:link>");
    expect(a).toContain("<g:price>3999.00 INR</g:price><g:sale_price>3499.00 INR</g:sale_price>");
    expect(a).toContain("<g:availability>in_stock</g:availability>");
    expect(a).toContain("<g:product_highlight>Material: Full grain leather</g:product_highlight>");
    expect(a).toContain("<g:identifier_exists>no</g:identifier_exists>");
    expect(b).toContain("<g:availability>out_of_stock</g:availability>");
    expect(b).toContain("<g:price>3499.00 INR</g:price>");
    expect(b).not.toContain("sale_price");
  });

  it("says pre-order with the dispatch day while a batch takes reservations, and out of stock for Notify me", () => {
    const taking = fixtureProduct({ sell_state: "preorder", variants: [fixtureVariant()], batch: { label: "Batch 01", pieces: 30, reserved: 2, go_ahead: 10, closes_on: "2026-12-20", dispatch_by: "2027-01-15", new_date: false, state: "taking" } });
    expect(feedItems(taking, opts)[0]).toContain("<g:availability>preorder</g:availability><g:availability_date>2027-01-15T00:00:00+05:30</g:availability_date>");
    expect(feedItems(fixtureProduct({ sell_state: "notify", variants: [fixtureVariant()] }), opts)[0]).toContain("<g:availability>out_of_stock</g:availability>");
  });

  it("escapes text so a product name can never break the file", () => {
    const xml = feedXml([fixtureProduct({ name: "Belt & <Buckle>", variants: [fixtureVariant()] })], opts);
    expect(xml).toContain("<g:title>Belt &amp; &lt;Buckle&gt;</g:title>");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });

  it("never offers a sold out size for pre-order, and drops characters XML does not allow", () => {
    const p = fixtureProduct({
      name: "Hat\u000b",
      sell_state: "preorder",
      variants: [fixtureVariant({ stock: "sold_out" })],
      batch: { label: "Batch 01", pieces: 30, reserved: 30, go_ahead: 10, closes_on: "2026-12-20", dispatch_by: "2027-01-15", new_date: false, state: "taking" },
    });
    const [item] = feedItems(p, opts);
    expect(item).toContain("<g:availability>out_of_stock</g:availability>");
    expect(item).toContain("<g:title>Hat</g:title>");
  });
});
