/**
 * The words of the season's opening, its closing line at the foot of the store and the greetings on its ribbon (with /
 * between them), for his side and for hers, shown when Mission Control has published none (the same words its Restore
 * default puts back). The years are written in, so both sides change before next December.
 */
import type { SeasonLook } from "./season";

export type SeasonWords = { headline: string; line: string; button: string; closing: string; ribbon: string };

export const HIS_WORDS: Record<SeasonLook, SeasonWords> = {
  christmas: {
    headline: "The Night Before *2027*",
    line: "A house of western couture, open through the holidays.",
    button: "Step inside",
    closing: "See you as the year turns.",
    ribbon: "Merry Christmas / Happy New Year",
  },
  new_year: {
    headline: "A New Year, a New *House*",
    line: "Happy New Year from NORAVÉ. The doors are open.",
    button: "See the first piece",
    closing: "Here is to a good year.",
    ribbon: "Happy New Year / Welcome, 2027",
  },
};

export const HER_WORDS: Record<SeasonLook, SeasonWords> = {
  christmas: {
    headline: "The Night Wears *Pearls*",
    line: "Fine leather and a little sparkle, open through the holidays.",
    button: "Step inside",
    closing: "Keep a little of it for January.",
    ribbon: "Merry Christmas / Happy New Year",
  },
  new_year: {
    headline: "First Look of *2027*",
    line: "Happy New Year from NORAVÉ. Begin it beautifully dressed.",
    button: "See the first piece",
    closing: "Here is to everything ahead.",
    ribbon: "Happy New Year / Welcome, 2027",
  },
};
