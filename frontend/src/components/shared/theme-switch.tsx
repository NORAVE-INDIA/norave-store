"use client";

import { Popover } from "@base-ui/react/popover";
import { Monitor, Moon, Sparkles, Sun, Waves } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ExpandingPopup } from "@/components/shared/dropdown/expanding-popup";
import { dropdownSurface } from "@/components/shared/dropdown/surface";
import { GlowRocker, prewarmRocker } from "@/components/shared/glow-rocker/glow-rocker";
import { SwitchRow } from "@/components/shared/switch-row";
import { track } from "@/lib/analytics/track";
import { duration, ease } from "@/lib/motion";
import { setFestiveLights, useFestiveLights } from "@/lib/season-lights";
import { useSeasonLook } from "@/lib/season-look";
import { holdColours, useColoursHeld } from "@/lib/side/hold-colours";
import { useSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";
import type { ThemePreference } from "@/lib/theme/theme";
import { getDeviceDark, getThemePreference, setThemePreference, subscribeTheme, useResolvedTheme } from "@/lib/theme/theme-store";

const LABELS: Record<ThemePreference, string> = { light: "Light", dark: "Dark", system: "Device" };

/** How long the rocker takes to tip. The page changes theme as it lands. */
const ROCK_MS = 620;

/** The switch lies over its button, so it grows out of the button and folds back into it. */
const overButton = ({ anchor }: { anchor: { height: number } }) => -anchor.height;

type ThemeSwitchProps = {
  /** Show the word "Theme" and the current choice next to the icon (used in menus). */
  withLabels?: boolean;
  /** Fill the available width. The switch is then as wide as the button. */
  stretch?: boolean;
  /** Which way the switch grows from the button. It flips when there is no room. */
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  className?: string;
};

function usePreference(): ThemePreference {
  return useSyncExternalStore(subscribeTheme, getThemePreference, () => "system" as const);
}

/**
 * The theme button. Pressed, it grows into a small switch (and folds back into
 * the button when closed): rock it for Light or Dark and it stays open, or tap
 * Match device to let the theme follow the phone or computer, which rocks over,
 * changes the page as it lands and closes the switch. Saved in a cookie.
 */
export function ThemeSwitch({ withLabels = false, stretch = false, side = "bottom", align = "end", className }: ThemeSwitchProps) {
  const pref = usePreference();
  const label = LABELS[pref];
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // get the 3D switch ready while the button is on screen, so the first open is as smooth as the rest
  useEffect(() => {
    const el = triggerRef.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    let idle = 0;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      idle = typeof requestIdleCallback === "function" ? requestIdleCallback(prewarmRocker, { timeout: 2000 }) : window.setTimeout(prewarmRocker, 300);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        ref={triggerRef}
        onPointerEnter={prewarmRocker}
        onFocus={prewarmRocker}
        aria-label={`Theme: ${label}. Change theme`}
        title={`Theme: ${label}`}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 border border-border text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:text-foreground",
          "transition-colors duration-(--duration-fast) ease-(--ease-soft)",
          withLabels ? "px-3" : "min-w-11 justify-center",
          stretch && "w-full",
          className,
        )}
      >
        {/* the theme on screen, also when it follows the device: the theme script sets data-theme before the first paint */}
        <Sun aria-hidden data-icon="sun" className="size-4 shrink-0 dark:hidden" strokeWidth={1.5} />
        <Moon aria-hidden data-icon="moon" className="hidden size-4 shrink-0 dark:block" strokeWidth={1.5} />
        {withLabels ? (
          <>
            <span className="tracking-label text-xs uppercase">Theme</span>
            <span className="ml-auto text-sm text-foreground">{label}</span>
          </>
        ) : null}
      </Popover.Trigger>
      <LazyMotion features={domAnimation}>
        <AnimatePresence>
          {open ? (
            <Popover.Portal keepMounted key="theme-switch">
              <Popover.Positioner side={side} align={align} sideOffset={overButton} collisionPadding={16} className="z-50">
                <ExpandingPopup triggerRef={triggerRef} className={cn(dropdownSurface, "overflow-hidden p-0", stretch ? "w-(--anchor-width)" : "w-52 sm:w-64")}>
                  <ThemePanel onClose={() => setOpen(false)} />
                </ExpandingPopup>
              </Popover.Positioner>
            </Popover.Portal>
          ) : null}
        </AnimatePresence>
      </LazyMotion>
    </Popover.Root>
  );
}

const ROW = "w-full border-t border-border px-3 text-sm focus-visible:-outline-offset-2";

type RockerLook = { glow: string; day: string; night: string; label: string; font: string; tracking: string };

