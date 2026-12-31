import type { CollectionPage } from "@/lib/api/collections";
import type { Arrival } from "@/lib/api/delivery-load";
import type { Product, ProductImage, SellState, Stock } from "@/lib/api/products";
import type { ReviewsPage } from "@/lib/api/reviews";
import type { Page } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { searchAddress } from "@/lib/media-url";

import { colourOf, genderOf, materialOf } from "./facts";
import { pageSearch, plainDescription } from "./meta";

type Json = Record<string, unknown>;

const CONTEXT = "https://schema.org";
/** A description in structured data is the whole text, not the short meta cut. */
const DESCRIPTION_MAX = 5000;

/** JSON for a script tag: `<` and the line separators are escaped so no value can close the tag or break a parser. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const trimSlash = (url: string) => url.replace(/\/+$/, "");

/** Paise as rupees in a plain decimal string, like 1499.00. */
function rupees(paise: number): string {
  return (paise / 100).toFixed(2);
}

/** Notify me is out of stock (nothing to buy yet), Pre-order is pre-order, and Ready to ship follows its stock. */
/** A Pre-order piece can be bought only while its batch takes reservations; otherwise it is out of stock for now. */
const availability = (stock: Stock, state: SellState, taking: boolean) =>
  state === "notify"
    ? "https://schema.org/OutOfStock"
    : state === "preorder"
      ? taking
        ? "https://schema.org/PreOrder"
        : "https://schema.org/OutOfStock"
      : stock === "sold_out"
        ? "https://schema.org/OutOfStock"
        : "https://schema.org/InStock";

/** The page's product tags for Pinterest and other link previews (R6): what it is, its price and whether it can be bought. */
export function productTags(product: Product): [property: string, content: string][] {
  const word = { PreOrder: "preorder", InStock: "instock" }[availability(product.stock, product.sell_state, product.batch?.state === "taking").split("/").pop()!];
  return [
    ["og:type", "product"],
    ...(product.price_paise > 0 ? ([["product:price:amount", rupees(product.price_paise)], ["product:price:currency", "INR"]] as [string, string][]) : []),
    ["og:availability", word ?? "out of stock"],
  ];
}

/** The largest photo size of each picture. */
function imageUrls(images: ProductImage[], siteUrl: string): string[] {
  return images.map((i) => [...i.sources].sort((a, b) => b.width - a.width)[0]?.src).filter((s): s is string => !!s).map((s) => searchAddress(s, siteUrl));
}

type Offer = { price_paise: number; stock: Stock; sku: string; ends?: string | null };

/** The reading page that tells how returns and refunds work, published from Mission Control (U2). */
export const RETURNS_PAGE = "refunds";

/** The one return policy, written out on the home page and named from every offer by this address. */
const returnPolicyId = (siteUrl: string) => `${trimSlash(siteUrl)}/#return-policy`;

const days = (min: number, max: number) => ({ "@type": "QuantitativeValue", minValue: min, maxValue: max, unitCode: "DAY" });
const counted = (min?: number, max?: number): min is number => min !== undefined && max !== undefined && min >= 0 && max >= min;

/**
 * Delivery for search engines (U2): free to every pin code (owner decision, 18 Nov 2026, the checkout total is the
 * subtotal), the working days to leave us and then with the courier, as set in Mission Control. A pre-order leaves on
 * its batch's day, which availabilityStarts already says, so it gives the courier's days only. Nothing for Notify me
 * (there is nothing to buy yet) or when the store cannot say how long the courier takes.
 */
function shippingOf(arrival: Arrival | null | undefined, state: SellState): Json {
  const { handling_min: hMin, handling_max: hMax, transit_min: tMin, transit_max: tMax } = arrival ?? {};
  if (state === "notify" || !counted(tMin, tMax)) return {};
  const handling = state === "ready" && counted(hMin, hMax) ? { handlingTime: days(hMin, hMax!) } : {};
  return {
    shippingDetails: {
      "@type": "OfferShippingDetails",
      shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "INR" },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "IN" },
      deliveryTime: { "@type": "ShippingDeliveryTime", ...handling, transitTime: days(tMin, tMax!) },
    },
  };
}

