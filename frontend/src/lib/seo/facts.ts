import type { Product } from "@/lib/api/products";

/** Google's word for who a piece is for, in the product feed and in product data (R4); empty when not known. */
export function genderOf(p: Product): string {
  return p.made_for ? { men: "male", women: "female", everyone: "unisex" }[p.made_for] : "";
}

/** What it is made of: the first Details row named Material or Leather, in any letter case; empty when none. */
export function materialOf(p: Product): string {
  return p.details.find((d) => ["material", "leather"].includes(d.label.trim().toLowerCase()))?.value.trim() ?? "";
}
