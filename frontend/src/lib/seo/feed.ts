import type { Product } from "@/lib/api/products";
import { searchAddress } from "@/lib/media-url";

import { colourOf, genderOf, materialOf } from "./facts";
import { saysCondition } from "./json-ld";
import { plainDescription } from "./meta";

/**
 * The product feed Google Merchant Center fetches (Phase 2, part 3e): one item per size, from what Mission Control
 * published. Google's product data spec, as RSS 2.0 with the g: names. No GTIN: GS1 codes are not bought (4 Dec
 * 2026), so every item says it has none, and an in-house barcode is never sent.
 */

// Characters XML 1.0 never allows are dropped, so pasted text can never break the file.
const esc = (v: string) => v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const tag = (name: string, value: string) => (value ? `<g:${name}>${esc(value)}</g:${name}>` : "");
const money = (paise: number) => `${(paise / 100).toFixed(2)} INR`;
const trimSlash = (url: string) => url.replace(/\/+$/, "");

/** Google's words for whether a size can be bought now. */
function availability(p: Product, stock: string): { value: string; date: string } {
  if (p.sell_state === "notify") return { value: "out_of_stock", date: "" };
  if (p.sell_state === "preorder") {
    return p.batch?.state === "taking" && stock !== "sold_out"
      ? { value: "preorder", date: `${p.batch.dispatch_by}T00:00:00+05:30` }
      : { value: "out_of_stock", date: "" };
  }
  return { value: stock === "sold_out" ? "out_of_stock" : "in_stock", date: "" };
}

/** The largest size of each photo, in order. */
const photos = (p: Product) => p.images.map((i) => [...i.sources].sort((a, b) => b.width - a.width)[0]?.src).filter((s): s is string => !!s);

/** The feed items of one product: one per size, or one for a product without sizes. */
export function feedItems(p: Product, opts: { siteUrl: string; brand: string }): string[] {
  const base = `${trimSlash(opts.siteUrl)}/products/${p.slug}`;
  const images = photos(p).map((src) => searchAddress(src, opts.siteUrl));
  const description = plainDescription(p.description, 5000) || p.name;
  const highlights = p.details.slice(0, 10).map((d) => tag("product_highlight", `${d.label}: ${d.value}`));
  const rows = p.variants.length
    ? p.variants
    : [{ id: p.slug, sku: p.slug, size: "", colour: null, price_paise: p.price_paise, mrp_paise: p.mrp_paise, stock: p.stock, left: null }];
  const group = rows.length > 1;
  return rows.map((v) => {
    const link = new URL(base);
    if (group && v.size) link.searchParams.set("size", v.size);
    if (group && v.colour) link.searchParams.set("colour", v.colour);
    const { value, date } = availability(p, v.stock);
    // A sale shows the MRP as the price and the selling price as the sale price.
    const onSale = v.mrp_paise !== null && v.mrp_paise > v.price_paise;
    // The search title says the kind of piece and who it is for ("Western Boots for Men"), which the name alone does not.
    const title = [p.seo_title.trim() || p.name, group ? v.size : "", group ? (v.colour ?? "") : ""].filter(Boolean).join(", ");
    return [
      "<item>",
      tag("id", v.sku || [p.slug, v.size, v.colour].filter(Boolean).join("-")),
      group ? tag("item_group_id", p.slug) : "",
      tag("title", [...title].slice(0, 150).join("")),
      tag("description", description),
      tag("link", link.toString()),
      tag("image_link", images[0] ?? ""),
      ...images.slice(1, 11).map((src) => tag("additional_image_link", src)),
      tag("availability", value),
      tag("availability_date", date),
      tag("price", money(onSale ? (v.mrp_paise as number) : v.price_paise)),
      onSale ? tag("sale_price", money(v.price_paise)) : "",
      tag("brand", opts.brand),
      tag("condition", "new"),
      tag("identifier_exists", "no"),
      tag("size", v.size),
      tag("color", v.colour || colourOf(p)),
      tag("gender", genderOf(p)),
      tag("age_group", "adult"),
      tag("material", materialOf(p)),
      tag("product_type", p.collections[0]?.name ?? ""),
      ...highlights,
      "</item>",
    ]
      .filter(Boolean)
      .join("");
  });
}

/** The whole feed file. */
export function feedXml(products: Product[], opts: { siteUrl: string; brand: string }): string {
  // Google refuses an item with no price, so a Coming soon piece joins the feed when it has one. Every item here is
  // called new, so a piece with a condition of its own stays out.
  const items = products.filter((p) => p.price_paise > 0 && !saysCondition(p)).flatMap((p) => feedItems(p, opts)).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${esc(opts.brand)}</title><link>${esc(trimSlash(opts.siteUrl))}/</link><description>${esc(opts.brand)} products</description>
${items}
</channel></rss>
`;
}
