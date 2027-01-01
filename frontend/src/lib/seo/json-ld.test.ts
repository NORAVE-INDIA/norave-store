import { describe, expect, it } from "vitest";

import type { Product } from "@/lib/api/products";
import type { Site } from "@/lib/api/site";

import { brandAlternates, breadcrumbJsonLd, homeJsonLd, productJsonLd, productTags, questionsJsonLd, serializeJsonLd } from "./json-ld";

const SITE = "https://shop.example";

describe("serializeJsonLd", () => {
  it("escapes < so a name can never close the script tag", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(out).toContain("\\u003c/script>");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });
  it("escapes the line separators that break older parsers", () => {
    const out = serializeJsonLd({ a: "x\u2028y\u2029z" });
    expect(out).not.toMatch(/[\u2028\u2029]/);
    expect(JSON.parse(out).a).toBe("x\u2028y\u2029z");
  });
});

const img = (n: number) => ({ alt: "", width: 2000, height: 1000, sources: [{ width: 400, src: `https://cdn.x/${n}-400.jpg` }, { width: 1600, src: `https://cdn.x/${n}-1600.jpg` }] });
const variant = (over: Partial<Product["variants"][number]> = {}) => ({ id: "v", sku: "SKU1", size: "32", colour: null, price_paise: 149900, mrp_paise: null, stock: "in_stock" as const, left: null, ...over });
const product = (over: Partial<Product> = {}): Product => ({
  slug: "classic-belt",
  batch: null,
  details: [],
  questions: [],
  fit_note: "",
  made_for: null,
  size_chart: null,
  name: "Classic Belt",
  seo_title: "",
  seo_description: "",
  description: "A **full grain** belt.",
  images: [img(1), img(2)],
  lookbook: [],
  pairs: [],
  variants: [variant()],
  price_paise: 149900,
  mrp_paise: null,
  stock: "in_stock",
  sell_state: "ready",
  legal: null,
  collections: [],
  ...over,
});

describe("productTags", () => {
  const batch = { label: "Batch 01", pieces: 30, reserved: 4, go_ahead: 20, closes_on: "2026-11-30", dispatch_by: "2027-01-15", new_date: false, state: "taking" as const };
  const said = (over: Partial<Product> = {}) => Object.fromEntries(productTags(product(over)));
  it("says it is a product, its price and whether it can be bought, in Pinterest's words", () => {
    expect(productTags(product())).toEqual([
      ["og:type", "product"],
      ["product:price:amount", "1499.00"],
      ["product:price:currency", "INR"],
      ["og:availability", "instock"],
    ]);
    expect(said({ sell_state: "preorder", batch })["og:availability"]).toBe("preorder");
    expect(said({ sell_state: "preorder", batch: null })["og:availability"]).toBe("out of stock");
    expect(said({ sell_state: "notify" })["og:availability"]).toBe("out of stock");
    expect(said({ stock: "sold_out" })["og:availability"]).toBe("out of stock");
  });
});

describe("productJsonLd selling state", () => {
  const offerOf = (over: Partial<Product>) => {
    const ld = productJsonLd(product(over), { brand: "NORAVE", siteUrl: SITE }) as { offers: { availability: string } };
    return ld.offers.availability;
  };
  const open = { label: "Batch 01", pieces: 30, reserved: 4, go_ahead: 20, closes_on: "2026-11-30", dispatch_by: "2027-01-15", new_date: false, state: "taking" as const };
  it("shows Notify me as out of stock, Pre-order as pre-order and Ready to ship by its stock", () => {
    expect(offerOf({ sell_state: "notify" })).toBe("https://schema.org/OutOfStock");
    expect(offerOf({ sell_state: "preorder", batch: open })).toBe("https://schema.org/PreOrder");
    // A Pre-order piece whose batch is not taking reservations cannot be bought now.
    expect(offerOf({ sell_state: "preorder", batch: null })).toBe("https://schema.org/OutOfStock");
    expect(offerOf({ sell_state: "preorder", batch: { ...open, state: "full" } })).toBe("https://schema.org/OutOfStock");
    expect(offerOf({ sell_state: "ready" })).toBe("https://schema.org/InStock");
    expect(offerOf({ sell_state: "ready", variants: [variant({ stock: "sold_out" })] })).toBe("https://schema.org/OutOfStock");
  });
  it("names the dispatch date on a pre-order offer", () => {
    const ld = productJsonLd(product({ sell_state: "preorder", batch: open }), { brand: "NORAVE", siteUrl: SITE }) as { offers: { availabilityStarts?: string } };
    expect(ld.offers.availabilityStarts).toBe("2027-01-15");
  });
  it("gives a dated sale's last day in IST, and nothing when no sale runs", () => {
    const until = (over: Partial<Product>) =>
      (productJsonLd(product(over), { brand: "NORAVE", siteUrl: SITE }) as { offers: { priceValidUntil?: string } }).offers.priceValidUntil;
    expect(until({ variants: [variant({ offer_ends_at: "2026-12-24T12:30:00Z" })] })).toBe("2026-12-24");
    // A sale ending at midnight IST holds through the day before.
    expect(until({ variants: [variant({ offer_ends_at: "2026-12-24T18:30:00Z" })] })).toBe("2026-12-24");
    expect(until({})).toBeUndefined();
  });
});