/**
 * The reviews the page shows (Phase 8c): each as a Review by its writer ("Aarav S."), and the average stars only from three
 * reviews, as the page shows it. Nothing when none show.
 */
function reviewsJsonLd(page: ReviewsPage | null | undefined): Json {
  if (!page || page.reviews.length === 0) return {};
  return {
    ...(page.average !== null
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: page.average, reviewCount: page.count, bestRating: 5, worstRating: 1 } }
      : {}),
    review: page.reviews.map((r) => ({
      "@type": "Review",
      reviewRating: { "@type": "Rating", ratingValue: r.stars, bestRating: 5, worstRating: 1 },
      author: { "@type": "Person", name: r.name || "Verified buyer" },
      datePublished: r.written_on,
      reviewBody: r.body,
    })),
  };
}

const DAY_ISO_IST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

/** The last day (IST, YYYY-MM-DD) a sale ending at this moment still holds; empty when not a time. */
function validUntil(iso: string): string {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : DAY_ISO_IST.format(t - 1);
}

type ProductOpts = {
  brand: string;
  siteUrl: string;
  reviews?: ReviewsPage | null;
  /** The delivery days; none leaves delivery out. */
  arrival?: Arrival | null;
  /** Whether the returns page is published, so each offer can name the return policy on the home page. */
  returns?: boolean;
};

/**
 * Whether the piece tells a condition other than new in its details (an assembled phone). Search is then never told it is new.
 * shortcut: the condition is left out, not translated; send refurbished or used when such a piece goes on sale.
 */
export const saysCondition = (p: Pick<Product, "details">): boolean => p.details.some((d) => d.label.trim().toLowerCase() === "condition" && !/^(brand )?new$/i.test(d.value.trim()));

/**
 * Product data for search engines. One size (or none): a Product with its Offer. Several sizes: a ProductGroup that
 * varies by size (and colour when there are colours), with each size as its own Product, SKU, address and Offer, the
 * way Google reads clothing and footwear sizes. The details from Mission Control go in as properties either way.
 */
