import Link from "next/link";

import { DetailList, detailRows } from "@/features/products/product-legal";
import { QuestionList } from "@/features/products/product-questions";
import type { Product } from "@/lib/api/products";
import type { PageSummary } from "@/lib/api/sections";
import { FRAME_WORDS, type FrameWords } from "@/lib/frame-words";
import { RETURNS_PAGE } from "@/lib/seo/json-ld";
import { LABEL } from "@/v2/look";

import { splitFacts } from "./key-facts";
import { ProductTabs, type Tab } from "./tabs";
import { Info, MessageCircleQuestion, Truck } from "lucide-react";

const ICON = { "aria-hidden": true, strokeWidth: 1.5, className: "size-4 shrink-0" } as const;

/**
 * The reading pages that answer delivery and returns, in this order, when Mission Control has published them. How
 * pre-orders work is linked beside the batch already.
 */
const DELIVERY_PAGES = ["shipping", RETURNS_PAGE];

/**
 * Below the purchase in the new store (Phase 19f2): Details, Delivery and returns and Questions as tabs. Each tab
 * shows only when it has something to say. Delivery and returns gives four short lines in Mission Control's words,
 * then both pages in full, underlined, by their own titles.
 */
export function V2Extras({ product, pages, words = FRAME_WORDS }: { product: Product; pages: PageSummary[]; words?: FrameWords }) {
  // The key facts stand large above, so they are not said twice.
  const rows = detailRows(product.legal ?? null, splitFacts(product.details).rest);
  const reading = DELIVERY_PAGES.flatMap((slug) => pages.filter((p) => p.slug === slug));
  const tabs: Tab[] = [];
  if (rows.length) tabs.push({ value: "details", label: "Details", icon: <Info {...ICON} />, content: <DetailList rows={rows} /> });
  if (reading.length) tabs.push({ value: "delivery", label: "Delivery and returns", icon: <Truck {...ICON} />, content: <DeliveryNotes words={words} reading={reading} /> });
  if (product.questions.length) tabs.push({ value: "questions", label: "Questions", icon: <MessageCircleQuestion {...ICON} />, content: <QuestionList questions={product.questions} /> });
  return <ProductTabs tabs={tabs} />;
}

/** Each line marked with a short rule in the highlight colour, as the reading pages mark their lists. */
function DeliveryNotes({ words, reading }: { words: FrameWords; reading: PageSummary[] }) {
  const lines = [words.delivery_1, words.delivery_2, words.delivery_3, words.delivery_4];
  return (
    <div className="flex flex-col gap-6">
      <ul className="flex list-none flex-col gap-3.5 text-sm leading-relaxed text-foreground">
        {lines.map((line, i) => (
          <li key={i} className="flex items-baseline gap-3.5">
            <span aria-hidden className="h-px w-4 shrink-0 -translate-y-[0.3em] bg-highlight" />
            {line}
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap items-baseline gap-x-5 gap-y-1 border-t border-border pt-4">
        <span className={`${LABEL} basis-full pt-1 text-muted-foreground sm:basis-auto sm:pt-0`}>{words.delivery_read}</span>
        {reading.map((p) => (
          <Link key={p.slug} href={`/pages/${p.slug}`} className="inline-flex min-h-11 items-center font-display text-base text-foreground underline decoration-current/40 underline-offset-4 transition-colors duration-(--duration-base) outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
            {p.title}
          </Link>
        ))}
      </p>
    </div>
  );
}
