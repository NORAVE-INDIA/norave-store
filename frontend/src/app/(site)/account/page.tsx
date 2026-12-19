import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { LabelledBlock } from "@/components/shared/labelled-block";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { loadAccountData } from "@/features/account/account-data";
import { Avatar } from "@/features/account/avatar";
import { DeleteAccount } from "@/features/account/delete-account";
import { DetailsForm } from "@/features/account/details-form";
import { ProfileSection } from "@/features/account/profile-section";
import { DevicesList } from "@/features/account/devices-list";
import { CodesSection } from "@/features/account/codes-section";
import { ListsSection } from "@/features/account/lists-section";
import { MessageChoices } from "@/features/account/message-choices";
import { PasswordSection } from "@/features/account/password-section";
import { SavedSection } from "@/features/account/saved-section";
import { SizesSection } from "@/features/account/sizes-section";
import { AddressBook } from "@/features/checkout/address-book";
import { orderState, orderTotalWords } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { hasPicture } from "@/lib/pictures";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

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
  const data = await loadAccountData();
  if (!data) {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">Your account could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const { me, mark, since, devices, lists, sizes, orders, book, kept } = data;

  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <div className="flex items-center gap-5">
        <Avatar mark={mark} name={me.name || me.email} hasPhoto={hasPicture(me)} className="size-14 shrink-0 text-2xl md:size-16" />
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
            <DetailsForm name={me.name} />
          </div>
        </LabelledBlock>
        <LabelledBlock id="profile" title="Picture and about you">
          <ProfileSection me={me} mark={mark} />
        </LabelledBlock>
        <LabelledBlock id="messages" title="Message choices">
          <MessageChoices batchEmails={me.batch_emails} offersEmails={me.offers_emails} reviewEmails={me.review_emails} />
        </LabelledBlock>
        {orders ? (
          <LabelledBlock id="orders" title="Your orders">
            {orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">No orders yet.</p>
            ) : (
              <ul className="flex list-none flex-col divide-y divide-border">
                {orders.slice(0, 3).map((o) => (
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
                        <span className="tabular-nums text-foreground">{orderTotalWords(o)}</span>
                        <span className="text-sm text-muted-foreground">{orderState(o.status, o.refund, o.cancel_requested_at !== null)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {orders.length > 0 ? (
              <Link href="/account/orders" className={cn(TEXT_BUTTON, "mt-2")}>
                <ButtonIcon label={orders.length > 3 ? `All your orders (${orders.length})` : "All your orders"} />
                {orders.length > 3 ? `All your orders (${orders.length})` : "All your orders"}
              </Link>
            ) : null}
          </LabelledBlock>
        ) : null}
        {orders ? (
          // Your codes (Phase 7e3): read from the orders above, so no other call is made.
          <LabelledBlock id="codes" title="Your codes">
            <CodesSection orders={orders} kept={kept} />
          </LabelledBlock>
        ) : null}
        {book ? (
          <LabelledBlock id="addresses" title="Addresses">
            <AddressBook initial={book} />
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
