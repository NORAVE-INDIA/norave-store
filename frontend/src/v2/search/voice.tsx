"use client";

import { Mic } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { VoiceOrb } from "./voice-orb";
import { chime, OPEN_TONE_MS } from "./voice-sound";

// The browser's own speech to text (the Web Speech API), typed here as TypeScript's DOM types leave it out.
type Heard = { length: number; [i: number]: { isFinal: boolean; 0: { transcript: string } } };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: Heard }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
// Short enough to sit in the field beside its two buttons on a phone.
const LISTENING = "Listening…";
const HEARING = "One moment…";
const MIC_BLOCKED = "Allow the mic to search";
const NOTHING_HEARD = "Nothing heard, try again";
const NOT_NOW = "Try again, or type it";
const KEYBOARD_MIC = "Use the keyboard's mic";
const TAP_AGAIN = "Tap the mic once more";

const VOICE_API = "/api/search/voice";
/** The longest a search may be said: the take ends this long after it starts, whatever happens. */
const MAX_MS = 15000;
/** Quiet for this long after speaking ends the take: a pause to think is not the end (owner, 10 Dec 2026). */
const QUIET_MS = 2000;
/** Nothing said for this long: the take gives up. */
const WAIT_MS = 8000;
/**
 * Speech is this many times louder than the quietest moment so far (the room), within these bounds of loudness (root
 * mean square, 0 to 1): a soft voice in a quiet room still counts, and a busy room does not keep the take open.
 */
const OVER_ROOM = 3;
const SPOKE_MIN = 0.015;
const SPOKE_MAX = 0.1;

/**
 * Whether the store can turn a recording into words (Groq's key saved in Mission Control). Asked once per visit; until
 * it says yes, or where a browser cannot record, the mic uses the browser's own listening.
 */
let serverReady: Promise<boolean> | null = null;
function voiceReady(): Promise<boolean> {
  serverReady ??= fetch(VOICE_API, { cache: "no-store" })
    .then((r) => r.json() as Promise<{ ready?: unknown }>)
    .then((j) => j.ready === true)
    .catch(() => {
      // A lost connection is no answer: the next search page asks again.
      serverReady = null;
      return false;
    });
  return serverReady;
}
function canRecord(): boolean {
  return typeof MediaRecorder !== "undefined" && typeof AudioContext !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** Words as a search wants them: Whisper ends a sentence with a full stop. */
const cleanHeard = (text: string) => text.trim().replace(/[.!?]+$/, "").trim();

type Take = { stop: () => void; cancel: () => void; ear: AnalyserNode };

/** A reading of the mic's loudness alone, nothing recorded, for the ring; null when the mic cannot be had. */
async function openLevel(): Promise<{ ear: AnalyserNode; close: () => void } | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const ctx = new AudioContext();
    void ctx.resume().catch(() => undefined);
    const ear = ctx.createAnalyser();
    ear.fftSize = 256;
    ear.smoothingTimeConstant = 0.6;
    ctx.createMediaStreamSource(stream).connect(ear);
    return {
      ear,
      close: () => {
        for (const t of stream.getTracks()) t.stop();
        void ctx.close().catch(() => undefined);
      },
    };
  } catch {
    return null;
  }
}

/**
 * One recording. `audio` is called once with the recording, or null when nothing was said (too short, only the room,
 * or the mic gave nothing); never after cancel. `ctx` was made inside the tap, so a phone lets it run.
 */