/** Reads the scene colours and the brand serif (the wordmark font) from the element's styles. */
function readLook(el: HTMLElement): RockerLook {
  const s = getComputedStyle(el);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return { glow: v("--rocker-glow"), day: v("--rocker-day"), night: v("--rocker-night"), label: v("--rocker-label"), font: s.fontFamily, tracking: v("--tracking-label") };
}

/**
 * The inside of the switch: mounted only while it is open, so the 3D scene runs
 * only then. It starts with the panel; its shader compiles in the background and
 * the scene fades in over a floor of the same colour the moment its first frame
 * is drawn, so the panel is never empty and the grow never stutters.
 */
function ThemePanel({ onClose }: { onClose: () => void }) {
  const pref = usePreference();
  const resolved = useResolvedTheme();
  const season = useSeasonLook("off") !== "off";
  const lights = useFestiveLights();
  const held = useColoursHeld();
  // The panel is mounted only while open, in the browser, so the page can simply be asked.
  const moves = useSide() === "women" && document.querySelector('[data-wall="moving"]') !== null;
  const sceneRef = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<RockerLook | null>(null);
  const [drawn, setDrawn] = useState(false);
  // the choice waiting for the rocker to land; applied at once if the switch closes first
  const [pending, setPending] = useState<ThemePreference | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<ThemePreference | null>(null);

  useEffect(() => {
    if (sceneRef.current) setLook(readLook(sceneRef.current));
    return () => {
      if (timer.current) clearTimeout(timer.current);
      if (waiting.current) setThemePreference(waiting.current);
    };
  }, []);

  // then: what happens once the choice has landed (Match device closes the switch)
  const apply = (next: ThemePreference, delay: number, then?: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    waiting.current = null;
    if (delay <= 0) {
      setPending(null);
      setThemePreference(next);
      then?.();
      return;
    }
    setPending(next);
    waiting.current = next;
    timer.current = setTimeout(() => {
      timer.current = null;
      waiting.current = null;
      setPending(null);
      setThemePreference(next);
      then?.();
    }, delay);
  };

  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const deviceDark = getDeviceDark();
  // where the rocker points: the choice on its way (Match device heads for the device's theme), else the theme on screen
  const shownDark = pending ? (pending === "system" ? deviceDark : pending === "dark") : resolved === "dark";
  const choice = pending ?? pref;
  // the theme the rocker shows; when it follows the device, the Match device button shows as on
  const status = LABELS[shownDark ? "dark" : "light"];

  return (
    <div className="font-sans">
      <Popover.Title className="sr-only">Theme</Popover.Title>
      {/* font-display: any word drawn on the rocker uses the brand serif, never a font of its own */}
      <div ref={sceneRef} className={cn("h-56 w-full font-display sm:h-68", shownDark ? "bg-(--rocker-night)" : "bg-(--rocker-day)")}>
        {look ? (
          <m.div className="size-full" initial={{ opacity: 0 }} animate={{ opacity: drawn ? 1 : 0 }} transition={{ duration: still ? 0 : duration.fast, ease }}>
            <GlowRocker
              checked={shownDark}
              onChange={(dark) => apply(dark ? "dark" : "light", still ? 0 : ROCK_MS)}
              ariaLabel="Dark theme"
              offIcon="sun"
              onIcon="moon"
              glowColor={look.glow}
              lightColor={look.day}
              darkColor={look.night}
              labelColor={look.label}
              font={look.font}
              tracking={look.tracking}
              duration={ROCK_MS}
              onReady={() => setDrawn(true)}
            />
          </m.div>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
        <p aria-live="polite" className="min-w-0 truncate text-xs text-muted-foreground">
          {status}
        </p>
        <button
          type="button"
          aria-pressed={choice === "system"}
          // like the rocker: it rocks over to the device's theme first, the page changes as it lands, then the switch closes; all at once when the page already shows it
          onClick={() => apply("system", still || getDeviceDark() === (resolved === "dark") ? 0 : ROCK_MS, onClose)}
          className={cn(
            "tracking-label inline-flex min-h-11 shrink-0 items-center gap-1.5 px-2 text-[0.65rem] uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:min-h-9",
            choice === "system" ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Monitor aria-hidden className="size-3.5" strokeWidth={1.5} />
          Match device
        </button>
      </div>
      {season ? (
        <SwitchRow
          icon={Sparkles}
          label="Festive lights"
          on={lights}
          onChange={(on) => {
            setFestiveLights(on);
            track("lights", { on });
          }}
          className={ROW}
        />
      ) : null}
      {moves ? <SwitchRow icon={Waves} label="Moving colours" on={!held} onChange={(on) => holdColours(!on)} className={cn(ROW, "motion-reduce:hidden")} /> : null}
    </div>
  );
}
