"use client";

import * as React from "react";

import { type Face, parseLine, type Row } from "./receipt-markup";

/*
  Thermal printer, adapted from Louis Studios' Thermal Printer on 21st.dev (studios.lou15.com).

  A small graphite printer that prints a slip line by line out of a serrated slot. FEED advances blank paper, TEAR
  rips the slip off so it drops away, and the printer prints it again. The light turns amber while printing.

  NORAVE changes: every colour is a --printer-* token from styles/tokens.css and both typefaces are the store's body
  font (house rules), there is no sample receipt (nothing prints without lines), and the slip stays out until TEAR.

  Geometry is computed from the measured width, so sizes stay inline styles; colours never are hex here. The paper
  moves on a requestAnimationFrame clock that pauses offscreen and in hidden tabs. Under reduced motion the slip simply
  appears and disappears.

  Lines use the tiny markup in receipt-markup.ts.

  Motion: the paper is moved by its own requestAnimationFrame clock, not Motion, because how far it moves depends on
  how many lines have printed at each moment (a print queue), which Motion does not model.
*/

export interface ThermalPrinterProps {
  /** The slip, one string per paper line, top to bottom (markup above). Nothing prints while it is empty. */
  lines: string[];
  /** Name printed in large type on the printer body. */
  model?: string;
  /** Small caption under the name. */
  caption?: string;
  feedLabel?: string;
  tearLabel?: string;
  /** What TEAR is for, engraved under the key (for example "Keep a copy"). */
  tearHint?: string;
  /** Print speed in lines per second. */
  speed?: number;
  /** Seconds the printer waits, light amber, before the first print, so it can arrive on the page first. */
  startDelay?: number;
  /** Seconds after printing before the slip tears off on its own. 0 keeps it until TEAR. */
  autoTear?: number;
  /** Called when a slip is torn off, with the lines that were on it. */
  onTear?: (lines: string[]) => void;
  /** Print the slip again after it has been torn off. */
  reprint?: boolean;
  reprintDelay?: number;
  /** Largest width of the printer body in pixels. It shrinks to fit narrow containers. */
  width?: number;
  ariaLabel?: string;
  className?: string;
}

/* Geometry, in units of an 824 wide printer body. */
const BW = 824;
const PANEL = 190;
const LIP = 242;
const TEETH = 275;
const BH = 290;
const PAPER_W = 626;
const ROW = 45;
const ZIG = 11;
const STUB = 12;
const SLIP_TOP = 262;
const TOOTH = BW / 44;
/** The most lines one slip prints; the receipt image draws the same lines, so both stay alike. */
export const MAX_LINES = 200;

/* Colours, all from tokens. */
const BODY = "var(--printer-body)";
const DARK = "var(--printer-body-dark)";
const STEEL = "var(--printer-steel)";
const SHADOW = "var(--printer-shadow)";
const PAPER = "var(--printer-paper)";
const INK = "var(--printer-ink)";
const LABEL = "var(--printer-label)";
const MUTED = "var(--printer-muted)";
const ACCENT = "var(--printer-light)";
const BUSY = "var(--printer-busy)";
const FONT = "var(--font-body)";
const FACES: Record<Face, { family: string; size: number; weight: number; tracking: string; italic?: boolean; upper?: boolean; muted?: boolean }> = {
  body: { family: FONT, size: 27, weight: 400, tracking: "0.01em" },
  wordmark: { family: "var(--font-wordmark)", size: 40, weight: 400, tracking: "var(--tracking-wordmark)", upper: true },
  // The new store sets --printer-title to its headline face (v2/palette.ts); today's store keeps the display face.
  title: { family: "var(--printer-title, var(--font-display))", size: 33, weight: 400, tracking: "0.01em", italic: true },
  label: { family: FONT, size: 19, weight: 500, tracking: "var(--tracking-label)", upper: true, muted: true },
};
const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (v: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(v));
const easeOut = (v: number) => 1 - (1 - clamp01(v)) * (1 - clamp01(v));

type Item = { row: Row | null; start: number; dur: number; id: number };
type Fall = { items: Item[]; len: number; t0: number; id: number };

