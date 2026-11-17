import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { callAccount } from "@/lib/account-server";
import { apiGet } from "@/lib/api/client";

import { type Device, devicesSchema, type Shopper, shopperSchema } from "./account";

/**
 * Whether sign in works now (Mission Control has Google's keys). Kept for a minute, like the site answer, so pages
 * stay fast; it holds nothing about any shopper. Off when the store API cannot be reached.
 */
export async function loadSignInOn(): Promise<boolean> {
  "use cache";
  cacheTag("account-status");
  try {
    const status = await apiGet("/v1/account/status", z.object({ enabled: z.boolean() }));
    cacheLife({ stale: 60, revalidate: 60, expire: 3600 });
    return status.enabled;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return false;
  }
}

/** The account behind this browser, never cached: ready, signed out (the session ended), or the store could not answer. */
export type AccountLoad = { state: "ready"; me: Shopper; devices: Device[] } | { state: "signed_out" } | { state: "unavailable" };

/** The signed in shopper and their devices. */
export async function loadAccount(): Promise<AccountLoad> {
  const me = await callAccount("GET", "/v1/account/me");
  if (!me.ok) return me.status === 401 ? { state: "signed_out" } : { state: "unavailable" };
  const parsed = shopperSchema.safeParse(me.body);
  if (!parsed.success) return { state: "unavailable" };
  const list = await callAccount("GET", "/v1/account/devices");
  const devices = list.ok ? devicesSchema.safeParse(list.body) : null;
  return { state: "ready", me: parsed.data, devices: devices?.success ? devices.data.devices : [] };
}
