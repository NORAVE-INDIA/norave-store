/**
 * The words of the season's opening, its closing line at the foot of the store and the greetings on its ribbon (with / between them), shown when Mission Control has published none (the same words its Restore default
 * puts back). The years are written in, so both sides change before next December.
 */
export const CHRISTMAS_WORDS = {
  headline: "The night before *2027*",
  line: "The lights are on. A house of western couture, open through the holidays.",
  button: "Step inside",
  closing: "The lights stay on till the year turns.",
  ribbon: "Merry Christmas / Happy New Year",
} as const;

export const NEW_YEAR_WORDS = {
  headline: "A new year, a new *house*",
  line: "Happy New Year from NORAVÉ. The doors are open.",
  button: "See the first piece",
  closing: "Here is to a good year.",
  ribbon: "Happy New Year / Welcome, 2027",
} as const;

export type SeasonWords = Record<keyof typeof CHRISTMAS_WORDS, string>;
