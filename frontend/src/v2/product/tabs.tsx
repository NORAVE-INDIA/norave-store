"use client";

import { Tabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";

import { LABEL } from "../look";

export type Tab = { value: string; label: string; content: ReactNode };

/**
 * The product's further reading as tabs with a sliding underline (Phase 19f2). Every panel stays in the page, hidden,
 * so search engines and assistants still read the answers. One tab alone is shown as a plain section.
 */
export function ProductTabs({ tabs }: { tabs: Tab[] }) {
  if (tabs.length === 0) return null;
  if (tabs.length === 1) {
    const [only] = tabs;
    return (
      <section className="flex flex-col gap-5 border-t border-border pt-6">
        <h2 className={LABEL}>{only.label}</h2>
        {only.content}
      </section>
    );
  }
  return (
    <Tabs.Root defaultValue={tabs[0].value} className="flex flex-col gap-6">
      <Tabs.List className="relative flex gap-6 border-b border-border">
        {tabs.map((t) => (
          <Tabs.Tab
            key={t.value}
            value={t.value}
            className="-mb-px min-h-12 text-sm text-muted-foreground outline-none transition-colors duration-120 hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:underline-offset-8 data-[active]:text-foreground motion-reduce:transition-none"
          >
            {t.label}
          </Tabs.Tab>
        ))}
        <Tabs.Indicator className="absolute bottom-0 left-(--active-tab-left) h-0.5 w-(--active-tab-width) rounded-full bg-foreground transition-[left,width] duration-200 ease-move motion-reduce:transition-none" />
      </Tabs.List>
      {tabs.map((t) => (
        <Tabs.Panel key={t.value} value={t.value} keepMounted className="outline-none focus-visible:ring-2 focus-visible:ring-ring data-[hidden]:hidden">
          {t.content}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
