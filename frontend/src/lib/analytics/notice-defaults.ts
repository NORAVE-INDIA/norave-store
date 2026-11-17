/**
 * The words shown when Mission Control has published none. Kept out of the notice's client file so the server can
 * read them too: a value exported from a client file is not readable on the server.
 */
export const NOTICE_DEFAULTS = {
  text: "We count visits to make this store better. Allow us to remember this device, or count today only.",
  allow: "Allow",
  day: "Only today",
} as const;
