import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_MARK, MARK, type Shopper, type Sizes, sizesSchema } from "@/lib/api/account";
import { loadAccount } from "@/lib/api/account-load";
import { type AddressList, type OrderLine, addressListSchema, orderLineSchema } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";

import { type KeptCode, keptCodeSchema } from "./codes-section";
import type { DeviceLine } from "./devices-list";
import type { ListLine } from "./lists-section";

/** Everything Your account shows. A part that could not be read is null, and the page leaves it out. */
export type AccountData = {
  me: Shopper;
  mark: string;
  since: string;
  devices: DeviceLine[];
  lists: ListLine[] | null;
  orders: OrderLine[] | null;
  /** Codes kept for this shopper alone; empty when there are none or they could not be read. */
  kept: KeptCode[];
  book: AddressList | null;
  sizes: Sizes | null;
};

/**
 * Your account, read fresh on every visit for today's store and the new one alike. Sends a signed out shopper to sign
 * in, and an ended session to its page; null when the account itself could not be read.
 */
export async function loadAccountData(): Promise<AccountData | null> {
  if (!(await hasSessionCookie())) redirect("/sign-in?next=%2Faccount");
  const [account, ordersRes, addressesRes, sizesRes, keptRes] = await Promise.all([
    loadAccount(),
    callAccount("GET", "/v1/orders"),
    callAccount("GET", "/v1/addresses"),
    callAccount("GET", "/v1/account/sizes"),
    callAccount("GET", "/v1/account/codes"),
  ]);
  if (account.state === "signed_out") redirect("/auth/ended?next=%2Faccount");
  if (account.state === "unavailable") return null;
  const { me } = account;
  const markValue = (await cookies()).get(ACCOUNT_MARK)?.value ?? "";
  // This device first, then the most recently used.
  const devices: DeviceLine[] = [...account.devices]
    .sort((a, b) => Number(b.current) - Number(a.current) || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at))
    .map((d) => ({ id: d.id, name: d.name, since: formatInstantDay(d.signed_in_at), lastUsed: formatInstantDay(d.last_seen_at), current: d.current }));
  const orders = ordersRes.ok ? z.object({ orders: z.array(orderLineSchema) }).safeParse(ordersRes.body) : null;
  const book = addressesRes.ok ? addressListSchema.safeParse(addressesRes.body) : null;
  return {
    me,
    mark: MARK.test(markValue) ? markValue : "",
    since: me.signed_up_at ? formatInstantDay(me.signed_up_at) : "",
    devices,
    lists:
      account.lists?.map((l) => ({
        id: l.id,
        href: l.slug ? `/${l.kind === "collection" ? "collections" : "products"}/${l.slug}` : null,
        name: l.name,
        joined: formatInstantDay(l.joined_at),
      })) ?? null,
    orders: orders?.success ? orders.data.orders : null,
    kept: keptRes.ok ? (z.object({ codes: z.array(keptCodeSchema) }).safeParse(keptRes.body).data?.codes ?? []) : [],
    book: book?.success ? book.data : null,
    sizes: sizesRes.ok ? (sizesSchema.safeParse(sizesRes.body).data ?? null) : null,
  };
}
