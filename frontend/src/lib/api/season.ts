import { z } from "zod";

import { type Place, PLACES, type Season, type SeasonLook, type SeasonRun } from "@/lib/season";
import { HER_WORDS, HIS_WORDS, type SeasonWords } from "@/lib/season-words";
import { THEME_SWITCH } from "@/lib/theme/theme";

const MINUTE = 60_000;

const dates = z.object({ from: z.string(), to: z.string() }).nullish().catch(null);

/** Both moments as numbers. The minute a look ends is part of it, so 11:59 PM and 12:00 AM leave no gap. */
function run(look: SeasonLook, d: z.infer<typeof dates>): SeasonRun[] {
  const from = Date.parse(d?.from ?? "");
  const to = Date.parse(d?.to ?? "") + MINUTE;
  return to > from ? [{ look, from, to }] : [];
}

/** One look's words, each the store's own when Mission Control left it empty. */
const words = (own: SeasonWords) => {
  const word = (d: string) => z.string().catch("").transform((v) => v.trim() || d);
  return z.object({ headline: word(own.headline), line: word(own.line), button: word(own.button), closing: word(own.closing), ribbon: word(own.ribbon) }).catch(own);
};
/** One side's words for both looks. */
const sideWords = (own: Record<SeasonLook, SeasonWords>) => z.object({ christmas: words(own.christmas), new_year: words(own.new_year) }).catch(own);

const everywhere = Object.fromEntries(PLACES.map((p) => [p, true])) as Record<Place, boolean>;
const place = z.boolean().catch(true);

/** The season as Mission Control published it, kept apart from lib/season.ts so the browser never loads the checks. */
export const seasonSchema = z
  // Anything that is not a set of fields is the everyday store.
  .preprocess(
    (v) => (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}),
    z.object({
      look: z.enum(["off", "christmas", "new_year", "dates"]).catch("off"),
      christmas: dates,
      new_year: dates,
      strength: z.enum(["full", "quiet"]).catch("full"),
      where: z.object({ home: place, rail: place, product: place, buttons: place, header: place }).catch(everywhere),
      ledge: z.string().catch(""),
      evening: z.boolean().catch(false),
      midnight: z.object({ on: z.boolean().catch(false), product: z.string().catch("") }).catch({ on: false, product: "" }),
      words: sideWords(HIS_WORDS),
      men_only: z.boolean().catch(false),
      words_women: sideWords(HER_WORDS),
    }),
  )
  .transform(({ christmas, new_year, words_women, ...s }): Season => ({
    ...s,
    hers: words_women,
    evening: THEME_SWITCH && s.evening,
    runs: s.look === "dates" ? [...run("christmas", christmas), ...run("new_year", new_year)] : [],
    at: Date.now(),
  }));
