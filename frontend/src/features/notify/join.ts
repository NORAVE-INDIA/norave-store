import { z } from "zod";

import { HONEYPOT } from "@/lib/analytics/ids-people";
import { settle } from "@/lib/analytics/track";

/**
 * The list a shopper joins: a product or a collection by its address word, a sold out size by its id (variant), or a
 * signup for every new batch by the page's.
 */
export type ListRef = { kind: "product" | "collection" | "variant" | "signup"; slug: string };

/**
 * What a join ends in, as the page shows it. Every join reads the same: the answer never says whether the details
 * were on the list before. `contact` is the masked form of what was typed, and empty for one tap.
 */
export type JoinOutcome =
  | { ok: true; contact: string }
  /** One tap found no details to use (they ran out or were removed): the form opens. */
  | { ok: false; reason: "contact_needed" }
  /** The piece can be reserved or bought now: the page refreshes to show that. */
  | { ok: false; reason: "closed" }
  | { ok: false; reason: "invalid" | "failed"; message: string };

const okSchema = z.object({ joined: z.boolean(), contact: z.string().optional() });
const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), fields: z.record(z.string(), z.string()).optional() }),
});

const FAILED = "We could not save that just now. Please try again.";

/**
 * Joins a list through the store's own /api/notify. An empty contact is one tap: the server uses the token this
 * browser already holds. `words` is what the form showed and `boxWords` what the batch box said; both are kept with
 * the shopper's yes. `offersWords` is a signup's ticked offers box, "" when it was not ticked. Never throws.
 */
export async function joinList(
  list: ListRef,
  contact: string,
  website = "",
  batchEmails = false,
  words = "",
  boxWords = "",
  offersWords = "",
): Promise<JoinOutcome> {
  // The visit the shopper is on is saved first, so the join can be written into it.
  await settle();
  let res: Response;
  try {
    res = await fetch("/api/notify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        list,
        contact,
        [HONEYPOT]: website,
        words: words.slice(0, 1000),
        ...(batchEmails ? { batch_emails: true, box_words: boxWords.slice(0, 1000) } : {}),
        // A ticked offers box on a signup (step 15g), with its words.
        ...(offersWords ? { offers: true, offers_words: offersWords.slice(0, 1000) } : {}),
      }),
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, reason: "failed", message: FAILED };
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) {
    const done = okSchema.safeParse(body);
    return done.success ? { ok: true, contact: done.data.contact ?? "" } : { ok: false, reason: "failed", message: FAILED };
  }
  const err = errorSchema.safeParse(body);
  const code = err.success ? err.data.error.code : "";
  if (code === "CONTACT_NEEDED") return { ok: false, reason: "contact_needed" };
  if (code === "LIST_CLOSED") return { ok: false, reason: "closed" };
  if (code === "VALIDATION") return { ok: false, reason: "invalid", message: (err.success && err.data.error.fields?.contact) || "Enter a 10 digit mobile number, or an email." };
  if (res.status === 429) return { ok: false, reason: "failed", message: "Too many tries. Please wait a moment." };
  return { ok: false, reason: "failed", message: FAILED };
}