export function productJsonLd(product: Product, opts: ProductOpts): Json {
  const url = `${trimSlash(opts.siteUrl)}/products/${product.slug}`;
  const taking = product.sell_state === "preorder" && product.batch?.state === "taking";
  const delivery: Json = {
    ...shippingOf(opts.arrival, product.sell_state),
    ...(opts.returns ? { hasMerchantReturnPolicy: { "@id": returnPolicyId(opts.siteUrl) } } : {}),
  };
  const offerOf = (o: Offer, at: string): Json => ({
    "@type": "Offer",
    url: at,
    priceCurrency: "INR",
    price: rupees(o.price_paise),
    availability: availability(o.stock, product.sell_state, taking),
    // A reserved piece is dispatched by this day.
    ...(taking && product.batch ? { availabilityStarts: product.batch.dispatch_by } : {}),
    ...(saysCondition(product) ? {} : { itemCondition: "https://schema.org/NewCondition" }),
    ...(o.sku ? { sku: o.sku } : {}),
    // A dated sale's last day (store issue #2), so search shows the price only as long as it holds.
    ...(o.ends && validUntil(o.ends) ? { priceValidUntil: validUntil(o.ends) } : {}),
    ...delivery,
  });
  // No price yet (Coming soon): nothing is offered, so no offer is told, never one at ₹0.
  const priced = product.price_paise > 0;
  const description = plainDescription(product.description, DESCRIPTION_MAX);
  const images = imageUrls(product.images, opts.siteUrl);
  const gender = genderOf(product);
  const material = materialOf(product);
  const colour = colourOf(product);
  const shared: Json = {
    name: product.name,
    ...(description ? { description } : {}),
    ...(images.length ? { image: images } : {}),
    ...(opts.brand ? { brand: { "@type": "Brand", name: opts.brand } } : {}),
    // Who it is for and what it is made of (R4), as the product feed says them. 13 and up is Google's adult.
    ...(gender ? { audience: { "@type": "PeopleAudience", suggestedGender: gender, suggestedMinAge: 13 } } : {}),
    ...(material ? { material } : {}),
    ...(colour ? { color: colour } : {}),
    // The facts written in Mission Control, as name and value pairs search engines and AI assistants read.
    ...(product.details.length
      ? { additionalProperty: product.details.map((d) => ({ "@type": "PropertyValue", name: d.label, value: d.value })) }
      : {}),
    ...reviewsJsonLd(opts.reviews),
  };
  const rows: Offer[] = product.variants.length
    ? product.variants.map((v) => ({ price_paise: v.price_paise, stock: v.stock, sku: v.sku, ends: v.offer_ends_at }))
    : [{ price_paise: product.price_paise, stock: product.stock, sku: "", ends: product.offer_ends_at }];
  // The price range across the sizes, for readers that look only at the main item.
  const prices = rows.map((r) => r.price_paise);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const offers: Json | Json[] =
    low !== high
      ? { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: rupees(low), highPrice: rupees(high), offerCount: rows.length, offers: rows.map((r) => offerOf(r, url)) }
      : rows.length === 1
        ? offerOf(rows[0], url)
        : rows.map((r) => offerOf(r, url));
  // A group needs every size told apart by its size or colour; otherwise the page stays one Product.
  const keys = product.variants.map((v) => `${v.size}|${v.colour ?? ""}`);
  const distinct = keys.every((k) => k !== "|") && new Set(keys).size === keys.length;
  if (product.variants.length > 1 && distinct) {
    const colours = product.variants.some((v) => v.colour);
    return {
      "@context": CONTEXT,
      "@type": "ProductGroup",
      ...shared,
      url,
      productGroupID: product.slug,
      ...(priced ? { offers: low !== high ? offers : { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: rupees(low), highPrice: rupees(high), offerCount: rows.length } } : {}),
      variesBy: ["https://schema.org/size", ...(colours ? ["https://schema.org/color"] : [])],
      hasVariant: product.variants.map((v) => {
        const at = new URL(url);
        if (v.size) at.searchParams.set("size", v.size);
        if (v.colour) at.searchParams.set("colour", v.colour);
        const name = [product.name, v.size, v.colour].filter(Boolean).join(", ");
        return {
          "@type": "Product",
          name,
          ...(v.sku ? { sku: v.sku } : {}),
          ...(v.size ? { size: v.size } : {}),
          ...(v.colour ? { color: v.colour } : {}),
          ...(images.length ? { image: images[0] } : {}),
          ...(opts.brand ? { brand: { "@type": "Brand", name: opts.brand } } : {}),
          url: at.toString(),
          ...(priced ? { offers: offerOf({ price_paise: v.price_paise, stock: v.stock, sku: v.sku }, at.toString()) } : {}),
        };
      }),
    };
  }
  const sku = product.variants.length === 1 ? product.variants[0].sku : "";
  return { "@context": CONTEXT, "@type": "Product", ...shared, ...(sku ? { sku } : {}), url, ...(priced ? { offers } : {}) };
}

/**
 * The questions and answers of a page (a piece, the contact page) as FAQPage data, or null when there are none. Google shows FAQ results only
 * for a few kinds of sites, but AI assistants read the questions and quote the answers.
 */
export function questionsJsonLd(questions: Product["questions"], url: string): Json | null {
  // Answers are at most 800 characters, so the plain text is never cut; one that says nothing in words is left out.
  const items = questions.map((q) => ({ name: q.question, text: plainDescription(q.answer, 2000) })).filter((q) => q.text);
  if (items.length === 0) return null;
  return {
    "@context": CONTEXT,
    "@type": "FAQPage",
    url,
    mainEntity: items.map((q) => ({ "@type": "Question", name: q.name, acceptedAnswer: { "@type": "Answer", text: q.text } })),
  };
}

/**
 * Other ways people type the brand: without the accent ("NORAVE") and in plain case ("Norave"), so a search
 * typed either way finds the same house. Worked out from the published name, never typed here.
 */
