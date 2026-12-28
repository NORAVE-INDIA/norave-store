import { type Section, sectionSchema } from "@/lib/api/sections";
import type { Site } from "@/lib/api/site";
import { HERS } from "@/lib/side/side";

/** Her front page before any section is published for it: the hat with her own search words, the rail, the Lookbook and the shop. */
export function herFirstSections(site: Site): Section[] {
  return [
    { type: "hero", id: "her-hero", eyebrow: "", headline: site.women.title || "For women", body: "", cta: { label: "Shop women", href: HERS.shop }, hat: true },
    { type: "trending", id: "her-rail" },
    { type: "lookbook", id: "her-lookbook", heading: "" },
    { type: "products", id: "her-shop", heading: "", layout: "grid", view_all: "" },
  ].flatMap((s) => sectionSchema.safeParse(s).data ?? []);
}