async function openTake(ctx: AudioContext, audio: (blob: Blob | null) => void): Promise<Take> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  let recorder: MediaRecorder;
  let ear: AnalyserNode;
  try {
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    ear = ctx.createAnalyser();
    ear.fftSize = 256;
    ear.smoothingTimeConstant = 0.6;
    ctx.createMediaStreamSource(stream).connect(ear);
    recorder.start();
  } catch (e) {
    // The mic was allowed but cannot be recorded here: it is let go, so the browser's mic light goes out.
    for (const t of stream.getTracks()) t.stop();
    throw e;
  }

  const chunks: Blob[] = [];
  const samples = new Uint8Array(ear.fftSize);
  const started = performance.now();
  let spoke = false;
  let room = Infinity;
  let quietSince = started;
  let cancelled = false;
  const stop = () => {
    if (recorder.state !== "inactive") recorder.stop();
  };
  // Ten times a second: has the shopper spoken, and have they finished?
  const watch = window.setInterval(() => {
    const now = performance.now();
    // A phone that kept the audio paused hears nothing: then the take runs on until tapped or the most it may.
    if (ctx.state === "running") {
      // The opening tone is still ringing: it is not the shopper speaking, nor the room.
      if (now - started < OPEN_TONE_MS) return;
      ear.getByteTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += ((s - 128) / 128) ** 2;
      const level = Math.sqrt(sum / samples.length);
      if (level > Math.min(Math.max(room * OVER_ROOM, SPOKE_MIN), SPOKE_MAX)) {
        spoke = true;
        quietSince = now;
      }
      room = Math.min(room, level);
      if ((spoke && now - quietSince > QUIET_MS) || (!spoke && now - started > WAIT_MS)) stop();
    } else spoke = true;
    if (now - started > MAX_MS) stop();
  }, 100);
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  recorder.onstop = () => {
    window.clearInterval(watch);
    for (const t of stream.getTracks()) t.stop();
    void ctx.close().catch(() => undefined);
    if (cancelled) return;
    chime("close");
    const said = spoke && performance.now() - started >= 400 && chunks.length > 0;
    audio(said ? new Blob(chunks, { type: recorder.mimeType || type || "audio/webm" }) : null);
  };
  return {
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
    ear,
  };
}

export type VoicePhase = "idle" | "listening" | "hearing";
export type Voice = { phase: VoicePhase; hint: string; ear: AnalyserNode | null; toggle: () => void; cancel: () => void };

/**
 * Search by voice (owner, 10 Dec 2026), the way Velocity does it: a tap records, the take ends when the shopper goes
 * quiet (or taps again), and the store turns it into words with Groq's Whisper; onDone has the sentence. Without
 * Groq, or where a browser cannot record, the browser's own listening fills the field as words are heard (onText).
 * `hint` is what the field's placeholder should say meanwhile, else "". Where neither works (a page opened over
 * plain http), the tap opens the keyboard on `field` and points to the keyboard's own mic, which every phone has.
 */
