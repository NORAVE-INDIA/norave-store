import type { CollectionLink, ProductCard as Card } from "@/lib/api/products";
import { type Side, withSide } from "@/lib/side/side";

import { PieceRow } from "./piece-row";

/**
 * More pieces from the piece's first collection, under the looks on the new product page (Phase 19f2): the heading
 * with the way to the whole collection, on the piece's own side once the store has two, then the cards.
 */
export function MoreFrom({ collection, cards, side }: { collection: CollectionLink; cards: Card[]; side: Side | null }) {
  return <PieceRow id="more-from-heading" heading={`More from ${collection.name}`} more={{ label: "View all", href: withSide(`/collections/${collection.slug}`, side) }} cards={cards} hers={side === "women"} />;
}
