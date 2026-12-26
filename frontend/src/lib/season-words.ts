/**
 * The words of the season's opening shown when Mission Control has published none (the same words its Restore default
 * puts back). The years are written in, so both sides change before next December.
 */
export const CHRISTMAS_WORDS = {
  headline: "The night before *2027*",
  line: "The lights are on. A house of western couture, open through the holidays.",
  button: "Step inside",
} as const;

export const NEW_YEAR_WORDS = {
  headline: "A new year, a new *house*",
  line: "Happy New Year from NORAVÉ. The doors are open.",
  button: "See the first piece",
} as const;

export type SeasonWords = Record<keyof typeof CHRISTMAS_WORDS, string>;