function emitted(items: Item[], t: number, ease: (v: number) => number) {
  let e = 0;
  for (const it of items) e += it.dur <= 0 ? (t >= it.start ? 1 : 0) : ease((t - it.start) / it.dur);
  return e;
}

/** Torn edge polygon: points down along the bottom (stub) or notched along the top too (torn slip). */
function zigPath(widthPx: number, depthPx: number, edge: "bottom" | "both", topDepthPx = 0) {
  const n = Math.max(1, Math.round(widthPx / ((16 * widthPx) / PAPER_W)));
  const p = widthPx / n;
  const pts: string[] = [];
  if (edge === "bottom") {
    pts.push("0px 0px", `${widthPx}px 0px`, `${widthPx}px calc(100% - ${depthPx}px)`);
  } else {
    pts.push("0px 0px");
    for (let i = 0; i < n; i++) pts.push(`${(i + 0.5) * p}px ${topDepthPx}px`, `${(i + 1) * p}px 0px`);
    pts.push(`${widthPx}px calc(100% - ${depthPx}px)`);
  }
  for (let i = n; i > 0; i--) pts.push(`${(i - 0.5) * p}px 100%`, `${(i - 1) * p}px calc(100% - ${depthPx}px)`);
  return `polygon(${pts.join(",")})`;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

type PrinterKeyProps = { left: number; label: string; hint?: string; btnRef: React.Ref<HTMLButtonElement>; onClick: () => void; cls: string; u: number; labelPx: number; hintPx: number; children: React.ReactNode };

/** One hardware key on the printer, with its icon and label, and what it is for engraved under it (part of the key, so a tap there presses it too). */
function PrinterKey({ left, label, hint = "", btnRef, onClick, cls, u, labelPx, hintPx, children }: PrinterKeyProps) {
  const px = (n: number) => `${n * u}px`;
  return (
    <button
      ref={btnRef}
      type="button"
      className={`${cls}k`}
      onClick={onClick}
      aria-label={hint ? `${label}, ${hint.toLowerCase()}` : undefined}
      style={{
        position: "absolute",
        left: px(left),
        top: px(50),
        width: px(150),
        height: px(88),
        minWidth: 44,
        minHeight: 44,
        borderRadius: px(17),
        border: "none",
        padding: 0,
        margin: 0,
        cursor: "pointer",
        background: `linear-gradient(180deg, ${mix(BODY, 80, DARK)} 0%, ${mix(BODY, 50, DARK)} 55%, ${mix(BODY, 35, DARK)} 100%)`,
        boxShadow: `inset 0 ${px(1.5)} 0 rgba(255,255,255,0.13), inset 0 -${px(1.5)} 0 rgba(0,0,0,0.35), 0 0 0 ${px(2.5)} ${SHADOW}, 0 ${px(5)} ${px(10)} rgba(0,0,0,0.55)`,
        color: LABEL,
        fontFamily: FONT,
        WebkitTapHighlightColor: "transparent",
        touchAction: "manipulation",
      }}
    >
      <svg viewBox="0 0 26 14" width={px(26)} height={px(14)} style={{ position: "absolute", left: "50%", top: px(22), transform: "translateX(-50%)", overflow: "visible" }} aria-hidden="true">
        {children}
      </svg>
      <span style={{ position: "absolute", left: 0, right: 0, top: px(45), textAlign: "center", fontSize: labelPx, lineHeight: 1, fontWeight: 700, letterSpacing: "0.09em", paddingLeft: "0.09em", color: LABEL }}>{label}</span>
      {hint ? (
        <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: px(100), transform: "translateX(-50%)", fontSize: hintPx, lineHeight: 1, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: MUTED, whiteSpace: "nowrap" }}>
          {hint}
        </span>
      ) : null}
    </button>
  );
}

