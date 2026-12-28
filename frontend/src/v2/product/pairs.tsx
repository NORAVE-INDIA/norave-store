import type { ProductCard as Card } from "@/lib/api/products";
import type { Side } from "@/lib/side/side";

import { PieceRow } from "./piece-row";

/**
 * Wear it with (U4): the pieces the team picked in Mission Control to wear with this one, in their order, under the
 * looks and above More from.
 */
export function WearWith({ cards, side }: { cards: Card[]; side: Side | null }) {
  return <PieceRow id="wear-with-heading" heading="Wear it with" cards={cards} hers={side === "women"} from="pairs" />;
}