describe("productJsonLd", () => {
  it("builds a Product with plain description, absolute largest images, brand and url", () => {
    const ld = productJsonLd(product(), { brand: "NORAVE", siteUrl: SITE });
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Classic Belt",
      description: "A full grain belt.",
      image: ["https://cdn.x/1-1600.jpg", "https://cdn.x/2-1600.jpg"],
      brand: { "@type": "Brand", name: "NORAVE" },
      url: `${SITE}/products/classic-belt`,
      sku: "SKU1",
    });
  });
  it("makes one Offer for a single variant with price in rupees as a decimal string", () => {
    const ld = productJsonLd(product(), { brand: "NORAVE", siteUrl: SITE });
    expect(ld.offers).toEqual({
      "@type": "Offer",
      url: `${SITE}/products/classic-belt`,
      priceCurrency: "INR",
      price: "1499.00",
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      sku: "SKU1",
    });
  });
  it("never calls a piece new when its details tell a condition of its own", () => {
    const ld = productJsonLd(product({ details: [{ label: " Condition", value: "Assembled" }] }), { brand: "B", siteUrl: SITE });
    expect(ld.offers).not.toHaveProperty("itemCondition");
    expect(productJsonLd(product({ details: [{ label: "Condition", value: "New" }] }), { brand: "B", siteUrl: SITE }).offers).toHaveProperty("itemCondition");
  });
  it("keeps paise in the decimal", () => {
    const ld = productJsonLd(product({ variants: [variant({ price_paise: 149950 })] }), { brand: "B", siteUrl: SITE });
    expect((ld.offers as { price: string }).price).toBe("1499.50");
  });
  it("makes a ProductGroup by size when there are several sizes, each with its own sku, address and offer", () => {
    const ld = productJsonLd(product({ variants: [variant({ sku: "A", size: "32" }), variant({ sku: "B", size: "34", stock: "sold_out", price_paise: 250000 })] }), { brand: "B", siteUrl: SITE });
    expect(ld).toMatchObject({ "@type": "ProductGroup", productGroupID: "classic-belt", variesBy: ["https://schema.org/size"], url: `${SITE}/products/classic-belt` });
    expect(ld.offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: "1499.00", highPrice: "2500.00", offerCount: 2 });
    const sizes = ld.hasVariant as Record<string, unknown>[];
    expect(sizes.map((v) => [v.sku, v.size, v.url])).toEqual([
      ["A", "32", `${SITE}/products/classic-belt?size=32`],
      ["B", "34", `${SITE}/products/classic-belt?size=34`],
    ]);
    expect(sizes[1].offers).toMatchObject({ price: "2500.00", priceCurrency: "INR", availability: "https://schema.org/OutOfStock" });
  });
  it("stays one Product with all its offers when the sizes cannot be told apart", () => {
    const ld = productJsonLd(product({ variants: [variant({ sku: "A", size: "", price_paise: 100000 }), variant({ sku: "B", size: "", price_paise: 250000 })] }), { brand: "B", siteUrl: SITE });
    expect(ld["@type"]).toBe("Product");
    expect(ld.offers).toMatchObject({ "@type": "AggregateOffer", lowPrice: "1000.00", highPrice: "2500.00", offerCount: 2 });
  });
  it("varies by colour too when the sizes have colours", () => {
    const ld = productJsonLd(product({ variants: [variant({ size: "S", colour: "Tan" }), variant({ size: "S", colour: "Black" })] }), { brand: "B", siteUrl: SITE });
    expect(ld.variesBy).toEqual(["https://schema.org/size", "https://schema.org/color"]);
    expect((ld.hasVariant as Record<string, unknown>[])[1]).toMatchObject({ color: "Black", name: "Classic Belt, S, Black" });
  });
  it("gives every product and size the fields Google requires", () => {
    for (const p of [product(), product({ variants: [variant({ sku: "A", size: "32" }), variant({ sku: "B", size: "34" })] })]) {
      const ld = productJsonLd(p, { brand: "B", siteUrl: SITE });
      const items = (ld.hasVariant as Record<string, unknown>[] | undefined) ?? [ld];
      for (const item of items) {
        expect(item.name, "name").toBeTruthy();
        const offer = item.offers as Record<string, unknown>;
        for (const key of ["price", "priceCurrency", "availability", "url"]) expect(offer[key], key).toBeTruthy();
      }
    }
  });
  it("treats low stock as in stock", () => {
    const ld = productJsonLd(product({ variants: [variant({ stock: "low", left: 2 })] }), { brand: "B", siteUrl: SITE });
    expect((ld.offers as { availability: string }).availability).toBe("https://schema.org/InStock");
  });
  it("falls back to the product price when there are no variants, and omits empty fields", () => {
    const ld = productJsonLd(product({ variants: [], images: [], description: "", stock: "sold_out" }), { brand: "B", siteUrl: SITE });
    expect(ld.image).toBeUndefined();
    expect(ld.description).toBeUndefined();
    expect(ld.sku).toBeUndefined();
    expect(ld.offers).toMatchObject({ "@type": "Offer", price: "1499.00", availability: "https://schema.org/OutOfStock" });
    expect((ld.offers as Record<string, unknown>).sku).toBeUndefined();
  });
  it("omits sku when the single variant has none", () => {
    const ld = productJsonLd(product({ variants: [variant({ sku: "" })] }), { brand: "B", siteUrl: SITE });
    expect(ld.sku).toBeUndefined();
  });
  it("leaves out the brand when the site has no name yet", () => {
    expect(productJsonLd(product(), { brand: "", siteUrl: SITE })).not.toHaveProperty("brand");
  });
  it("never adds ratings or reviews", () => {
    const ld = productJsonLd(product(), { brand: "B", siteUrl: SITE });
    expect(ld).not.toHaveProperty("aggregateRating");
    expect(ld).not.toHaveProperty("review");
  });
});

