/**
 * The window's turn at midnight (W5, FESTIVE-WINDOW-PLAN.md section 6), apart from the drawing so it can be tested.
 * "midnight" is the whole moment, for someone on the home page as the year turns: the Christmas lights go out one by
 * one while the lamp stays, the red ribbon loosens and leaves the hat, then the New Year lights come up. "wave" is the
 * short one a later visitor sees once: the lights, already on in the picture they saw first, brighten one after the other.
 */
export type Turn = "midnight" | "wave";

/** How the window stands: how many of the old lights are still on, how far the ribbon has gone, how many new lights are up, how far the wave has run through them. */
export type TurnState = { old: number; slip: number; fresh: number; wave: number; done: boolean };

/** When the new lights begin to come up, in seconds: the words change with them. */
export const RISES_AT = 5;
const LASTS = { midnight: 8, wave: 2.5 };
/** Where the wave has left the last light, settled again (the lights' own turns in window-sky.ts end at 0.8 + 0.5). */
const WAVE_ENDS = 1.3;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The window `t` seconds into its turn. Without a turn it is simply the new look. */
export function turnAt(turn: Turn | null, t: number): TurnState {
  if (turn === "wave") return { old: 0, slip: 1, fresh: 1, wave: clamp01(t / LASTS.wave) * WAVE_ENDS, done: t >= LASTS.wave };
  if (turn !== "midnight") return { old: 0, slip: 1, fresh: 1, wave: 0, done: true };
  return { old: 1 - clamp01(t / 3), slip: smooth(clamp01((t - 2.6) / 2.4)), fresh: clamp01((t - RISES_AT) / (LASTS.midnight - RISES_AT)), wave: 0, done: t >= LASTS.midnight };
}
