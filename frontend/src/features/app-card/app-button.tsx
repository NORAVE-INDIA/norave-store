"use client";

import { MonitorDown, SquarePlus } from "lucide-react";
import { useRef } from "react";

import { answerApp } from "@/lib/app-card";
import type { AppWords } from "@/lib/app-words";
import { useSheetHistory } from "@/v2/sheet-history";

import { AppSteps } from "./app-steps";
import { askBrowser, count, onComputer, useWay } from "./use-way";

/**
 * The footer's way to add the store, there even while the card rests: the browser's own box where it offers one, else
 * the steps. Nothing inside the app, or where the browser cannot add at all.
 */
export function AppButton({ words, className }: { words: AppWords; className: string }) {
  const way = useWay();
  const { open, onOpenChange } = useSheetHistory();
  const button = useRef<HTMLButtonElement>(null);
  if (way === "app" || way === "none") return null;
  const computer = onComputer();
  const Icon = computer ? MonitorDown : SquarePlus;

  const show = async () => {
    if (way === "offer") {
      const answer = await askBrowser();
      // Added is counted when the browser says it is done (AppCard).
      if (answer !== "failed") return answerApp(answer === "accepted" ? "added" : "later");
    }
    answerApp("later");
    count("steps");
    onOpenChange(true);
  };

  return (
    <>
      <button ref={button} type="button" onClick={() => void show()} className={className}>
        <Icon aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
        {computer ? words.link_computer : words.link_phone}
      </button>
      <AppSteps
        way={way}
        words={words}
        open={open}
        onOpenChange={onOpenChange}
        onAdded={() => {
          answerApp("added");
          count("added");
          onOpenChange(false);
        }}
        finalFocus={button}
      />
    </>
  );
}