const site = (over: Partial<Site> = {}): Site =>
  ({
    brand: { name: "NORAVE", tagline: "" },
    announcement: null,
    nav: [],
    footer: { columns: [], social: [{ network: "instagram", label: "Instagram", href: "https://instagram.com/x" }, { network: "x", label: "Local", href: "/local" }], note: "" },
    contact: { email: "care@x.co", phone: "", hours: "", questions: [] },
    fonts: { heading: "", body: "" },
    theme: { greys: "" },
    home: { eyebrow: "", headline: "h", body: "", cta: null },
    seo: { title: "", title_template: "", description: "" },
    preview: false,
    ...over,
  }) as Site;

describe("brandAlternates", () => {
  it("adds the name without the accent and in plain case, never the name itself", () => {
    expect(brandAlternates("NORAVÉ")).toEqual(["NORAVE", "Norave"]);
    expect(brandAlternates("NORAVE")).toEqual(["Norave"]);
    expect(brandAlternates("")).toEqual([]);
    expect(brandAlternates("NORAVÉ Western")).toEqual(["NORAVE Western", "Norave Western"]);
  });

  it("points the Organization logo at the store's own square mark", () => {
    const org = (homeJsonLd(site(), SITE) as { "@graph": Record<string, unknown>[] })["@graph"][0];
    expect(org.logo).toBe(`${SITE}/apple-icon.png`);
  });
});

describe("homeJsonLd", () => {
  it("builds Organization and WebSite with stable ids", () => {
    const ld = homeJsonLd(site(), SITE) as { "@graph": Record<string, unknown>[] };
    const [org, web] = ld["@graph"];
    expect(org).toMatchObject({
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "NORAVE",
      url: `${SITE}/`,
      sameAs: ["https://instagram.com/x"],
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: "care@x.co" },
    });
    expect(web).toMatchObject({ "@type": "WebSite", "@id": `${SITE}/#website`, name: "NORAVE", url: `${SITE}/`, publisher: { "@id": `${SITE}/#organization` } });
    expect(org.logo).toBe(`${SITE}/apple-icon.png`);
  });
  it("leaves out contactPoint and sameAs when there is nothing to say", () => {
    const s = site();
    s.contact.email = "";
    s.footer.social = [];
    const org = (homeJsonLd(s, `${SITE}/`) as { "@graph": Record<string, unknown>[] })["@graph"][0];
    expect(org).not.toHaveProperty("contactPoint");
    expect(org).not.toHaveProperty("sameAs");
    expect(org.url).toBe(`${SITE}/`);
  });
  it("uses the phone when there is no email, and never an empty field", () => {
    const s = site();
    s.contact.email = "";
    s.contact.phone = "+911234567890";
    const org = (homeJsonLd(s, SITE) as { "@graph": Record<string, unknown>[] })["@graph"][0];
    expect(org.contactPoint).toEqual({ "@type": "ContactPoint", contactType: "customer support", telephone: "+911234567890" });
  });
});

