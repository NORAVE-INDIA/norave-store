import { ChevronDown, EllipsisVertical, Ellipsis, MonitorDown, RotateCw, Share, SquarePlus, TextAlignStart } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { Art } from "./steps";

/*
 * The phone's own buttons, drawn in the store's colours from iOS 27 itself: Apple does not allow its own pictures on a
 * website. Their labels copy the phone's screen, so they stay as they are; the words beside them are Mission Control's.
 */

const BOX = "flex h-9 w-full items-center rounded-full border border-border-strong bg-background px-3 text-[0.7rem] leading-none text-foreground";
const ICON = "size-4 shrink-0";
/** The part to tap, ringed. */
const HERE = "grid size-7 shrink-0 place-items-center rounded-full ring-2 ring-foreground";

const address = () => <span className="min-w-0 flex-1 truncate text-center text-muted-foreground">{window.location.host}</span>;

const row = (words: string, icon: ReactNode) => (
  <span className={cn(BOX, "gap-2 rounded-lg v2:rounded-inner")}>
    {icon}
    {words}
  </span>
);

const ART: Record<Art, () => ReactNode> = {
  menu: () => (
    <span className={cn(BOX, "px-1")}>
      <span className={HERE}>
        <TextAlignStart strokeWidth={2} className={ICON} />
      </span>
      {address()}
      <RotateCw strokeWidth={1.75} className="mr-2 size-3.5 shrink-0 text-muted-foreground" />
    </span>
  ),
  dots: () => (
    <span className="flex items-center gap-1.5">
      <span className={cn(BOX, "min-w-0 flex-1")}>{address()}</span>
      <span className={HERE}>
        <Ellipsis strokeWidth={2} className={ICON} />
      </span>
    </span>
  ),
  share: () => row("Share", <Share strokeWidth={1.75} className={ICON} />),
  "view-more": () => (
    <span className="flex items-center gap-2 text-[0.7rem] text-foreground">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border-strong bg-background">
        <ChevronDown strokeWidth={2} className={ICON} />
      </span>
      View More
    </span>
  ),
  "add-row": () => row("Add to Home Screen", <SquarePlus strokeWidth={1.75} className={ICON} />),
  "web-app": () => (
    <span className={cn(BOX, "justify-between gap-1 rounded-lg px-2.5 whitespace-nowrap v2:rounded-inner")}>
      Open as Web App
      <span className="flex h-5 w-8 shrink-0 items-center justify-end rounded-full bg-foreground p-0.5">
        <span className="size-4 rounded-full bg-background" />
      </span>
    </span>
  ),
  confirm: () => <span className="ml-auto grid h-8 w-14 place-items-center rounded-full bg-foreground text-[0.75rem] font-medium text-background">Add</span>,
  "browser-menu": () => (
    <span className={cn(BOX, "px-1")}>
      {address()}
      <span className={HERE}>
        <EllipsisVertical strokeWidth={2} className={ICON} />
      </span>
    </span>
  ),
  install: () => (
    <span className={cn(BOX, "px-1")}>
      {address()}
      <span className={HERE}>
        <MonitorDown strokeWidth={1.75} className={ICON} />
      </span>
    </span>
  ),
};

/** One drawn button; the step's words say the same, so a screen reader skips it. */
export function AppArt({ art }: { art: Art }) {
  return (
    <span aria-hidden className="block w-40 shrink-0">
      {ART[art]()}
    </span>
  );
}