type VoiceProps = { field: RefObject<HTMLInputElement | null>; onText: (text: string) => void; onDone: (text: string) => void };
export function useVoice({ field, onText, onDone }: VoiceProps): Voice {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [hint, setHint] = useState("");
  const [ear, setEar] = useState<AnalyserNode | null>(null);
  const rec = useRef<Recognition | null>(null);
  const take = useRef<Take | null>(null);
  // Lets go of the mic the ring reads while the browser listens.
  const level = useRef<(() => void) | null>(null);
  const asking = useRef<AbortController | null>(null);
  // Between the tap and the microphone opening, so a second tap does not open two.
  const opening = useRef(false);
  // Stops the browser's listening and forgets what it heard, so nothing comes back into the field.
  const forget = useRef<(() => void) | null>(null);
  // Counts the clears, so a mic that opens after one (say once the browser's ask to allow it is answered) shuts again.
  const clears = useRef(0);
  const server = useRef(false);
  const gone = useRef(false);
  // The latest handlers, so words heard after a re-render reach the field as it is now.
  const said = useRef({ onText, onDone });
  useEffect(() => {
    said.current = { onText, onDone };
  });
  useEffect(() => {
    gone.current = false;
    if (canRecord()) void voiceReady().then((on) => (server.current = on));
    // Leaving the page stops the microphone and forgets a recording on its way.
    return () => {
      gone.current = true;
      level.current?.();
      rec.current?.abort();
      take.current?.cancel();
      asking.current?.abort();
    };
  }, []);

  const hear = async (audio: Blob) => {
    setPhase("hearing");
    const ask = new AbortController();
    asking.current = ask;
    const form = new FormData();
    form.append("audio", audio, "voice");
    try {
      const res = await fetch(VOICE_API, { method: "POST", body: form, signal: ask.signal });
      const out = (await res.json().catch(() => null)) as { text?: unknown; error?: { code?: unknown } } | null;
      // Cleared meanwhile: the words that came back are not wanted.
      if (ask.signal.aborted) return;
      const text = typeof out?.text === "string" ? cleanHeard(out.text) : "";
      if (res.ok && text) said.current.onDone(text);
      else {
        // Groq's key taken away, its credit spent or its limit reached (Groq's or the store's own): the browser's own
        // listening, which costs nothing, takes over from the next tap. The next page asks the store again, which
        // says when Groq is back.
        const code = out?.error?.code;
        if (code === "VOICE_OFF" || code === "VOICE_BUSY" || res.status === 429) {
          server.current = false;
          serverReady = null;
          setHint(TAP_AGAIN);
        } else setHint(res.ok ? NOTHING_HEARD : NOT_NOW);
      }
    } catch {
      if (!ask.signal.aborted) setHint(NOT_NOW);
    } finally {
      if (!ask.signal.aborted) {
        asking.current = null;
        setPhase("idle");
      }
    }
  };

  const listenInBrowser = () => {
    const Rec = recognitionClass();
    if (!Rec) {
      // Inside the tap, so a phone opens its keyboard.
      field.current?.focus();
      setHint(KEYBOARD_MIC);
      return;
    }
    const r = new Rec();
    // English as the store's shoppers speak it. It keeps listening through a pause; the store decides when it is over.
    r.lang = "en-IN";
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    let heard = "";
    let failed = false;
    let dropped = false;
    let quiet = 0;
    const started = Date.now();
    // Nothing said for a while, or a pause after speaking, or the longest a search may take: it stops.
    const wait = (ms: number) => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => r.stop(), Math.min(ms, Math.max(0, MAX_MS - (Date.now() - started))));
    };
    r.onresult = (e) => {
      if (dropped) return;
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      heard = text.trim();
      if (heard) said.current.onText(heard);
      wait(QUIET_MS);
    };
    r.onerror = (e) => {
      failed = true;
      setHint(e.error === "not-allowed" || e.error === "service-not-allowed" ? MIC_BLOCKED : e.error === "no-speech" ? NOTHING_HEARD : "");
    };
    r.onend = () => {
      window.clearTimeout(quiet);
      level.current?.();
      level.current = null;
      rec.current = null;
      forget.current = null;
      setEar(null);
      setPhase("idle");
      if (gone.current) return;
      // Cleared by the shopper: silent, as the recording is.
      if (dropped) return;
      chime("close");
      if (heard) said.current.onDone(heard);
      else if (!failed) setHint(NOTHING_HEARD);
    };
    forget.current = () => {
      dropped = true;
      r.abort();
    };
    setHint("");
    try {
      chime("open");
      r.start();
      rec.current = r;
      setPhase("listening");
      wait(WAIT_MS);
      // The browser's listening gives no loudness, so on a computer the ring reads the mic itself to move with the
      // voice. Not on a phone, where a second hold on the mic can stop the listening.
      if (canRecord() && window.matchMedia?.("(pointer: fine)").matches) {
        void openLevel().then((l) => {
          if (!l) return;
          if (rec.current !== r) return l.close();
          level.current = l.close;
          setEar(l.ear);
        });
      }
    } catch {
      // Already listening in another tab or the browser refused at once: the field stays as it was.
    }
  };

  const record = async () => {
    // Made and woken inside the tap: a phone keeps audio asleep unless a touch started it.
    const ctx = new AudioContext();
    void ctx.resume().catch(() => undefined);
    chime("open");
    opening.current = true;
    const round = clears.current;
    setHint("");
    try {
      const t = await openTake(ctx, (audio) => {
        take.current = null;
        setEar(null);
        if (audio) void hear(audio);
        else {
          setPhase("idle");
          setHint(NOTHING_HEARD);
        }
      });
      if (gone.current || round !== clears.current) return t.cancel();
      take.current = t;
      setEar(t.ear);
      setPhase("listening");
    } catch (e) {
      void ctx.close().catch(() => undefined);
      if (gone.current || round !== clears.current) return;
      // Refused: say so. A browser that cannot record (or no mic found): the browser's own listening from the next
      // tap, which a phone allows only inside a tap, and this one is long over.
      // A mic busy in another app or a start cut short is only for now: the next tap records again.
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setHint(MIC_BLOCKED);
      else {
        if (name !== "NotReadableError" && name !== "AbortError") server.current = false;
        setHint(NOT_NOW);
      }
    } finally {
      opening.current = false;
    }
  };

  const toggle = () => {
    if (take.current) return take.current.stop();
    if (rec.current) return rec.current.stop();
    if (opening.current || asking.current) return;
    // A new search by voice starts from an empty field, as the assistants do, so what it says there is seen.
    said.current.onText("");
    if (server.current && canRecord()) void record();
    else listenInBrowser();
  };

  // The shopper cleared the field: the mic stops at once and whatever it heard is dropped, never put back.
  const cancel = () => {
    clears.current += 1;
    forget.current?.();
    take.current?.cancel();
    take.current = null;
    asking.current?.abort();
    asking.current = null;
    setEar(null);
    setHint("");
    setPhase("idle");
  };

  const shown = phase === "listening" ? LISTENING : phase === "hearing" ? HEARING : hint;
  return { phase, hint: shown, ear, toggle, cancel };
}