export function brandAlternates(name: string): string[] {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "");
  const titled = plain.toLowerCase().replace(/(^|\s)(\S)/g, (_, gap: string, c: string) => gap + c.toUpperCase());
  return [...new Set([plain, titled])].filter((n) => n && n !== name);
}

/**
 * Organization and WebSite for the home page. The logo is the store's own app icon (the diamond mark, square and
 * larger than the 112 pixels Google asks for), so search results show the brand mark beside the name. With the returns
 * page published, the one return policy every product names.
 */
export function homeJsonLd(site: Site, siteUrl: string, returns = false): Json {
  const home = `${trimSlash(siteUrl)}/`;
  const alternateName = brandAlternates(site.brand.name);
  const description = site.seo.description.trim();
  const orgId = `${home}#organization`;
  const sameAs = site.footer.social.map((s) => s.href).filter((h) => h.startsWith("https://"));
  const { email, phone } = site.contact;
  const contactPoint = email || phone ? { "@type": "ContactPoint", contactType: "customer support", ...(email ? { email } : {}), ...(phone ? { telephone: phone } : {}) } : null;
  return {
    "@context": CONTEXT,
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: site.brand.name,
        ...(alternateName.length ? { alternateName } : {}),
        ...(description ? { description } : {}),
        url: home,
        logo: `${home}apple-icon.png`,
        ...(sameAs.length ? { sameAs } : {}),
        ...(contactPoint ? { contactPoint } : {}),
        // The return policy is the published page itself (U2): Google's own fields would also promise change of mind
        // returns, which the store does not take, so they stay out and Merchant Center keeps the full terms.
        ...(returns
          ? { hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", "@id": returnPolicyId(siteUrl), merchantReturnLink: `${home}pages/${RETURNS_PAGE}` } }
          : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${home}#website`,
        name: site.brand.name,
        ...(alternateName.length ? { alternateName } : {}),
        url: home,
        publisher: { "@id": orgId },
      },
    ],
  };
}

/** A Journal story as a blog post by the house. A cover on the store's own address is written out in full. Null for a page that is no story. */
export function storyJsonLd(page: Page, brand: string, siteUrl: string): Json | null {
  if (!page.story) return null;
  const home = `${trimSlash(siteUrl)}/`;
  const url = `${home}pages/${page.slug}`;
  const { description } = pageSearch(page);
  // A document's "Last updated" day counts as a change only after the story's own day.
  const changed = page.sections.reduce((d, s) => (s.type === "document" && s.updated > d ? s.updated : d), page.story.date);
  const house = { "@type": "Organization", "@id": `${home}#organization`, name: brand, url: home };
  return {
    "@context": CONTEXT,
    "@type": "BlogPosting",
    headline: page.title,
    ...(description ? { description } : {}),
    datePublished: page.story.date,
    ...(changed > page.story.date ? { dateModified: changed } : {}),
    image: [new URL(page.story.image, home).toString()],
    author: house,
    publisher: { ...house, logo: { "@type": "ImageObject", url: `${home}apple-icon.png` } },
    mainEntityOfPage: url,
    url,
  };
}

/** A trail of pages from Home, each a site path. */
export function breadcrumbJsonLd(trail: { name: string; path: string }[], siteUrl: string): Json {
  const base = trimSlash(siteUrl);
  return {
    "@context": CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: `${base}${t.path}` })),
  };
}

/** A collection page and the pieces on its first page, as a list in the order they are shown. */
export function collectionJsonLd(page: CollectionPage, siteUrl: string, path = `/collections/${page.collection.slug}`): Json {
  const base = trimSlash(siteUrl);
  const description = plainDescription(page.collection.description, DESCRIPTION_MAX);
  return {
    "@context": CONTEXT,
    "@type": "CollectionPage",
    name: page.collection.name,
    url: `${base}${path}`,
    ...(description ? { description } : {}),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: page.total,
      itemListElement: page.products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${base}/products/${p.slug}`, name: p.name })),
    },
  };
}
