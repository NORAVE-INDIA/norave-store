import { z } from "zod";

import { ApiError, apiGet } from "./client";
import { homeSchema, pageSchema, type Page, type Section } from "./sections";
import { siteSchema, type Site } from "./site";

/** The shape of GET /v1/preview: the draft site, its home sections and its pages, and where "Back to editor" goes. */
const previewSchema = z.object({
  site: siteSchema,
  home: homeSchema.transform((h) => h.sections),
  // The front page of the women's side.
  women: homeSchema.nullish().transform((h) => h?.sections ?? []),
  pages: z.array(z.unknown()).transform((rows): Page[] =>
    rows.flatMap((row) => {
      const r = pageSchema.safeParse(row);
      return r.success ? [r.data] : [];
    }),
  ),
  back: z.string().default(""),
  // The published site in a season's look: no draft, so nothing to publish.
  published: z.boolean().default(false),
});

export type PreviewResult =
  | { state: "ready"; site: Site; home: Section[]; women: Section[]; pages: Page[]; back: string; published: boolean }
  // The link is missing, wrong, past its time, or the draft was saved again since: all the same to the viewer.
  | { state: "ended" }
  | { state: "unavailable" };

/** A link is three dots and URL safe letters. Anything else never leaves the server, so it cannot bend a header. */
const TOKEN = /^[A-Za-z0-9._-]{1,2048}$/;

/**
 * The draft behind a preview link. Never cached: it is private, and it changes with every save. The token goes
 * in the Authorization header, never in the address the API sees.
 */
export async function loadPreview(token: string | null | undefined): Promise<PreviewResult> {
  if (!token || !TOKEN.test(token)) return { state: "ended" };
  try {
    const out = await apiGet("/v1/preview", previewSchema, { Authorization: `Preview ${token}` });
    return { state: "ready", ...out };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 410)) return { state: "ended" };
    return { state: "unavailable" };
  }
}
