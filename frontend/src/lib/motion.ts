/** Motion tokens for motion/react, mirroring the CSS variables in tokens.css. */
export const ease = [0.22, 1, 0.36, 1] as const;

export const duration = {
  fast: 0.16,
  base: 0.32,
  slow: 0.7,
  /** words and blocks rising into view */
  reveal: 1.1,
  /** dropdowns unfolding */
  menu: 0.22,
} as const;

export const stagger = {
  /** between words of a headline */
  word: 0.07,
  /** between neighbouring cards */
  card: 0.08,
} as const;

/** The redeem moment (Phase 7c): a soft spring of about half a second, with a little settle. */
export const spring = { type: "spring", duration: 0.5, bounce: 0.15 } as const;
/** A star being chosen (review stars): quick, with a lively settle, since it answers a deliberate tap. */
export const springPop = { type: "spring", duration: 0.45, bounce: 0.5 } as const;
/** Its way back (a code taken away): quicker and without the settle, since leaving should never keep anyone waiting. */
export const springOut = { type: "spring", duration: 0.25, bounce: 0 } as const;
