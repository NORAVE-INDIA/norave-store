"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";

import { formatMinus, formatPrice } from "@/lib/format/price";
import { spring, springOut } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** How the redeem moment moves: the soft spring, or at once for reduced motion and for long lists. */
function useMove(still: boolean, leaving = false) {
  const reduce = useReducedMotion();
  return still || reduce ? { duration: 0 } : leaving ? springOut : spring;
}

/**
 * A line's price. When a redeem code takes something off (Phase 7c), the full price strikes through and steps back,
 * and the new price rolls down into place beneath it; taking the code away runs the same steps back. Only a change
 * moves: a page that opens with a code shows the end state. still shows changes at once (a list of 10 lines or more,
 * where every line moving is too much). A screen reader hears "was" and "now".
 */
export function LinePrice({ total, saving = 0, still = false, className }: { total: number; saving?: number; still?: boolean; className?: string }) {
  if (still) return <StillPrice total={total} saving={saving} className={className} />;
  return <MovingPrice total={total} saving={saving} className={className} />;
}

/** A long list's line price: the end state, with no motion on any line. */
function StillPrice({ total, saving, className }: { total: number; saving: number; className?: string }) {
  if (saving <= 0) return <span className={cn("shrink-0 tabular-nums", className)}>{formatPrice(total)}</span>;
  return (
    <span className={cn("flex shrink-0 flex-col items-end tabular-nums", className)}>
      <s className="inline-block origin-right scale-[0.86] opacity-60">
        <span className="sr-only">Was </span>
        {formatPrice(total)}
      </s>
      <span>
        <span className="sr-only">now </span>
        {formatPrice(total - saving)}
      </span>
    </span>
  );
}

function MovingPrice({ total, saving, className }: { total: number; saving: number; className?: string }) {
  const saved = saving > 0;
  const move = useMove(false, !saved);
  const out = useMove(false, true);
  // The new price rolls down on the full spring and back up on the quick one.
  const roll = { hidden: { y: "-100%", opacity: 0, transition: out }, shown: { y: 0, opacity: 1, transition: move } };
  return (
    <LazyMotion features={domAnimation}>
      <span className={cn("flex shrink-0 flex-col items-end tabular-nums", className)}>
        <m.span className="relative inline-block origin-right" initial={false} animate={{ scale: saved ? 0.86 : 1, opacity: saved ? 0.6 : 1 }} transition={move}>
          {saved ? <span className="sr-only">Was </span> : null}
          {formatPrice(total)}
          <m.span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-1/2 h-px origin-left bg-current"
            initial={false}
            animate={{ scaleX: saved ? 1 : 0 }}
            transition={move}
          />
        </m.span>
        <AnimatePresence initial={false}>
          {saved ? (
            <m.span key="now" className="block overflow-hidden" variants={{ hidden: {}, shown: {} }} initial="hidden" animate="shown" exit="hidden">
              <m.span className="block" variants={roll}>
                <span className="sr-only">now </span>
                {formatPrice(total - saving)}
              </m.span>
            </m.span>
          ) : null}
        </AnimatePresence>
      </span>
    </LazyMotion>
  );
}

/**
 * A code's saving in a total line, "−₹300", with a thin ink line drawn under it when it arrives (and taken back as it
 * goes, inside SavingRows). A page that opens with the saving shows the line drawn.
 */
export function SavingFigure({ paise, still = false }: { paise: number; still?: boolean }) {
  const move = useMove(still);
  const out = useMove(still, true);
  return (
    <LazyMotion features={domAnimation}>
      <span className="relative inline-block tabular-nums">
        {formatMinus(paise)}
        <m.span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -bottom-1 h-px origin-right bg-ink"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          exit={{ scaleX: 0, transition: out }}
          transition={move}
        />
      </span>
    </LazyMotion>
  );
}

/** The rows that come and go with a code (the saving, and the bag's total after it), fading as one. */
export function SavingRows({ shown, still = false, className, children }: { shown: boolean; still?: boolean; className?: string; children: React.ReactNode }) {
  const move = useMove(still);
  const out = useMove(still, true);
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {shown ? (
          <m.div key="saving" className={className} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: out }} transition={move}>
            {children}
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
