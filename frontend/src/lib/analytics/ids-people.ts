/**
 * The two cookies of one tap joining (Notify me). Set only by the store's own route app/api/notify.
 */
export const PEOPLE_COOKIE = {
  /** The one tap token. HttpOnly: only the store's server reads it and passes it to the store API. */
  token: "nv_p",
  /** The value 1 while a token is kept, so the page knows one tap will work. It holds nothing else. */
  known: "nv_pk",
} as const;

/** The token the store API makes: 32 random bytes written in letters, digits, - and _. */
export const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;
