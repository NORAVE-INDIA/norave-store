import { cacheLife, cacheTag } from "next/cache";
import { callAccount } from "@/lib/account-server";
import { apiGet } from "@/lib/api/client";

import { type Device, devicesSchema, type ListJoin, listsSchema, NO_WAYS, type Shopper, shopperSchema, type SignInWays, signInWaysSchema } from "./account";

/**
 * Which ways in work now: Google (Mission Control has its keys) and email codes (a way to send email is set up).
 * Kept for a minute, like the site answer, so pages stay fast; it holds nothing about any shopper. All off when the
 * store API cannot be reached.
 */
export async function loadSignInWays(): Promise<SignInWays> {
  "use cache";
  cacheTag("account-status");
  try {
    const ways = await apiGet("/v1/account/status", signInWaysSchema);
    cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
    return ways;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return NO_WAYS;
  }
}

/** Whether any way in works now, for the header's Sign in. */
export async function loadSignInOn(): Promise<boolean> {
  return (await loadSignInWays()).enabled;
}

/** The account behind this browser, never cached: ready, signed out (the session ended), or the store could not answer. */
/** lists is null when the lists could not be read just now (the page says so instead of "none"). */
export type AccountLoad = { state: "ready"; me: Shopper; devices: Device[]; lists: ListJoin[] | null } | { state: "signed_out" } | { state: "unavailable" };

/** The signed in shopper, their devices and their Notify me lists. */
export async function loadAccount(): Promise<AccountLoad> {
  const me = await callAccount("GET", "/v1/account/me");
  if (!me.ok) return me.status === 401 ? { state: "signed_out" } : { state: "unavailable" };
  const parsed = shopperSchema.safeParse(me.body);
  if (!parsed.success) return { state: "unavailable" };
  const [list, joined] = await Promise.all([callAccount("GET", "/v1/account/devices"), callAccount("GET", "/v1/account/lists")]);
  const devices = list.ok ? devicesSchema.safeParse(list.body) : null;
  const lists = joined.ok ? listsSchema.safeParse(joined.body) : null;
  return { state: "ready", me: parsed.data, devices: devices?.success ? devices.data.devices : [], lists: lists?.success ? lists.data.lists : null };
}
