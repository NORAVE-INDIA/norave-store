import type { SellState, Stock } from "@/lib/api/products";

/** Quiet words for a stock state, or null when there is nothing to say. Never colour alone. */
export function stockLabel(stock: Stock, left?: number | null): string | null {
  if (stock === "sold_out") return "Sold out";
  if (stock === "low") return left ? `Only ${left} left` : "Only a few left";
  return null;
}

/** Only a piece that is ready to ship has stock to talk about. Notify me and Pre-order never say sold out or few left. */
export function stockToShow(state: SellState, stock: Stock): Stock {
  return state === "ready" ? stock : "in_stock";
}