describe("breadcrumbJsonLd", () => {
  it("numbers the trail from 1 with absolute urls", () => {
    expect(breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }], SITE)).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Contact", item: `${SITE}/contact` },
      ],
    });
  });
});

describe("details and questions in structured data", () => {
  it("lists the details as properties and the questions as FAQPage, with plain text answers", () => {
    const p = product({ details: [{ label: "Material", value: "Wool felt" }], questions: [{ question: "Does it run small?", answer: "Order **your usual** size." }] });
    const ld = productJsonLd(p, { brand: "NORAVÉ", siteUrl: SITE }) as Record<string, unknown>;
    expect(ld.additionalProperty).toEqual([{ "@type": "PropertyValue", name: "Material", value: "Wool felt" }]);
    expect(questionsJsonLd(p.questions, `${SITE}/products/${p.slug}`)).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [{ "@type": "Question", name: "Does it run small?", acceptedAnswer: { "@type": "Answer", text: "Order your usual size." } }],
    });
  });

  it("adds nothing when the product has no details or questions", () => {
    const p = product();
    expect(productJsonLd(p, { brand: "NORAVÉ", siteUrl: SITE })).not.toHaveProperty("additionalProperty");
    expect(questionsJsonLd(p.questions, SITE)).toBeNull();
  });
});

describe("productJsonLd reviews", () => {
  const review = (n: number) => ({ id: `r${n}`, stars: n % 5 + 1, body: `Words of review ${n} about the belt.`, size: "32", written_on: "2026-12-10", photos: 0, reply: "", name: n === 0 ? "Aarav S." : "", avatar: false, picture: "", verified: true });
  const page = (count: number) => ({ count, average: count >= 3 ? 4.3 : null, reviews: Array.from({ length: Math.min(count, 6) }, (_, i) => review(i)), next_cursor: "", fit: { small: 0, true: 0, large: 0 } });
  type Ld = { review?: { reviewRating: { ratingValue: number }; author: { name: string }; datePublished: string }[]; aggregateRating?: { ratingValue: number; reviewCount: number } };

  it("adds nothing without reviews", () => {
    for (const reviews of [undefined, null, page(0)]) {
      const ld = productJsonLd(product(), { brand: "B", siteUrl: SITE, reviews }) as Ld;
      expect(ld.review).toBeUndefined();
      expect(ld.aggregateRating).toBeUndefined();
    }
  });
  it("marks up one review without an average", () => {
    const ld = productJsonLd(product(), { brand: "B", siteUrl: SITE, reviews: page(1) }) as Ld;
    expect(ld.review).toHaveLength(1);
    expect(ld.review?.[0]).toMatchObject({ reviewRating: { ratingValue: 1 }, author: { name: "Aarav S." }, datePublished: "2026-12-10" });
    expect(ld.aggregateRating).toBeUndefined();
  });
  it("gives the average from three reviews, on a group of sizes too", () => {
    const two = [variant({ id: "a", size: "32" }), variant({ id: "b", size: "34", sku: "SKU2" })];
    const ld = productJsonLd(product({ variants: two }), { brand: "B", siteUrl: SITE, reviews: page(3) }) as Ld & { "@type": string };
    expect(ld["@type"]).toBe("ProductGroup");
    expect(ld.aggregateRating).toMatchObject({ ratingValue: 4.3, reviewCount: 3 });
    expect(ld.review).toHaveLength(3);
    expect(ld.review?.[1].author.name).toBe("Verified buyer");
  });
});

