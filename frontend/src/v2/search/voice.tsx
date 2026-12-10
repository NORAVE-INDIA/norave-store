"use client";

import { Mic } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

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
const MIC_BLOCKED = "Allow the mic to search";
const NOTHING_HEARD = "Nothing heard, try again";
const KEYBOARD_MIC = "Use the keyboard's mic";

export type Voice = { listening: boolean; hint: string; toggle: () => void };

/**
 * Search by voice (owner, 10 Dec 2026): a tap starts listening, the words fill the field as they are heard, and
 * onDone has the whole sentence once the shopper stops. A second tap stops early. `hint` is what the field's
 * placeholder should say meanwhile (listening, or why it could not), else "". Where the browser cannot listen (Chrome
 * on an iPhone, a page opened over plain http), the tap opens the keyboard on `field` and points to the keyboard's
 * own mic, which every phone has.
 */
type VoiceProps = { field: RefObject<HTMLInputElement | null>; onText: (text: string) => void; onDone: (text: string) => void };
export function useVoice({ field, onText, onDone }: VoiceProps): Voice {
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");
  const rec = useRef<Recognition | null>(null);
  // The latest handlers, so words heard after a re-render reach the field as it is now.
  const said = useRef({ onText, onDone });
  useEffect(() => {
    said.current = { onText, onDone };
  });
  // Leaving the page stops the microphone.
  useEffect(() => () => rec.current?.abort(), []);

  const toggle = () => {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    const Rec = recognitionClass();
    if (!Rec) {
      // Inside the tap, so a phone opens its keyboard.
      field.current?.focus();
      setHint(KEYBOARD_MIC);
      return;
    }
    const r = new Rec();
    // English as the store's shoppers speak it.
    r.lang = "en-IN";
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      let text = "";
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        final = e.results[i].isFinal;
      }
      text = text.trim();
      if (!text) return;
      if (final) said.current.onDone(text);
      else said.current.onText(text);
    };
    r.onerror = (e) => setHint(e.error === "not-allowed" || e.error === "service-not-allowed" ? MIC_BLOCKED : e.error === "no-speech" ? NOTHING_HEARD : "");
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    setHint("");
    try {
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      // Already listening in another tab or the browser refused at once: the field stays as it was.
    }
  };

  return { listening, hint: listening ? LISTENING : hint, toggle };
}

/** The mic at the end of a search field; a soft ring breathes while it listens. */
export function MicButton({ voice }: { voice: Voice }) {
  const reduce = useReducedMotion();
  return (
    <>
      <button
        type="button"
        onClick={voice.toggle}
        aria-label={voice.listening ? "Stop listening" : "Search by voice"}
        aria-pressed={voice.listening}
        className={cn(
          "relative grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[color,background-color,transform] duration-200 ease-snap hover:text-foreground active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring",
          voice.listening && "bg-foreground/10 text-foreground",
        )}
      >
        {voice.listening && !reduce ? (
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full border border-foreground/40"
            initial={{ scale: 1, opacity: 0.6 }}
            animate={{ scale: 1.45, opacity: 0 }}
            transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
          />
        ) : null}
        <Mic aria-hidden strokeWidth={1.5} className="size-5" />
      </button>
      {/* Said aloud too, beside the button so its own name stays short: that it listens, or why it could not. */}
      <span role="status" className="sr-only">
        {voice.hint}
      </span>
    </>
  );
}
