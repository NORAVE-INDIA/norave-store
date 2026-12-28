import { z } from "zod";

/** An unsubscribe link's token: 32 random bytes in base64url, the shape the store API accepts. */
export const UNSUB_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** What the store API says a link is for: the emails it stops, and whether it already did. */
export const unsubSchema = z.object({ channel: z.string(), done: z.boolean() });

/**
 * The unsubscribe page's words when Mission Control has published none. A plain file, not a client one, so the
 * server reads them too. Per email kind: offers (news and offers), new_batches (a new batch opens), list (one piece),
 * reviews (a review request, 8d), birthday (the birthday note, G3).
 */
export const UNSUBSCRIBE_WORDS = {
  label: "Your emails",
  ask_title: "Stop these emails?",
  offers: "You will no longer get news and offers by email.",
  new_batches: "You will no longer get an email when a new batch opens.",
  list: "You will no longer get emails about this piece.",
  reviews: "You will no longer get an email asking you to review what you bought.",
  birthday: "You will no longer get a note on your birthday, and we take the birthday off your account.",
  other: "You will no longer get these emails.",
  keep: "Emails about your orders still come as usual.",
  button: "Unsubscribe",
  failed: "That did not go through. Please try again.",
  done_title: "You are unsubscribed.",
  done_line: "No more of these emails will come. Emails about your orders still do.",
  unknown_title: "This link is not one we know.",
  unknown_line: "It may have been cut short. Open the Unsubscribe link in the email again.",
  back: "Back to the store",
} as const;

export type UnsubscribeWords = Record<keyof typeof UNSUBSCRIBE_WORDS, string>;

/** The line for the kind of email a link stops; an unknown kind gets the plain one. */
export function channelLine(words: UnsubscribeWords, channel: string): string {
  return channel === "offers" || channel === "new_batches" || channel === "list" || channel === "reviews" || channel === "birthday" ? words[channel] : words.other;
}
