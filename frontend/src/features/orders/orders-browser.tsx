"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import { FIELD, FIELD_LABEL, TEXT_BUTTON, V2_LABEL } from "@/components/shared/solid-button";
import { type OrderLine, onJourney, orderTab } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";

import { JourneyCard } from "./journey-card";
import { LedgerOrder } from "./ledger-order";
import { ButtonIcon } from "@/components/shared/button-icon";

type Tab = "all" | "open" | "cancelled";

const TABS: { key: Tab; label: string; empty: string }[] = [
  { key: "all", label: "All", empty: "No orders yet." },
  { key: "open", label: "Not dispatched yet", empty: "Nothing is waiting to leave us." },
  { key: "cancelled", label: "Cancelled", empty: "No cancelled orders." },
];

function tabOf(raw: string | null): Tab {
  return raw === "open" || raw === "cancelled" ? raw : "all";
}

/** Whether an order matches the search: its number, or the name of one of its pieces. */
export function matches(o: OrderLine, needle: string): boolean {
  if (!needle) return true;
  return o.number.toLowerCase().includes(needle) || o.items.some((p) => p.name.toLowerCase().includes(needle));
}

/**
 * Your orders (S10a1-2): the tabs All, Not dispatched yet and Cancelled with their counts, a search by order number
 * or piece, then the orders on their journey as large panels and every other order on the ledger. The tab lives in the
 * address, so Back and a shared link keep it. now is the server's clock, so the page draws the same on both sides.
 */
export function OrdersBrowser({ orders, now }: { orders: OrderLine[]; now: number }) {
  const params = useSearchParams();
  const tab = tabOf(params.get("tab"));
  const [q, setQ] = useState("");
  const searchId = useId();
  const needle = q.trim().toLowerCase();
  const count = (t: Tab) => (t === "all" ? orders.length : orders.filter((o) => orderTab(o) === t).length);
  const shown = orders.filter((o) => (tab === "all" || orderTab(o) === tab) && matches(o, needle));
  const journeys = shown.filter((o) => onJourney(o, now));
  const rest = shown.filter((o) => !onJourney(o, now));
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-4 border-b border-border md:flex-row md:items-end md:justify-between md:gap-10">
        <nav aria-label="Your orders by state" className="-mb-px flex gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "all" ? "?" : `?tab=${t.key}`}
              scroll={false}
              replace
              aria-current={t.key === tab ? "page" : undefined}
              className={cn(
                "tracking-label inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b text-[0.7rem] uppercase transition-colors duration-(--duration-base)",
                V2_LABEL,
                t.key === tab ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              <span className="tabular-nums text-muted-foreground">{count(t.key)}</span>
            </Link>
          ))}
        </nav>
        <div className="relative mb-3 w-full md:mb-2 md:max-w-xs">
          <label htmlFor={searchId} className="sr-only">
            Search your orders
          </label>
          <input
            id={searchId}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Order number or piece"
            autoComplete="off"
            className={cn(FIELD, "h-11")}
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-12">
          <p className="text-base text-foreground">{needle ? `No orders match "${q.trim()}".` : current.empty}</p>
          {needle && tab !== "all" && orders.some((o) => matches(o, needle)) ? (
            <Link href="?" scroll={false} replace className={TEXT_BUTTON}>
              <ButtonIcon label="Search all your orders" />
              Search all your orders
            </Link>
          ) : needle ? (
            <button type="button" onClick={() => setQ("")} className={TEXT_BUTTON}>
              <ButtonIcon label="Clear the search" />
              Clear the search
            </button>
          ) : orders.length === 0 ? (
            <Link href="/" className={TEXT_BUTTON}>
              <ButtonIcon label="Explore the store" />
              Explore the store
            </Link>
          ) : null}
        </div>
      ) : null}

      {journeys.length > 0 ? (
        <section aria-label="On their way" className="mt-8 flex flex-col gap-4">
          {journeys.map((o, i) => (
            <JourneyCard key={o.number} order={o} now={now} lead={i === 0} />
          ))}
        </section>
      ) : null}

      {rest.length > 0 ? (
        <section aria-label={journeys.length > 0 ? "Earlier orders" : "Your orders"} className="mt-10">
          {journeys.length > 0 ? <p className={cn(FIELD_LABEL, "mb-2 v2:mb-0")}>Earlier</p> : null}
          {rest.map((o) => (
            <LedgerOrder key={o.number} order={o} />
          ))}
        </section>
      ) : null}
    </div>
  );
}
