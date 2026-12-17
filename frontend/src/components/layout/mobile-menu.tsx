"use client";

import { ArrowUpRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Wordmark } from "@/components/shared/wordmark";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { AccountMenuLink } from "@/features/account/account-button";
import type { SiteLink } from "@/lib/api/site";
import { ScrollArea } from "@/components/ui/scroll-area";

/** An outside address opens a new tab and says so. */
function outside(item: SiteLink) {
  return item.href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer", "aria-label": `${item.label} (opens in a new tab)` } : {};
}

type MobileMenuProps = {
  brandName: string;
  nav: SiteLink[];
  secondary: SiteLink[];
  signInOn?: boolean;
};

/** Phone and small tablet menu: a full height panel from the left. */
export function MobileMenu({ brandName, nav, secondary, signInOn = false }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Open menu"
        className="-ml-3 inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
      >
        <Menu aria-hidden className="size-5" strokeWidth={1.5} />
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="w-full gap-0 border-border p-0 data-[side=left]:w-full data-[side=left]:sm:max-w-sm"
      >
        <div className="flex h-16 items-center justify-between px-5">
          <SheetTitle>
            <Wordmark name={brandName} size="sm" href={null} />
          </SheetTitle>
          <SheetClose
            aria-label="Close menu"
            className="-mr-3 inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden className="size-5" strokeWidth={1.5} />
          </SheetClose>
        </div>
        <Separator />
        <ScrollArea className="flex-1">
          <nav aria-label="Main" className="px-5 py-6">
            <ul className="flex flex-col">
              {nav.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={close}
                    {...outside(item)}
                    className="flex min-h-14 items-center gap-2 border-b border-border font-display text-2xl text-foreground outline-none focus-visible:bg-surface"
                  >
                    {item.label}
                    {item.href.startsWith("https://") ? <ArrowUpRight aria-hidden strokeWidth={1.25} className="size-4 text-muted-foreground" /> : null}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <AccountMenuLink signInOn={signInOn} onPick={close} />
            </div>
            {secondary.length > 0 ? (
              <ul className="mt-4 flex flex-col">
                {secondary.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={close}
                      {...outside(item)}
                      className="tracking-label flex min-h-11 items-center text-xs uppercase text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </nav>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
