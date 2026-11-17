/**
 * The Notify me words shown when Mission Control has published none. Kept in a plain file, not a client one, so the
 * server can read them too: a value exported from a client file is not readable on the server.
 */
export const NOTIFY_DEFAULTS = {
  button: "Tell me when it opens",
  line: "We use this only to tell you when it opens. Nothing else, and we remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
  done: "You are on the list. We will tell you when it opens.",
} as const;

export type NotifyWords = { button: string; line: string; done: string };
