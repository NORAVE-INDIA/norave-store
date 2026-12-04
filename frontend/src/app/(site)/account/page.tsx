import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { RetryButton } from "@/components/layout/retry-button";
import { LabelledBlock } from "@/components/shared/labelled-block";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { Avatar } from "@/features/account/avatar";
import { DeleteAccount } from "@/features/account/delete-account";
import { DetailsForm } from "@/features/account/details-form";
import { type DeviceLine, DevicesList } from "@/features/account/devices-list";
import { CodesSection } from "@/features/account/codes-section";
import { type ListLine, ListsSection } from "@/features/account/lists-section";
import { MessageChoices } from "@/features/account/message-choices";
import { PasswordSection } from "@/features/account/password-section";
import { SavedSection } from "@/features/account/saved-section";
import { SizesSection } from "@/features/account/sizes-section";
import { AddressBook } from "@/features/checkout/address-book";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_MARK, MARK, sizesSchema } from "@/lib/api/account";
import { loadAccount } from "@/lib/api/account-load";
import { addressListSchema, orderLineSchema, orderState } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * Your account: the photo, the name, the message choices, the lists you are on, the password, the devices
 * signed in, and Delete my account. Read fresh on every visit and never kept by any cache, so no other shopper ever
 * sees it. Your orders and Addresses came with checkout (S9a); either part is left out if it cannot be read.
 */
export default function AccountPage() {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <AccountBody />
    </Suspense>
  );
}

/** Your account while it loads: the photo and title, then the parts under their hairlines. */
function AccountSkeleton() {
  return (
    <section aria-hidden className="container-page flex-1 py-16 md:py-24">
      <div className="flex items-center gap-5">
        <Skeleton className="size-14 shrink-0 rounded-full md:size-16" />
        <Skeleton className="h-10 w-64 max-w-full rounded-sm" />
      </div>
      <div className="mt-10 grid max-w-2xl gap-14 md:mt-14">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="grid gap-3 border-t border-border pt-6">
            <Skeleton className="h-3 w-28 rounded-sm" />
            <Skeleton className={cn("h-5 rounded-sm", skeletonWidth(i * 2))} />
            <Skeleton className={cn("h-4 rounded-sm", skeletonWidth(i * 2 + 1))} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** The account, read fresh on every visit. */
async function AccountBody() {
  if (!(await hasSessionCookie())) redirect("/sign-in?next=%2Faccount");
  const [account, ordersRes, addressesRes, sizesRes] = await Promise.all([
    loadAccount(),
    callAccount("GET", "/v1/orders"),
    callAccount("GET", "/v1/addresses"),
    callAccount("GET", "/v1/account/sizes"),
  ]);
  if (account.state === "signed_out") redirect("/auth/ended?next=%2Faccount");
  if (account.state === "unavailable") {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">Your account could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const { me } = account;
  const markValue = (await cookies()).get(ACCOUNT_MARK)?.value ?? "";
  const mark = MARK.test(markValue) ? markValue : "";
  // This device first, then the most recently used.
  const devices: DeviceLine[] = [...account.devices]
    .sort((a, b) => Number(b.current) - Number(a.current) || Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at))
    .map((d) => ({ id: d.id, name: d.name, since: formatInstantDay(d.signed_in_at), lastUsed: formatInstantDay(d.last_seen_at), current: d.current }));
  const orders = ordersRes.ok ? z.object({ orders: z.array(orderLineSchema) }).safeParse(ordersRes.body) : null;
  const book = addressesRes.ok ? addressListSchema.safeParse(addressesRes.body) : null;
  const sizes = sizesRes.ok ? (sizesSchema.safeParse(sizesRes.body).data ?? null) : null;
  const since = me.signed_up_at ? formatInstantDay(me.signed_up_at) : "";
  const lists: ListLine[] | null =
    account.lists?.map((l) => ({
      id: l.id,
      href: l.slug ? `/${l.kind === "collection" ? "collections" : "products"}/${l.slug}` : null,
      name: l.name,
      joined: formatInstantDay(l.joined_at),
    })) ?? null;

  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <div className="flex items-center gap-5">
        <Avatar mark={mark} name={me.name || me.email} hasPhoto={me.photo !== ""} className="size-14 shrink-0 text-2xl md:size-16" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Your account</h1>
          {since ? <p className="text-sm text-muted-foreground">With us since {since}</p> : null}
        </div>
      </div>
      <div className="mt-10 grid max-w-2xl gap-14 md:mt-14">
        <LabelledBlock id="details" title="Your details">
          <div className="flex flex-col gap-1">
            <p className="break-words text-base text-foreground">{me.email}</p>
            <p className="text-sm text-muted-foreground">This is the email you sign in with and receive your codes at.</p>
          </div>
          <div className="mt-4">
            <DetailsForm name={me.name} batchEmails={me.batch_emails} mode={{ kind: "account" }} />
          </div>
        </LabelledBlock>
        <LabelledBlock id="messages" title="Message choices">
          <MessageChoices batchEmails={me.batch_emails} offersEmails={me.offers_emails} />
        </LabelledBlock>
        {orders?.success ? (
          <LabelledBlock id="orders" title="Your orders">
            {orders.data.orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">No orders yet.</p>
            ) : (
              <ul className="flex list-none flex-col divide-y divide-border">
                {orders.data.orders.slice(0, 3).map((o) => (
                  <li key={o.number}>
                    <Link href={`/orders/${o.number}`} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4 transition-opacity duration-(--duration-base) hover:opacity-70">
                      <span className="flex flex-col gap-1">
                        <span className="text-base text-foreground">{o.number}</span>
                        <span className="text-sm text-muted-foreground">
                          {formatInstantDay(o.placed_at)} · {o.pieces === 1 ? "1 piece" : `${o.pieces} pieces`}
                          {o.test ? " · Test order" : ""}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1 text-right">
                        <span className="tabular-nums text-foreground">{formatPrice(o.total_paise)}</span>
                        <span className="text-sm text-muted-foreground">{orderState(o.status, o.refund, o.cancel_requested_at !== null)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {orders.data.orders.length > 0 ? (
              <Link href="/account/orders" className={cn(TEXT_BUTTON, "mt-2")}>
                {orders.data.orders.length > 3 ? `All your orders (${orders.data.orders.length})` : "All your orders"}
              </Link>
            ) : null}
          </LabelledBlock>
        ) : null}
        {orders?.success ? (
          // Your codes (Phase 7e3): read from the orders above, so no other call is made.
          <LabelledBlock id="codes" title="Your codes">
            <CodesSection orders={orders.data.orders} />
          </LabelledBlock>
        ) : null}
        {book?.success ? (
          <LabelledBlock id="addresses" title="Addresses">
            <AddressBook initial={book.data} />
          </LabelledBlock>
        ) : null}
        <LabelledBlock id="saved" title="Saved pieces">
          <SavedSection />
        </LabelledBlock>
        <LabelledBlock id="sizes" title="Your sizes">
          <SizesSection initial={sizes} />
        </LabelledBlock>
        <LabelledBlock id="lists" title="Lists you are on">
          <ListsSection lists={lists} />
        </LabelledBlock>
        <LabelledBlock id="password" title="Password">
          <PasswordSection email={me.email} hasPassword={me.has_password} canSet={me.can_set_password} />
        </LabelledBlock>
        <LabelledBlock id="devices" title="Signed in on">
          <DevicesList devices={devices} />
        </LabelledBlock>
        <LabelledBlock id="delete" title="Delete my account">
          <DeleteAccount email={me.email} />
        </LabelledBlock>
      </div>
    </section>
  );
}
