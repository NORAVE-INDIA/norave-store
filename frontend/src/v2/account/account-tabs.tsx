"use client";

import { Tabs } from "@base-ui/react/tabs";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

export type AccountTab = { value: string; label: string; content: ReactNode; parts: string[] };

/** The tab ?tab= asks for, or the first when it names none. */
export function tabFor(tabs: Pick<AccountTab, "value">[], query: string | null): string {
  return tabs.find((t) => t.value === query)?.value ?? tabs[0].value;
}

/** The address of a tab: the plain page for the first, ?tab= for the rest. */
function addressOf(tabs: Pick<AccountTab, "value">[], tab: string): string {
  return tab === tabs[0].value ? window.location.pathname : `?tab=${tab}`;
}

/**
 * Your account's rooms as pill tabs (Phase 19g). The open tab lives in the address, so Back, a reload and a shared
 * link keep it, and it changes without asking the server again. A link to a part (/account#saved) opens its tab and
 * scrolls to it. Every panel stays in the page, so a half typed name or an open form survives a tab change.
 */
export function AccountTabs({ tabs }: { tabs: AccountTab[] }) {
  const query = useSearchParams().get("tab");
  const value = tabFor(tabs, query);
  const pending = useRef("");

  // A #part from another page: open its tab and drop the #, so a later refresh of the page never scrolls there again.
  useEffect(() => {
    const part = window.location.hash.slice(1);
    const tab = tabs.find((t) => t.parts.includes(part));
    if (!tab) return;
    pending.current = part;
    window.history.replaceState(null, "", addressOf(tabs, tab.value));
  }, [tabs]);

  // Then bring the part into view, once its tab is the one shown.
  useEffect(() => {
    const el = pending.current ? document.getElementById(pending.current) : null;
    if (!el || el.closest("[hidden]")) return;
    pending.current = "";
    el.scrollIntoView({ block: "start" });
  });

  const open = (next: unknown) => {
    if (typeof next === "string" && next !== value) window.history.replaceState(null, "", addressOf(tabs, next));
  };

  return (
    <Tabs.Root value={value} onValueChange={open} className="flex flex-col gap-6 md:gap-8">
      <Tabs.List
        aria-label="Your account"
        className="-mx-(--gutter) flex gap-1 overflow-x-auto px-(--gutter) [scrollbar-width:none] sm:mx-0 sm:self-start sm:rounded-full sm:bg-card sm:p-1"
      >
        {tabs.map((t) => (
          <Tabs.Tab
            key={t.value}
            value={t.value}
            className="min-h-11 shrink-0 rounded-full bg-card px-5 text-sm text-muted-foreground outline-none transition-colors duration-200 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[active]:bg-foreground data-[active]:text-background motion-reduce:transition-none sm:not-data-[active]:bg-transparent"
          >
            {t.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {tabs.map((t) => (
        <Tabs.Panel key={t.value} value={t.value} keepMounted className="outline-none focus-visible:ring-2 focus-visible:ring-ring data-[hidden]:hidden">
          {t.content}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
