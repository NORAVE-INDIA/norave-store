import { X } from "lucide-react";
import Link from "next/link";

import type { SearchPart, Understood } from "@/lib/api/collections";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { CHIP } from "./layout";

type Part = { part: SearchPart; label: string };

const or = (list: string[]) => list.join(" or ");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function priceLabel(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${formatPrice(min)} to ${formatPrice(max)}`;
  if (max !== null) return `Under ${formatPrice(max)}`;
  if (min !== null) return `From ${formatPrice(min)}`;
  return null;
}

/** What a long search was read as, one chip per part, in the order a shopper says them. */
export function partsOf(u: Understood): Part[] {
  const out: Part[] = [];
  const add = (part: SearchPart, label: string | null) => {
    if (label) out.push({ part, label });
  };
  add("collections", u.collections.length ? or(u.collections.map((c) => c.name)) : null);
  add("words", u.words.length ? `“${u.words.join(" ")}”` : null);
  add("colours", u.colours.length ? capital(or(u.colours)) : null);
  add("sizes", u.sizes.length ? `Size ${or(u.sizes)}` : null);
  add("price", priceLabel(u.min_price_paise, u.max_price_paise));
  add("offers", u.offers ? "On offer" : null);
  add("ready", u.ready ? "Ready to ship" : null);
  add("occasion", u.occasion ? `For ${u.occasion}` : null);
  add("sort", u.sort === "price_asc" ? "Lowest price first" : u.sort === "price_desc" ? "Highest price first" : null);
  return out;
}

/** The piece a long search asks for, as a page headline ("Boots", "Wallet"), or null when no piece was read. */
export function pieceOf(u: Understood): string | null {
  if (u.collections.length) return or(u.collections.map((c) => c.name));
  if (u.words.length) return capital(u.words.join(" "));
  return null;
}

/** The line that says which wish was let go because nothing fitted them all, or null. */
export function droppedLine(u: Understood): string | null {
  const lines: Record<string, string> = {
    sizes: `None in size ${or(u.sizes)}, so here is every size.`,
    price: "None at that price, so here is every price.",
    colours: `None in ${or(u.colours).toLowerCase()}, so here is every colour.`,
    ready: "None ready to ship just now, so here is every piece.",
    words: "Nothing matched every word, so here is every piece of that kind.",
  };
  const said = u.dropped.map((d) => lines[d]).filter(Boolean);
  return said.length ? said.join(" ") : null;
}

type Props = {
  understood: Understood;
  /** Takes a part away in place (the sheet). */
  onDrop?: (part: SearchPart) => void;
  /** Where taking a part away goes (the search page: a link that works without scripts). */
  dropHref?: (part: SearchPart) => string;
};

/**
 * What the search understood from a long sentence (owner, 10 Dec 2026): "Boots · Black · Size 32 · For wedding", each
 * chip with a close button that searches again without it, and a calm line when a wish had to be let go. A wish let go
 * stays on its chip, faded and struck, so the shopper sees what the pieces leave out.
 */
export function UnderstoodChips({ understood, onDrop, dropHref }: Props) {
  const parts = partsOf(understood);
  if (parts.length === 0) return null;
  const note = droppedLine(understood);
  return (
    <section aria-label="What the search understood" className="flex flex-col gap-2.5">
      <h3 className={cn(LABEL, "px-1 text-muted-foreground")}>Looking for</h3>
      <ul className="flex list-none flex-wrap gap-2">
        {parts.map(({ part, label }) => {
          const letGo = understood.dropped.includes(part);
          const close = `Search without ${label}`;
          const icon = <X aria-hidden strokeWidth={1.5} className="size-3.5" />;
          return (
            <li key={part} className={cn(CHIP, "gap-0.5 pr-0", letGo && "pr-4 text-muted-foreground")}>
              <span className={cn(letGo && "line-through decoration-1")}>{label}</span>
              {letGo ? null : dropHref ? (
                <Link href={dropHref(part)} replace scroll={false} aria-label={close} className={CLOSE}>
                  {icon}
                </Link>
              ) : onDrop ? (
                <button type="button" onClick={() => onDrop(part)} aria-label={close} className={CLOSE}>
                  {icon}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {note ? (
        <p role="status" className="px-1 text-sm text-muted-foreground">
          {note}
        </p>
      ) : null}
    </section>
  );
}

// A round close the chip's full height, so the tap is 44 by 44 and the X sits close to the words.
const CLOSE =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-200 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
