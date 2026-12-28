/**
 * The Notify me words shown when Mission Control has published none. Kept in a plain file, not a client one, so the
 * server can read them too: a value exported from a client file is not readable on the server.
 */
export const NOTIFY_DEFAULTS = {
  button: "Tell me when it opens",
  line: "We use this only to tell you when it opens. Nothing else, and we remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
  done: "You are on the list. We will tell you when it opens.",
  /** A sold out size of a piece that is ready to ship (G3): the same three, about its return. */
  size_button: "Tell me when it is back",
  size_line: "We use this only to tell you when it is back. Nothing else, and we remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
  size_done: "You are on the list. We will tell you when it is back.",
} as const;

/** The signup section's own words when Mission Control leaves them empty: it is about every new batch, not one piece. */
export const SIGNUP_DEFAULTS = {
  button: "Notify me",
  line: "We use this only to tell you when a new batch opens. Nothing else, and we remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
  /** The line when the signup also asks for offers: "nothing else" would read against the box beside it. */
  lineWithOffers: "We use this to tell you when a new batch opens, and about offers only if you tick the box. We remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
  /** The offers box (step 15g): its words when Mission Control leaves them empty, and the line under it. */
  offers: "Also send me offers and news",
  offersHint: "Now and then, never more than one a day. Every email has a link to stop them.",
} as const;

export type NotifyWords = Record<keyof typeof NOTIFY_DEFAULTS, string>;
