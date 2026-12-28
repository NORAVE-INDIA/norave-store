import { z } from "zod";

import { cardSchema } from "./products";

/**
 * Shopper accounts (S8b): the cookies and the shapes of the store API's account answers. Safe for the page: the
 * session token itself is only ever read and set by the store's own routes (lib/account-server.ts).
 */

/** The session token, in an HttpOnly cookie only the store's own routes read. */
export const ACCOUNT_COOKIE = "nv_a";
/**
 * A mark the page can read: this browser is signed in, so the header shows the account. It holds a short random
 * value made at each sign in (never anything about the shopper), so the photo's address changes with every sign in
 * and a shared device never shows the last person's photo from its cache.
 */
export const ACCOUNT_MARK = "nv_ah";
export const MARK = /^[a-z0-9]{1,16}$/;
/** The secret of a sign in that went to Google, kept until Google sends the shopper back. */
export const FLOW_COOKIE = "nv_af";
/** The secret of a sign in code sent by email, kept until the shopper types the code. */
export const CODE_COOKIE = "nv_ac";
/** Where the code cookie is sent: only the store's own code route. */
export const CODE_COOKIE_PATH = "/api/account/email";
/** A session never lasts more than 90 days; the store ends it after 30 days without use. */
export const ACCOUNT_S = 90 * 24 * 60 * 60;
/** A sign in has 10 minutes to come back from Google. */
export const FLOW_S = 10 * 60;
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const shopperSchema = z.object({
  name: z.string(),
  email: z.string(),
  batch_emails: z.boolean(),
  offers_emails: z.boolean().default(false),
  // Review requests (Phase 8d): on until the shopper says no.
  review_emails: z.boolean().default(true),
  signed_up_at: z.string().nullable(),
  photo: z.string().default(""),
  has_password: z.boolean().default(false),
  can_set_password: z.boolean().default(false),
  // Onboarding (O1): no name yet, so the welcome comes first; and what the shopper told us beyond the name.
  needs_name: z.boolean().default(false),
  profile: z
    .object({
      birth_day: z.number().int().default(0),
      birth_month: z.number().int().default(0),
      age_range: z.string().default(""),
      gender: z.string().default(""),
      picture: z.string().default(""),
    })
    .default({ birth_day: 0, birth_month: 0, age_range: "", gender: "", picture: "" }),
});

/** The longest name the store keeps, the same as the store API. */
export const NAME_MAX = 80;

/** A name as the store keeps it: spaces joined. */
export function tidyName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** A name holds at least one letter, as the store API asks, so a dot or a dash is never a name. */
export function nameOk(name: string): boolean {
  return /\p{L}/u.test(name);
}

/** Which ways in are open: Google (its keys are saved) and email codes (a way to send email is set up). */
export const signInWaysSchema = z.object({ enabled: z.boolean(), google: z.boolean().default(false), email: z.boolean().default(false) });
export type SignInWays = z.infer<typeof signInWaysSchema>;
export const NO_WAYS: SignInWays = { enabled: false, google: false, email: false };

/** A sign in code is six digits. */
export const CODE = /^[0-9]{6}$/;

export const deviceSchema = z.object({
  id: z.string(),
  name: z.string(),
  signed_in_at: z.string(),
  last_seen_at: z.string(),
  current: z.boolean(),
});

export const devicesSchema = z.object({ devices: z.array(deviceSchema) });

/** One Notify me list the shopper is on. slug is "" when the piece or collection is no longer on the store. */
const listJoinSchema = z.object({
  id: z.string(),
  /** variant: a sold out size, whose slug is its piece's (G3). */
  kind: z.enum(["product", "collection", "variant"]),
  slug: z.string(),
  name: z.string(),
  joined_at: z.string(),
});
export const listsSchema = z.object({ lists: z.array(listJoinSchema) });

/** Your sizes (Phase 4, step 4b): the shopper's size per kind of chart, and the sizes each kind offers. */
export const sizesSchema = z.object({
  mine: z.record(z.string(), z.string()).catch({}).default({}),
  choices: z.record(z.string(), z.array(z.string())).catch({}).default({}),
});
export type Sizes = z.infer<typeof sizesSchema>;

/** Saved pieces (Phase 4, step 4c): the shopper's live saved pieces as cards, newest first. */
export const savedSchema = z.object({ pieces: z.array(cardSchema.extend({ saved_at: z.string() })).catch([]).default([]) });
export type SavedPiece = z.infer<typeof savedSchema>["pieces"][number];
export type ListJoin = z.infer<typeof listJoinSchema>;

export type Shopper = z.infer<typeof shopperSchema>;
export type Device = z.infer<typeof deviceSchema>;

/** Why a sign in did not finish, from the store API's refusal code, as the sign in page says it. */
export const SIGN_IN_PROBLEMS = {
  cancelled: "Sign in was cancelled. Nothing was changed.",
  expired: "That sign in took too long or was opened twice. Please try again.",
  google: "Google did not answer just now. Please try again.",
  unverified: "Google has not confirmed this email yet, so it cannot be used to sign in.",
  blocked: "This account cannot sign in. Please write to us from the contact page.",
  taken: "This email is already used by another Google account here. Please write to us from the contact page.",
  off: "Signing in is not open yet.",
  unknown: "Something went wrong on our side. Please try again.",
} as const;

export type SignInProblem = keyof typeof SIGN_IN_PROBLEMS;

/** The problem a refusal code stands for. */
export function problemOf(code: string): SignInProblem {
  switch (code) {
    case "SIGN_IN_EXPIRED":
      return "expired";
    case "GOOGLE_UNAVAILABLE":
      return "google";
    case "EMAIL_NOT_VERIFIED":
      return "unverified";
    case "SIGN_IN_BLOCKED":
      return "blocked";
    case "EMAIL_TAKEN":
      return "taken";
    case "SIGN_IN_OFF":
      return "off";
    default:
      return "unknown";
  }
}

/** A problem named in the sign in page's address, or none. */
export function readProblem(value: unknown): SignInProblem | null {
  return typeof value === "string" && value in SIGN_IN_PROBLEMS ? (value as SignInProblem) : null;
}

/**
 * The page to go back to after signing in: a path on this store only, never another site or the sign in routes.
 * The store API checks it again.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 300 || next[0] !== "/" || next.startsWith("//")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(next) || /%(2f|5c|0a|0d|00|09)/i.test(next)) return "/";
  if (/^\/(auth|api|sign-in)(\/|\?|$)/.test(next)) return "/";
  return next;
}

/**
 * Whether an address is Google's own sign in page, or in local development the stand-in Google on this computer.
 * The store only ever sends a shopper there, whatever the store API answered.
 */
export function isGoogle(url: string, production = process.env.NODE_ENV === "production"): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === "https:" && u.hostname === "accounts.google.com" && !u.username && !u.password) return true;
  return !production && u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
}

/** A Google profile photo address: https on googleusercontent.com only, as the store API checks it. Null otherwise. */
export function googlePhoto(raw: string): URL | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    const google = host === "googleusercontent.com" || host.endsWith(".googleusercontent.com");
    return u.protocol === "https:" && google && !u.username && !u.password && !u.port ? u : null;
  } catch {
    return null;
  }
}
