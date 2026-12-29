"use client";

import { useIsPresent } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { formatPrice } from "@/lib/format/price";

type Props = {
  /** Around the page's own button: the bar comes once it has gone off the top of the screen. */
  own: RefObject<HTMLDivElement | null>;
  name: string;
  paise: number;
  /** The chosen size and colour, "" when the piece comes in only one. */
  choice: string;
  /** The button, in the bar's own size. */
  children: ReactNode;
};

/** Whether the element has gone off the top of the screen; null until it first does, so a page never scrolled holds no bar. */
function usePassed(own: RefObject<HTMLDivElement | null>): boolean | null {
  const [passed, setPassed] = useState<boolean | null>(null);
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    const watch = new IntersectionObserver(
      (entries) => {
        const gone = !entries[entries.length - 1].isIntersecting;
        setPassed((was) => (gone ? true : was === null ? null : false));
      },
      // Everything below the screen counts as on it, so only leaving by the top is told, a jump down the page included.
      { rootMargin: "0px 0px 100000px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [own]);
  return passed;
}

/**
 * The slim bar at the top of a product page (owner, 29 Dec 2026): the piece's name, its price and its button, once the
 * page's own button has scrolled away. It stands where the header was, and gives the place back when the header returns,
 * so the two never cover the page together. The exceptions are a keyboard on its button and a piece on its way to the
 * bag: then it waits under the header. Nothing is ever held at the foot of the screen, where a bar covered the piece's
 * details (owner, 10 Dec 2026).
 */
export function BuyBar({ own, name, paise, choice, children }: Props) {
  const gone = usePassed(own);
  // A batch that fills while the page is open takes the button away: the bar leaves as the page's own fades.
  const present = useIsPresent();
  if (gone === null) return null;
  const passed = gone && present;
  // On the body: the details column holds still on a computer, and what is inside it would slide under the rest of the page.
  return createPortal(
    <section
      aria-label={name}
      inert={!passed}
      data-passed={passed || undefined}
      className={[
        // More solid than the header: a photo passes right behind these words.
        "fixed inset-x-0 top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md print:hidden",
        // Leaving is quicker than arriving. Less movement asked for: it fades where it stands.
        "transition-[translate,opacity] duration-200 ease-move data-passed:header-away:duration-300 data-passed:header-away:ease-snap",
        "motion-safe:-translate-y-full motion-safe:data-passed:header-away:translate-y-0 motion-safe:starting:-translate-y-full!",
        "data-passed:has-[:focus-visible,[aria-busy=true]]:translate-y-(--header-shown)",
        "motion-reduce:transition-opacity motion-reduce:opacity-0 motion-reduce:pointer-events-none motion-reduce:starting:opacity-0!",
        "motion-reduce:data-passed:header-away:pointer-events-auto motion-reduce:data-passed:header-away:opacity-100 motion-reduce:data-passed:has-[:focus-visible,[aria-busy=true]]:opacity-100",
      ].join(" ")}
    >
      <div className="container-page flex items-start justify-between gap-4 py-2">
        {/* As tall as the button, so a refusal under the button moves neither. */}
        <div className="flex h-11 min-w-0 flex-col justify-center">
          <p className="truncate font-luxe text-lg leading-tight text-foreground">{name}</p>
          <p className="truncate text-sm text-foreground tabular-nums">
            {formatPrice(paise)}
            {choice ? ` · ${choice}` : null}
          </p>
        </div>
        {children}
      </div>
    </section>,
    document.body,
  );
}
