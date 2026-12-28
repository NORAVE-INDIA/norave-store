import type { SearchResult } from "@/lib/api/collections";
import { cn } from "@/lib/utils";

/** Says so when the words found nothing and the answer is for the nearest ones the store knows (a slip, or another name for a piece). */
export function Corrected({ result, className }: { result: SearchResult; className?: string }) {
  if (!result.corrected) return null;
  return (
    <p role="status" className={cn("text-muted-foreground break-words", className)}>
      Nothing for “{result.query}”, so here is “{result.corrected}”.
    </p>
  );
}

/** Nothing at all was found: no piece, no collection and no story. */
export const foundNothing = (r: SearchResult) => r.products.length + r.other_products.length === 0 && r.collections.length === 0 && r.stories.length === 0;