const micLabel = (phase: VoicePhase, on: boolean) => (phase === "hearing" ? "Finding the words" : on ? "Stop listening" : "Search by voice");

/**
 * The mic at the end of a search field. While it listens the mic turns into the Siri orb, which moves with the
 * shopper's voice (a tap on the orb stops), and turns back when it is done. `orbId` names the pair so Motion carries
 * one into the other; with `orbElsewhere` the orb shows in another place (VoiceEnd) and this button keeps its room.
 */
export function MicButton({ voice, className, orbId, orbElsewhere }: { voice: Voice; className?: string; orbId?: string; orbElsewhere?: boolean }) {
  const ownId = useId();
  const id = orbId ?? ownId;
  const on = voice.phase !== "idle";
  const away = on && orbElsewhere;
  return (
    <>
      <button
        type="button"
        onClick={voice.toggle}
        aria-label={micLabel(voice.phase, on)}
        aria-busy={voice.phase === "hearing"}
        // While the orb is elsewhere this place stays empty and out of reach, so the field never jumps.
        tabIndex={away ? -1 : undefined}
        aria-hidden={away || undefined}
        className={cn(
          "relative grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[color,transform] duration-200 ease-snap hover:text-foreground active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring",
          on && "text-foreground",
          away && "pointer-events-none",
          className,
        )}
      >
        <AnimatePresence initial={false}>
          {on ? (
            away ? null : <VoiceOrb key="orb" phase={voice.phase} ear={voice.ear} layoutId={id} />
          ) : (
            <motion.span
              key="mic"
              layoutId={id}
              aria-hidden
              className="grid place-items-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.2 }}
            >
              <Mic strokeWidth={1.5} className="size-5" />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      {/* Said aloud too, beside the button so its own name stays short: that it listens, or why it could not. */}
      <span role="status" className="sr-only">
        {voice.hint}
      </span>
    </>
  );
}

/**
 * The mic and the field's own button (the search page's magnifier) together (owner, 11 Dec 2026): a tap on the mic
 * sends the Siri orb from the mic onto that button, covering it while the shopper speaks; when they are done it
 * slides back and becomes the mic again, and the button returns.
 */
export function VoiceEnd({ voice, children }: { voice: Voice; children: ReactNode }) {
  const id = useId();
  const on = voice.phase !== "idle";
  const end = useRef<HTMLSpanElement>(null);
  const orbFocused = useRef(false);
  // When the orb goes while it holds the focus, the focus goes back to the mic, never lost on the page.
  useEffect(() => {
    if (on || !orbFocused.current) return;
    orbFocused.current = false;
    end.current?.querySelector("button")?.focus();
  }, [on]);
  return (
    <span ref={end} className="flex shrink-0 items-center gap-1">
      <MicButton voice={voice} orbId={id} orbElsewhere />
      <span className="relative grid size-11 shrink-0 place-items-center">
        <motion.span
          className="grid place-items-center"
          inert={on}
          animate={on ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
          transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
        >
          {children}
        </motion.span>
        <AnimatePresence>
          {on ? (
            <motion.button
              key="orb"
              type="button"
              onClick={voice.toggle}
              aria-label={micLabel(voice.phase, on)}
              aria-busy={voice.phase === "hearing"}
              // The mic that was tapped steps aside, so the focus follows the orb that took its job.
              autoFocus
              onFocus={() => {
                orbFocused.current = true;
              }}
              onBlur={() => {
                orbFocused.current = false;
              }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              className="absolute inset-0 grid place-items-center rounded-full outline-none active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring"
            >
              <VoiceOrb phase={voice.phase} ear={voice.ear} layoutId={id} />
            </motion.button>
          ) : null}
        </AnimatePresence>
      </span>
    </span>
  );
}