describe("delivery and returns in the product data (U2)", () => {
  const arrival = { arrive_from: "2026-12-23", arrive_by: "2026-12-31", handling_min: 2, handling_max: 4, transit_min: 3, transit_max: 7 };
  const free = { "@type": "MonetaryAmount", value: 0, currency: "INR" };
  const days = (minValue: number, maxValue: number) => ({ "@type": "QuantitativeValue", minValue, maxValue, unitCode: "DAY" });
  type Offer = { shippingDetails?: Record<string, unknown> & { deliveryTime: Record<string, unknown> }; hasMerchantReturnPolicy?: unknown };
  const ld = (over: Partial<Product>, opts: { arrival?: typeof arrival | null; returns?: boolean } = { arrival, returns: true }) =>
    productJsonLd(product(over), { brand: "NORAVE", siteUrl: `${SITE}/`, ...opts }) as { offers: Offer | { offers?: Offer[] }; hasVariant?: { offers: Offer }[] };

  it("gives one size free delivery to India, the days to leave us and the courier's days, and names the one return policy", () => {
    const offer = ld({}).offers as Offer;
    expect(offer.shippingDetails).toEqual({
      "@type": "OfferShippingDetails",
      shippingRate: free,
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "IN" },
      deliveryTime: { "@type": "ShippingDeliveryTime", handlingTime: days(2, 4), transitTime: days(3, 7) },
    });
    expect(offer.hasMerchantReturnPolicy).toEqual({ "@id": `${SITE}/#return-policy` });
  });

  it("puts them on every size of a group, and on a sold out size too", () => {
    const sizes = [variant({ id: "a", size: "32" }), variant({ id: "b", size: "34", stock: "sold_out", sku: "SKU2" })];
    const group = ld({ variants: sizes });
    expect(group.hasVariant).toHaveLength(2);
    for (const v of group.hasVariant!) {
      expect(v.offers.shippingDetails?.deliveryTime).toMatchObject({ handlingTime: days(2, 4), transitTime: days(3, 7) });
      expect(v.offers.hasMerchantReturnPolicy).toEqual({ "@id": `${SITE}/#return-policy` });
    }
  });

  it("gives a pre-order the courier's days only, as it leaves on its batch's day", () => {
    const batch = { label: "Batch 01", pieces: 30, reserved: 4, go_ahead: 20, closes_on: "2026-11-30", dispatch_by: "2027-01-15", new_date: false, state: "taking" as const };
    const offer = ld({ sell_state: "preorder", batch }).offers as Offer & { availabilityStarts?: string };
    expect(offer.availabilityStarts).toBe("2027-01-15");
    expect(offer.shippingDetails?.deliveryTime).toEqual({ "@type": "ShippingDeliveryTime", transitTime: days(3, 7) });
    expect(offer.shippingDetails?.shippingRate).toEqual(free);
  });

  it("gives Notify me no delivery, as there is nothing to buy yet", () => {
    expect((ld({ sell_state: "notify" }).offers as Offer).shippingDetails).toBeUndefined();
  });

  it("says nothing of delivery when the days cannot be read, and names no policy without the returns page", () => {
    const none = ld({}, { arrival: null, returns: false }).offers as Offer;
    expect(none.shippingDetails).toBeUndefined();
    expect(none.hasMerchantReturnPolicy).toBeUndefined();
    // An answer from before the day counts gives dates only: no delivery data rather than a guess.
    const old = ld({}, { arrival: { arrive_from: "2026-12-23", arrive_by: "2026-12-31" } as typeof arrival }).offers as Offer;
    expect(old.shippingDetails).toBeUndefined();
  });

  it("writes the return policy out once, on the home page's Organization, as the published returns page", () => {
    const [org] = (homeJsonLd(site(), SITE, true) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(org.hasMerchantReturnPolicy).toEqual({ "@type": "MerchantReturnPolicy", "@id": `${SITE}/#return-policy`, merchantReturnLink: `${SITE}/pages/refunds` });
    // Never Google's own return fields, which would also promise change of mind returns.
    expect(JSON.stringify(org)).not.toMatch(/merchantReturnDays|returnPolicyCategory|refundType/);
    const [without] = (homeJsonLd(site(), SITE) as { "@graph": Record<string, unknown>[] })["@graph"];
    expect(without.hasMerchantReturnPolicy).toBeUndefined();
  });
});

describe("who a product is for and its material in structured data (R4)", () => {
  const facts = { made_for: "women" as const, details: [{ label: "material", value: "Suede" }, { label: "Colour", value: "Navy, matte" }] };
  const said = { audience: { "@type": "PeopleAudience", suggestedGender: "female", suggestedMinAge: 13 }, material: "Suede", color: "Navy" };
  it("says both on one product and on a group of sizes", () => {
    const opts = { brand: "NORAVÉ", siteUrl: SITE };
    expect(productJsonLd(product(facts), opts)).toMatchObject({ "@type": "Product", ...said });
    const sizes = [variant(), variant({ id: "v2", sku: "SKU2", size: "34" })];
    expect(productJsonLd(product({ ...facts, variants: sizes }), opts)).toMatchObject({ "@type": "ProductGroup", ...said });
  });
  it("leaves out what Mission Control does not say", () => {
    const ld = productJsonLd(product(), { brand: "NORAVÉ", siteUrl: SITE });
    expect(ld).not.toHaveProperty("audience");
    expect(ld).not.toHaveProperty("material");
    expect(ld).not.toHaveProperty("color");
  });
});
