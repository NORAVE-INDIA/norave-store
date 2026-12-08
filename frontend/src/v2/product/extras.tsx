import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { DetailList, detailRows } from "@/features/products/product-legal";
import { QuestionList } from "@/features/products/product-questions";
import type { Product } from "@/lib/api/products";
import type { PageSummary } from "@/lib/api/sections";

import { ProductTabs, type Tab } from "./tabs";

/**
 * The reading pages that answer delivery and returns, in this order, when Mission Control has published them. How
 * pre-orders work is linked beside the batch already.
 */
const DELIVERY_PAGES = ["shipping", "refunds"];

/**
 * Below the purchase in the new store (Phase 19f2): Details, Delivery and returns and Questions as tabs. Each tab
 * shows only when it has something to say; Delivery and returns links the store's own pages by their own titles.
 */
export function V2Extras({ product, pages }: { product: Product; pages: PageSummary[] }) {
  const rows = detailRows(product.legal ?? null, product.details);
  const reading = DELIVERY_PAGES.flatMap((slug) => pages.filter((p) => p.slug === slug));
  const tabs: Tab[] = [];
  if (rows.length) tabs.push({ value: "details", label: "Details", content: <DetailList rows={rows} /> });
  if (reading.length) {
    tabs.push({
      value: "delivery",
      label: "Delivery and returns",
      content: (
        <ul className="flex list-none flex-col divide-y divide-border border-y border-border">
          {reading.map((p) => (
            <li key={p.slug}>
              <Link href={`/pages/${p.slug}`} className="group flex min-h-12 items-center justify-between gap-4 py-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {p.title}
                <ArrowRight aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground transition-transform duration-120 ease-snap group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            </li>
          ))}
        </ul>
      ),
    });
  }
  if (product.questions.length) tabs.push({ value: "questions", label: "Questions", content: <QuestionList questions={product.questions} /> });
  return <ProductTabs tabs={tabs} />;
}
