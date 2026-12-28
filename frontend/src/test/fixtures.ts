import type { Look, Product, ProductCard, ProductImage, ProductVariant } from "@/lib/api/products";

export function fixtureImage(over: Partial<ProductImage> = {}): ProductImage {
  return {
    alt: "A belt",
    width: 1280,
    height: 1600,
    sources: [
      { width: 320, src: "https://media.example.test/a/320.webp" },
      { width: 640, src: "https://media.example.test/a/640.webp" },
      { width: 1280, src: "https://media.example.test/a/1280.webp" },
    ],
    ...over,
  };
}

export function fixtureCard(over: Partial<ProductCard> = {}): ProductCard {
  return {
    slug: "test-belt",
    name: "Test Belt",
    price_paise: 349900,
    mrp_paise: 399900,
    image: fixtureImage(),
    hover_image: fixtureImage({ alt: "Second" }),
    stock: "in_stock",
    sell_state: "ready",
    ...over,
  };
}

/** A look of the men's runway: a cut-out, as every look was before the women's side. */
export function fixtureLook(over: Partial<Look> = {}): Look {
  return { id: "look-1", title: "", side: "men", kind: "cut_out", line: "", image: fixtureImage(), focus: "50% 50%", shots: [], pieces: [], ...over };
}

export function fixtureVariant(over: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: "v1",
    sku: "TB-32",
    size: "32",
    colour: null,
    price_paise: 349900,
    mrp_paise: 399900,
    stock: "in_stock",
    left: null,
    ...over,
  };
}

export function fixtureProduct(over: Partial<Product> = {}): Product {
  return {
    slug: "test-belt",
    details: [],
    questions: [],
    fit_note: "",
    made_for: null,
    size_chart: null,
    name: "Test Belt",
    description: "Full grain leather.",
    seo_title: "",
    seo_description: "",
    images: [fixtureImage()],
    lookbook: [],
    pairs: [],
    batch: null,
    variants: [
      fixtureVariant(),
      fixtureVariant({ id: "v2", sku: "TB-34", size: "34", stock: "low", left: 2, price_paise: 359900 }),
      fixtureVariant({ id: "v3", sku: "TB-36", size: "36", stock: "sold_out" }),
    ],
    price_paise: 349900,
    mrp_paise: 399900,
    stock: "in_stock",
    sell_state: "ready",
    legal: null,
    collections: [],
    ...over,
  };
}
