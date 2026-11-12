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

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0 },
} as const;
