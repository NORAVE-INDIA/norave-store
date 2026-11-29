import type { Site } from "@/lib/api/site";
import type { Section } from "@/lib/api/sections";

/**
 * The home page as it was before the section builder: the words and hat, the photo when there is one, the band of
 * names, the first product shown large, the shop grid and the trending rail. Used whenever /v1/home has no
 * sections, so a store that never published sections looks exactly as it did.
 *
 * The old home showed the first product published as its featured one, which only the page knows (it has the
 * product list), so it passes that product's slug in. Leave it out when that product has no photo. `title` is the
 * store name, used as the headline when the home has none.
 */
export function legacyHomeSections(home: Site["home"], featuredSlug?: string, title = ""): Section[] {
  // An empty headline falls back to the store name, so the page never loses its title heading.
  const out: Section[] = [{ id: "legacy-hero", type: "hero", eyebrow: home.eyebrow, headline: home.headline || title, body: home.body, cta: home.cta, hat: true }];
  if (home.hero) {
    out.push({
      id: "legacy-photo",
      type: "photo",
      image: home.hero.image,
      alt: home.hero.alt,
      focus: home.hero.focus || "50% 50%",
      eyebrow: home.eyebrow,
      caption: home.body.trim() ? home.body : "",
    });
  }
  out.push({ id: "legacy-band", type: "band" });
  if (featuredSlug) out.push({ id: "legacy-featured", type: "featured", product_slug: featuredSlug, button_label: "" });
  out.push({ id: "shop", type: "products", heading: "", layout: "grid", view_all: "" }, { id: "legacy-trending", type: "trending" });
  return out;
}
