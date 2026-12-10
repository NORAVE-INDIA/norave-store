/**
 * The two soft tones the mic plays (owner, 10 Dec 2026, like an assistant on a phone): rising as it starts to listen,
 * falling as it stops. Made by the browser's own audio, so there is no sound file to load and nothing to fetch. Quiet,
 * short and only ever after the shopper's own tap.
 */

type Note = { hz: number; at: number };
/** Two bell like notes a fifth apart, the second just after the first. */
const TONES: Record<"open" | "close", Note[]> = {
  open: [
    { hz: 660, at: 0 },
    { hz: 990, at: 0.09 },
  ],
  close: [
    { hz: 990, at: 0 },
    { hz: 660, at: 0.09 },
  ],
};
const PEAK = 0.06;
const RING_S = 0.32;
/** How long the opening tone sounds: the mic ignores this much at the start, so it never hears its own tone as speech. */
export const OPEN_TONE_MS = 450;

let shared: AudioContext | null = null;

/** Plays a tone; silent where the browser has no audio (or a test). Never throws. */
export function chime(kind: "open" | "close"): void {
  try {
    if (typeof AudioContext === "undefined") return;
    shared ??= new AudioContext();
    const ctx = shared;
    void ctx.resume().catch(() => undefined);
    const now = ctx.currentTime;
    for (const { hz, at } of TONES[kind]) {
      const tone = ctx.createOscillator();
      const level = ctx.createGain();
      tone.type = "sine";
      tone.frequency.value = hz;
      // A quick swell and a long soft tail, like a struck glass.
      level.gain.setValueAtTime(0, now + at);
      level.gain.linearRampToValueAtTime(PEAK, now + at + 0.015);
      level.gain.exponentialRampToValueAtTime(0.0001, now + at + RING_S);
      tone.connect(level).connect(ctx.destination);
      tone.start(now + at);
      tone.stop(now + at + RING_S + 0.02);
    }
  } catch {
    // No sound is better than a broken mic.
  }
}
