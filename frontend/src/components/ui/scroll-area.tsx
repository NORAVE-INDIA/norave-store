"use client"

import * as React from "react"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { cn } from "cn"

type ScrollAreaProps = {
  children: React.ReactNode
  /** The box: its place in the layout (flex-1, min-h-0, a border). */
  className?: string
  /** The scrolling part: its height cap and padding (max-h-[70dvh], px-6). */
  viewportClassName?: string
  viewportRef?: React.Ref<HTMLDivElement>
}

/**
 * A panel that scrolls with the store's own slim bar (the Base UI scroll area from 21st.dev, restyled to the tokens):
 * a thin pill that fades in while the shopper scrolls or points at the panel and fades out a moment later. The page
 * itself keeps the browser's scroll bar, slimmed in globals.css, so phones keep their natural scrolling.
 */
function ScrollArea({ children, className, viewportClassName, viewportRef }: ScrollAreaProps) {
  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" className={cn("relative flex min-h-0 flex-col", className)}>
      <ScrollAreaPrimitive.Viewport ref={viewportRef} className={cn("min-h-0 flex-1 overscroll-contain outline-none", viewportClassName)}>
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
    </ScrollAreaPrimitive.Root>
  )
}

/** Shows at once when the shopper scrolls or points, and lingers a moment before it fades. */
const FADE =
  "opacity-0 transition-opacity delay-500 duration-(--duration-base) ease-(--ease-soft) data-hovering:opacity-100 data-hovering:delay-0 data-scrolling:opacity-100 data-scrolling:delay-0 motion-reduce:transition-none"

function ScrollBar() {
  return (
    <ScrollAreaPrimitive.Scrollbar
      orientation="vertical"
      className={cn("m-1 flex w-1.5 touch-none justify-center rounded-full bg-border/60 p-px select-none", FADE)}
    >
      <ScrollAreaPrimitive.Thumb className="w-full rounded-full bg-border-strong transition-colors duration-(--duration-base) hover:bg-muted-foreground active:bg-muted-foreground" />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

export { ScrollArea }
