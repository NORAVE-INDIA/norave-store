import type { Stock } from "@/lib/api/products";

/** Quiet words for a stock state, or null when there is nothing to say. Never colour alone. */
export function stockLabel(stock: Stock, left?: number | null): string | null {
  if (stock === "sold_out") return "Sold out";
  if (stock === "low") return left ? `Only ${left} left` : "Only a few left";
  return null;
}