/** A graphite thermal printer that prints a slip line by line, with working FEED and TEAR keys. */
export function ThermalPrinter({
  lines,
  model = "",
  caption = "",
  feedLabel = "FEED",
  tearLabel = "TEAR",
  tearHint = "",
  speed = 10,
  startDelay = 0,
  autoTear = 0,
  reprint = true,
  reprintDelay = 1.2,
  onTear,
  width = 460,
  ariaLabel = "Receipt printer",
  className,
}: ThermalPrinterProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const cls = `tp${uid}`;
  const reduced = usePrefersReducedMotion();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const liveRef = React.useRef<HTMLDivElement>(null);
  const fallRef = React.useRef<HTMLDivElement>(null);
  const ledRef = React.useRef<HTMLDivElement>(null);
  const feedRef = React.useRef<HTMLButtonElement>(null);
  const tearRef = React.useRef<HTMLButtonElement>(null);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  // What the render draws: a copy of the clock's items and falling slip, refreshed whenever they change.
  const [snap, setSnap] = React.useState<{ items: Item[]; fall: Fall | null }>({ items: [], fall: null });

  const optsRef = React.useRef({ lines, speed, startDelay, autoTear, reprint, reprintDelay, reduced, onTear });
  React.useEffect(() => {
    optsRef.current = { lines, speed, startDelay, autoTear, reprint, reprintDelay, reduced, onTear };
  });

  const S = React.useRef({
    clk: 0,
    items: [] as Item[],
    fall: null as Fall | null,
    printing: null as null | { rows: Row[]; src: string[]; idx: number; due: number },
    printedAt: -1,
    printedFired: true,
    amberUntil: -1,
    tearAt: -1,
    reprintAt: -1,
    nextId: 1,
    lastLen: -1,
    lastFall: "",
    lastAmber: -1,
  });

  const bump = React.useCallback(() => setSnap({ items: S.current.items.slice(), fall: S.current.fall }), []);

  const lastEnd = () => {
    const l = S.current.items[S.current.items.length - 1];
    return l ? l.start + l.dur : -1e9;
  };

  const startPrint = React.useCallback(() => {
    const s = S.current;
    const o = optsRef.current;
    const src = o.lines.slice(0, MAX_LINES);
    if (src.length === 0) return;
    const rows = src.map(parseLine);
    s.tearAt = -1;
    s.reprintAt = -1;
    s.printedFired = false;
    s.printing = { rows, src, idx: rows.length - 1, due: s.clk };
    if (s.items.length) {
      const st = Math.max(s.clk, lastEnd());
      const dur = o.reduced ? 0 : 0.7 / Math.max(1, o.speed);
      s.items.push({ row: null, start: st, dur, id: s.nextId++ });
      s.printing.due = st + (o.reduced ? 0 : 1 / Math.max(1, o.speed));
    }
  }, []);

  const pressFx = (el: HTMLButtonElement | null) => {
    if (!el) return;
    el.setAttribute("data-press", "");
    window.setTimeout(() => el.removeAttribute("data-press"), 140);
  };

  const feed = React.useCallback(() => {
    const s = S.current;
    const o = optsRef.current;
    pressFx(feedRef.current);
    if (s.items.length > 120) return;
    const st = Math.max(s.clk, lastEnd());
    const dur = o.reduced ? 0 : 0.16;
    s.items.push({ row: null, start: st, dur, id: s.nextId++ });
    if (s.printing) s.printing.due = Math.max(s.printing.due, st + dur);
    if (s.tearAt >= 0) s.tearAt = Math.max(s.tearAt, st + dur + o.autoTear);
    bump();
  }, [bump]);

  const tear = React.useCallback(() => {
    const s = S.current;
    const o = optsRef.current;
    pressFx(tearRef.current);
    const len = emitted(s.items, s.clk, easeInOut);
    s.tearAt = -1;
    if (len < 0.02) return;
    s.printing = null;
    s.printedFired = true;
    s.amberUntil = -1;
    s.fall = o.reduced ? null : { items: s.items, len, t0: s.clk, id: s.nextId++ };
    s.items = [];
    s.reprintAt = o.reprint ? s.clk + Math.max(0, o.reprintDelay) : -1;
    bump();
    o.onTear?.(o.lines);
  }, [bump]);

  // Follow the container's size.
  React.useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(200, Math.min(width, (box.w || width + 32) - 32));
  const u = W / BW;

  // Print once on mount, after the start delay (the light is amber while it waits, like a printer warming up).
  React.useEffect(() => {
    startPrint();
    const p = S.current.printing;
    if (p) p.due += Math.max(0, optsRef.current.startDelay);
  }, [startPrint]);

  // The clock.
  React.useEffect(() => {
    let raf = 0;
    let last = -1;
    let visible = true;
    let onscreen = true;
    const s = S.current;
    const apply = () => {
      const o = optsRef.current;
      const t = s.clk;
      const ease = o.reduced ? (v: number) => (v >= 0 ? 1 : 0) : easeInOut;
      let changed = false;
      const p = s.printing;
      if (p) {
        const period = o.reduced ? 0 : 1 / Math.max(1, o.speed);
        while (p.idx >= 0 && (o.reduced || t >= p.due)) {
          const st = o.reduced ? t : Math.max(p.due, lastEnd());
          const dur = o.reduced ? 0 : period * 0.7;
          s.items.push({ row: p.rows[p.idx], start: st, dur, id: s.nextId++ });
          p.idx--;
          p.due = st + period;
          changed = true;
          if (p.idx < 0) {
            s.printing = null;
            s.printedAt = st + dur;
            s.amberUntil = st + dur + (o.reduced ? 0 : 0.08);
            break;
          }
        }
      }
      if (!s.printedFired && !s.printing && t >= s.printedAt) {
        s.printedFired = true;
        if (o.autoTear > 0 && !o.reduced) s.tearAt = s.printedAt + o.autoTear;
      }
      if (s.tearAt >= 0 && t >= s.tearAt) {
        s.tearAt = -1;
        tear();
        return;
      }
      if (s.reprintAt >= 0 && t >= s.reprintAt) {
        s.reprintAt = -1;
        startPrint();
      }
      if (changed) bump();

      const len = emitted(s.items, t, ease);
      const live = liveRef.current;
      if (live && Math.abs(len - s.lastLen) > 1e-5) {
        s.lastLen = len;
        live.style.height = `${(BH - SLIP_TOP + STUB + len * ROW) * u}px`;
      }
      const f = s.fall;
      const fe = fallRef.current;
      if (f && fe) {
        const sec = t - f.t0;
        let y: number;
        let rot = 0;
        if (sec < 0.2) y = 28 * easeOut(sec / 0.2);
        else {
          const tau = (sec - 0.2) * 30;
          y = 28 + 6.5 * tau + 2.35 * tau * tau;
          rot = -0.25 * tau - 0.1 * tau * tau;
        }
        const op = 1 - clamp01((y - 700) / 400);
        const key = `${y.toFixed(2)}|${rot.toFixed(3)}`;
        if (key !== s.lastFall) {
          s.lastFall = key;
          fe.style.transform = `translate3d(0, ${y * u}px, 0) rotate(${rot}deg)`;
          fe.style.opacity = String(op);
        }
        if (sec > 1.6) {
          s.fall = null;
          s.lastFall = "";
          bump();
        }
      }
      const amber = s.printing || t < s.amberUntil ? 1 : 0;
      if (amber !== s.lastAmber && ledRef.current) {
        s.lastAmber = amber;
        ledRef.current.setAttribute("data-busy", amber ? "1" : "0");
      }
    };
    const loop = () => {
      const now = performance.now();
      raf = 0;
      if (last >= 0) s.clk += Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      apply();
      if (visible && onscreen) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf && visible && onscreen) {
        last = -1;
        raf = requestAnimationFrame(loop);
      }
    };
    const onVis = () => {
      visible = document.visibilityState !== "hidden";
      kick();
    };
    document.addEventListener("visibilitychange", onVis);
    let io: IntersectionObserver | null = null;
    if (rootRef.current && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver((es) => {
        onscreen = es.some((e) => e.isIntersecting);
        kick();
      });
      io.observe(rootRef.current);
    }
    kick();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, [u, bump, startPrint, tear]);

  // Rewrite sizes on the next frame after a resize.
  React.useEffect(() => {
    S.current.lastLen = -1;
    S.current.lastFall = "";
    S.current.lastAmber = -1;
  }, [u]);

  const px = (n: number) => `${n * u}px`;
  const st = snap;
  const capPx = Math.max(11, 19 * u);
  const keyPx = Math.max(11, 21 * u);
  // Engraved under a key; small enough that "KEEP A COPY" stays on the body even at 360 px.
  const hintPx = Math.max(10, 17 * u);
  const paperPx = PAPER_W * u;
  const zigBottom = zigPath(paperPx, ZIG * u, "bottom");
  const zigBoth = zigPath(paperPx, ZIG * u, "both", (STUB - 1) * u);
  const topPad = 16;
  const ruleInk = mix(INK, 78, "transparent");
  const dashInk = mix(INK, 55, "transparent");

  const renderRow = (it: Item) => {
    const r = it.row;
    const base: React.CSSProperties = { height: px(ROW), position: "relative", display: "flex", alignItems: "center", padding: `0 ${px(32)}` };
    if (!r || r.k === "blank") return <div key={it.id} style={base} aria-hidden="true" />;
    if (r.k === "mark")
      return (
        <div key={it.id} style={{ ...base, justifyContent: "center" }} aria-hidden="true">
          <div style={{ width: px(13), height: px(13), background: INK, transform: "rotate(45deg)" }} />
        </div>
      );
    if (r.k === "rule")
      return (
        <div key={it.id} style={base} aria-hidden="true">
          <div style={{ width: "100%", height: px(5), borderTop: `${Math.max(1, 1.3 * u)}px solid ${ruleInk}`, borderBottom: `${Math.max(1, 2 * u)}px solid ${ruleInk}` }} />
        </div>
      );
    if (r.k === "dash")
      return (
        <div key={it.id} style={base} aria-hidden="true">
          <div style={{ width: "100%", height: Math.max(1, 1.6 * u), backgroundImage: `repeating-linear-gradient(90deg, ${dashInk} 0 ${px(4.5)}, transparent ${px(4.5)} ${px(7.2)})` }} />
        </div>
      );
    const f = FACES[r.face];
    return (
      <div
        key={it.id}
        style={{
          ...base,
          justifyContent: r.align === "center" ? "center" : "space-between",
          fontFamily: f.family,
          fontStyle: f.italic ? "italic" : "normal",
          textTransform: f.upper ? "uppercase" : "none",
          fontVariantNumeric: "tabular-nums lining-nums",
          // The headline face is small for its size, so the new store scales the title up (--printer-title-scale).
          fontSize: r.face === "title" ? `calc(${px(f.size)} * var(--printer-title-scale, 1))` : px(r.bold ? f.size + 2 : f.size),
          lineHeight: 1,
          fontWeight: r.bold ? 600 : f.weight,
          letterSpacing: r.bold ? "0.08em" : f.tracking,
          color: f.muted ? mix(INK, 55, PAPER) : r.bold || r.face !== "body" ? INK : mix(INK, 82, PAPER),
          whiteSpace: "pre",
          gap: px(17),
        }}
      >
        {/* The extra line height keeps accents (the É of NORAVÉ) inside the box that cuts long text with "…". */}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, lineHeight: 1.45 }}>{r.left}</span>
        {r.right ? <span style={{ flex: "none" }}>{r.right}</span> : null}
      </div>
    );
  };

  const paperBg: React.CSSProperties = {
    backgroundColor: PAPER,
    backgroundImage: `repeating-linear-gradient(90deg, rgba(0,0,0,0.018) 0 1px, transparent 1px ${px(5)}), linear-gradient(90deg, rgba(0,0,0,0.035), transparent 6%, transparent 94%, rgba(0,0,0,0.035))`,
  };

  const slipItems = (items: Item[]) => <div style={{ position: "absolute", left: 0, right: 0, bottom: px(ZIG) }}>{items.slice().reverse().map(renderRow)}</div>;

  const teeth: React.ReactNode[] = [];
  for (let i = 0; i < 44; i++) {
    const x = i * TOOTH;
    teeth.push(
      <g key={i}>
        <polygon points={`${x},0 ${x + TOOTH / 2},15 ${x + TOOTH / 2},0`} fill={`url(#${cls}tl)`} />
        <polygon points={`${x + TOOTH / 2},0 ${x + TOOTH / 2},15 ${x + TOOTH},0`} fill={SHADOW} />
      </g>,
    );
  }

  // Height the slip needs at full length, so the page reserves the space and nothing jumps.
  const slipLen = Math.min(lines.length, MAX_LINES) + 2;
  const minHeight = topPad + (BH + STUB + slipLen * ROW) * u + 24;

  return (
    <div ref={rootRef} role="group" aria-label={ariaLabel} className={className} style={{ position: "relative", width: "100%", minHeight, overflow: "hidden", isolation: "isolate" }}>
      <style>{`
.${cls}k{transition:transform .08s ease, filter .08s ease;outline:none}
.${cls}k:hover{filter:brightness(1.08)}
.${cls}k:active,.${cls}k[data-press]{transform:translateY(${px(1.5)});filter:brightness(.92)}
.${cls}k:focus-visible{box-shadow:0 0 0 ${Math.max(2, 2.5 * u) + 2}px var(--ring) !important}
[data-led].${cls}l{background:radial-gradient(circle at 38% 34%, ${mix(ACCENT, 25, "white")} 0, ${ACCENT} 42%, ${mix(ACCENT, 50, "black")} 100%);box-shadow:0 0 ${px(14)} ${mix(ACCENT, 50, "transparent")};transition:background .12s, box-shadow .12s}
[data-led].${cls}l[data-busy="1"]{background:radial-gradient(circle at 38% 34%, ${mix(BUSY, 25, "white")} 0, ${BUSY} 42%, ${mix(BUSY, 55, "black")} 100%);box-shadow:0 0 ${px(16)} ${mix(BUSY, 55, "transparent")}}
@media (prefers-reduced-motion: reduce){.${cls}k,[data-led].${cls}l{transition:none}}
`}</style>
      <div style={{ position: "absolute", left: "50%", top: topPad, width: W, height: BH * u, transform: "translateX(-50%)" }}>
        <div
          ref={liveRef}
          role="document"
          aria-label="Printed receipt"
          style={{ position: "absolute", left: px((BW - PAPER_W) / 2), top: px(SLIP_TOP), width: paperPx, height: px(BH - SLIP_TOP + STUB), overflow: "hidden", clipPath: zigBottom, ...paperBg, zIndex: 1 }}
        >
          {slipItems(st.items)}
          <div style={{ position: "absolute", left: 0, right: 0, top: px(BH - SLIP_TOP - 15), height: px(26), background: "linear-gradient(180deg, rgba(0,0,0,0.16), rgba(0,0,0,0.04) 55%, transparent)" }} />
        </div>
        {st.fall ? (
          <div
            key={st.fall.id}
            ref={fallRef}
            aria-hidden="true"
            style={{ position: "absolute", left: px((BW - PAPER_W) / 2), top: px(BH), width: paperPx, height: px(STUB + st.fall.len * ROW), overflow: "hidden", clipPath: zigBoth, transformOrigin: "50% 0", ...paperBg, zIndex: 1, willChange: "transform" }}
          >
            {slipItems(st.fall.items)}
          </div>
        ) : null}
        <div style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none", filter: `drop-shadow(0 ${px(8)} ${px(18)} rgba(0,0,0,0.45))` }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: "100%",
              height: px(PANEL),
              borderRadius: `${px(40)} ${px(40)} 0 0`,
              background: `linear-gradient(180deg, ${mix(BODY, 85, "white")} 0%, ${BODY} 12%, ${mix(BODY, 55, DARK)} 30%, ${mix(BODY, 18, DARK)} 50%, ${DARK} 72%, ${mix(DARK, 88, "black")} 100%)`,
              boxShadow: `inset 0 ${px(2)} ${px(1)} rgba(255,255,255,0.16), inset ${px(1.5)} 0 0 rgba(255,255,255,0.05), inset -${px(1.5)} 0 0 rgba(255,255,255,0.05)`,
            }}
          />
          <div style={{ position: "absolute", left: 0, top: px(PANEL - 1), width: "100%", height: px(2.5), background: SHADOW }} />
          <div style={{ position: "absolute", left: 0, top: px(PANEL + 1.5), width: "100%", height: px(LIP - PANEL - 1.5), background: `linear-gradient(180deg, ${DARK}, ${mix(DARK, 85, "black")})` }} />
          <div
            style={{
              position: "absolute",
              left: 0,
              top: px(LIP),
              width: "100%",
              height: px(TEETH - 8 - LIP),
              background: `linear-gradient(180deg, ${STEEL} 0, ${mix(STEEL, 80, SHADOW)} ${px(2.5)}, ${mix(STEEL, 55, SHADOW)} ${px(5)}, ${mix(STEEL, 45, SHADOW)} 50%, ${mix(STEEL, 35, SHADOW)} 100%)`,
              boxShadow: `inset 0 -${px(1)} 0 rgba(0,0,0,0.4)`,
            }}
          >
            <div style={{ position: "absolute", left: 0, right: 0, top: px(5), bottom: 0, backgroundImage: `repeating-linear-gradient(180deg, rgba(255,255,255,0.05) 0 ${px(1.2)}, rgba(0,0,0,0.16) ${px(1.2)} ${px(2.6)}, transparent ${px(2.6)} ${px(4.2)})` }} />
          </div>
          <div style={{ position: "absolute", left: 0, top: px(TEETH - 8), width: "100%", height: px(8.5), background: SHADOW }} />
          <svg viewBox={`0 0 ${BW} 15`} preserveAspectRatio="none" style={{ position: "absolute", left: 0, top: px(TEETH), width: "100%", height: px(15) }} aria-hidden="true">
            <defs>
              <linearGradient id={`${cls}tl`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={STEEL} />
                <stop offset="1" stopColor={mix(STEEL, 30, SHADOW)} />
              </linearGradient>
            </defs>
            {teeth}
          </svg>
          <div style={{ position: "absolute", left: px(81 - 16), top: px(95 - 16), width: px(32), height: px(32), borderRadius: "50%", background: SHADOW, boxShadow: `inset 0 ${px(1.5)} ${px(2)} rgba(0,0,0,0.6)` }} />
          <div ref={ledRef} data-led="" data-busy="0" className={`${cls}l`} style={{ position: "absolute", left: px(81 - 13.5), top: px(95 - 13.5), width: px(27), height: px(27), borderRadius: "50%" }} />
          <div style={{ position: "absolute", left: px(131), top: px(66), display: "flex", alignItems: "center", gap: px(14), fontFamily: "var(--font-wordmark)", fontSize: px(32), lineHeight: 1, letterSpacing: "var(--tracking-wordmark)", textTransform: "uppercase", color: LABEL, whiteSpace: "nowrap" }}>
            {model ? <span aria-hidden="true" style={{ width: px(9), height: px(9), background: LABEL, transform: "rotate(45deg)", flex: "none" }} /> : null}
            {model}
          </div>
          <div style={{ position: "absolute", left: px(132), top: px(113), fontFamily: FONT, fontSize: capPx, lineHeight: 1, fontWeight: 600, letterSpacing: "0.15em", color: MUTED, whiteSpace: "nowrap" }}>{caption}</div>
        </div>
        <div style={{ position: "absolute", inset: 0, zIndex: 3, pointerEvents: "none" }}>
          <div style={{ pointerEvents: "auto" }}>
            <PrinterKey left={452} label={feedLabel} btnRef={feedRef} onClick={feed} cls={cls} u={u} labelPx={keyPx} hintPx={hintPx}>
              <g stroke={MUTED} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 1.5 H23" />
                <path d="M13 4.5 V12.5 M9 8.8 L13 12.6 L17 8.8" />
              </g>
            </PrinterKey>
            <PrinterKey left={619} label={tearLabel} hint={tearHint} btnRef={tearRef} onClick={tear} cls={cls} u={u} labelPx={keyPx} hintPx={hintPx}>
              <path d="M1 11 L4.5 5 L8 11 L11.5 5 L15 11 L18.5 5 L22 11 L25 6" stroke={MUTED} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </PrinterKey>
          </div>
        </div>
      </div>
    </div>
  );
}
