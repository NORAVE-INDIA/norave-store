"use client";

import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ComponentProps } from "react";

import { CopyAddress } from "@/components/shared/copy-address";
import { ButtonIcon } from "@/components/shared/button-icon";
import { MarkdownLine } from "@/components/shared/markdown";
import { OUTLINE_BUTTON, SOLID_BUTTON } from "@/components/shared/solid-button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { APP_WORDS, type AppWords } from "@/lib/app-words";
import { type Way } from "@/lib/home-screen";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { AppArt } from "./app-art";
import { stepsFor, type Steps } from "./steps";
import { onComputer, systemNow } from "./use-way";

const ARROW = { "bottom-left": ArrowDownLeft, "bottom-right": ArrowDownRight, bottom: ArrowDown, "top-right": ArrowUpRight } as const;
const PLACE = { "bottom-left": "self-start", "bottom-right": "self-end", bottom: "self-center", "top-right": "absolute top-5 right-16" } as const;

/** A small arrow toward the first button to tap, which nods a few times and then rests. */
function Pointer({ corner }: { corner: NonNullable<Steps["corner"]> }) {
  const still = useReducedMotion() ?? false;
  const Icon = ARROW[corner];
  return (
    <motion.span
      aria-hidden
      className={cn("block text-foreground", PLACE[corner])}
      animate={still ? undefined : { y: corner === "top-right" ? [0, -5, 0] : [0, 5, 0] }}
      transition={{ duration: 1.1, repeat: 3, ease: "easeInOut", delay: 0.4 }}
    >
      <Icon strokeWidth={1.5} className="size-6" />
    </motion.span>
  );
}

type Props = {
  way: Way;
  words: AppWords;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: () => void;
  finalFocus?: ComponentProps<typeof SheetContent>["finalFocus"];
};

/**
 * How to add the store to this device, step by step, with the phone's own buttons drawn beside each step. Up from the
 * bottom on a phone, from the side on a computer; Back, Esc, the cross and Not now close it.
 */
export function AppSteps({ way, words, open, onOpenChange, onAdded, finalFocus }: Props) {
  const wide = useWide();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? "right" : "bottom"}
        finalFocus={finalFocus}
        className={cn("gap-0 p-0 v2:border-0 v2:bg-card", wide ? "w-full sm:max-w-md v2:rounded-l-card" : "max-h-[92dvh] v2:rounded-t-card")}
      >
        <Guide way={way} words={words} onAdded={onAdded} onLater={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

/** Drawn only while the sheet is open, so it may ask the browser what device this is. */
function Guide({ way, words, onAdded, onLater }: Pick<Props, "way" | "words" | "onAdded"> & { onLater: () => void }) {
  const system = systemNow();
  const { recall, steps, tips, corner, copy } = stepsFor(way, system);
  const apple = system === "iphone" || system === "ipad" || system === "mac";
  return (
    <>
      <div className="flex flex-col gap-2 px-6 pt-7 pr-24 pb-4">
        <SheetTitle className="font-luxe text-3xl leading-tight font-light text-balance text-ink">
          <MarkdownLine text={onComputer() ? words.steps_computer : words.steps_phone} />
        </SheetTitle>
        {recall ? (
          <SheetDescription className="text-sm text-pretty">
            <MarkdownLine text={words[recall]} />
          </SheetDescription>
        ) : null}
      </div>
      <ScrollArea className="flex-1" viewportClassName="px-6">
        <ol className="flex list-none flex-col divide-y divide-border border-y border-border">
          {steps.map(({ word, art }, i) => (
            <li key={word} className="flex min-h-14 items-center gap-3 py-2 text-sm text-foreground">
              {steps.length > 1 ? (
                <span aria-hidden className="w-4 shrink-0 text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
              ) : null}
              <span className="min-w-0 flex-1 text-pretty">
                <MarkdownLine text={words[word]} />
              </span>
              {art ? <AppArt art={art} /> : null}
            </li>
          ))}
        </ol>
        {tips.length > 0 ? (
          <div className="flex flex-col gap-1.5 pt-4 text-xs text-pretty text-muted-foreground">
            {tips.map((word) => (
              <p key={word}>
                <MarkdownLine text={words[word]} />
              </p>
            ))}
          </div>
        ) : null}
        {copy ? (
          <div className="pt-4">
            <CopyAddress />
          </div>
        ) : null}
      </ScrollArea>
      <div className="flex flex-col gap-3 px-6 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex gap-2">
          <button type="button" onClick={onLater} className={cn(OUTLINE_BUTTON, "min-w-0 flex-1 px-3")}>
            <ButtonIcon label={APP_WORDS.later} />
            {words.later}
          </button>
          {copy ? null : (
            <button type="button" onClick={onAdded} className={cn(SOLID_BUTTON, "min-w-0 flex-1 px-3 v2:h-12")}>
              <ButtonIcon label={APP_WORDS.added} />
              {words.added}
            </button>
          )}
        </div>
        {apple ? <p className="text-[0.7rem] text-pretty text-muted-foreground">{words.trademark}</p> : null}
        {corner ? <Pointer corner={corner} /> : null}
      </div>
    </>
  );
}
