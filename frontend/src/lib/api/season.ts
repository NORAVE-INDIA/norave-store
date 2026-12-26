import { z } from "zod";

import type { Season, SeasonLook, SeasonRun } from "@/lib/season";

const MINUTE = 60_000;

const dates = z.object({ from: z.string(), to: z.string() }).nullish().catch(null);

/** Both moments as numbers. The minute a look ends is part of it, so 11:59 PM and 12:00 AM leave no gap. */
function run(look: SeasonLook, d: z.infer<typeof dates>): SeasonRun[] {
  const from = Date.parse(d?.from ?? "");
  const to = Date.parse(d?.to ?? "") + MINUTE;
  return to > from ? [{ look, from, to }] : [];
}

/** The season as Mission Control published it, kept apart from lib/season.ts so the browser never loads the checks. */
export const seasonSchema = z
  .object({ look: z.enum(["off", "christmas", "new_year", "dates"]), christmas: dates, new_year: dates })
  .nullish()
  .catch(null)
  .transform((s): Season => ({ look: s?.look ?? "off", runs: s?.look === "dates" ? [...run("christmas", s.christmas), ...run("new_year", s.new_year)] : [], at: Date.now() }));
