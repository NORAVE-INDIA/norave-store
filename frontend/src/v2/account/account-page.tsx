import { ChevronRight, Heart, LifeBuoy, type LucideIcon, Package, RotateCcw, Settings, UserRound } from "lucide-react";
import Link from "next/link";

import { RetryButton } from "@/components/layout/retry-button";
import { LabelledBlock } from "@/components/shared/labelled-block";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { AccountData } from "@/features/account/account-data";
import { Avatar } from "@/features/account/avatar";
import { CodesSection, KeptCodes } from "@/features/account/codes-section";
import { DeleteAccount } from "@/features/account/delete-account";
import { DetailsForm } from "@/features/account/details-form";
import { ProfileSection } from "@/features/account/profile-section";
import { DevicesList } from "@/features/account/devices-list";
import { ListsSection } from "@/features/account/lists-section";
import { MessageChoices } from "@/features/account/message-choices";
import { PasswordSection } from "@/features/account/password-section";
import { SavedSection } from "@/features/account/saved-section";
import { SizesSection } from "@/features/account/sizes-section";
import { AddressBook } from "@/features/checkout/address-book";
import { JourneyCard } from "@/features/orders/journey-card";
import { PiecePhoto } from "@/features/orders/order-steps";
import { type OrderLine, onJourney, orderState } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import { formatPrice } from "@/lib/format/price";
import { hasPicture } from "@/lib/pictures";
import { cn } from "@/lib/utils";

import { LABEL, PILL } from "../look";
import { AccountTabs } from "./account-tabs";
import { ButtonIcon } from "@/components/shared/button-icon";

const TITLE = "font-luxe font-light text-[clamp(2.25rem,5vw,3.5rem)] leading-[1.02] text-foreground";
/** Each part of a tab as its own rounded card. */
const ROOM = "v2:rounded-card v2:border-t-0 v2:bg-card v2:p-6 v2:md:p-8";
/** How many earlier orders the Orders tab lists before All your orders. */
const EARLIER = 4;

/**
 * Your account in the new store (Phase 19g), design 5's Concierge: the shopper's name and day with us, then the
 * account as four tabs. Orders leads with the order on its way, three shortcuts and the orders before it; Details,
 * Saved and Settings hold every other part as its own card. Every part is the one today's page uses.
 */
export function V2Account({ data, now }: { data: AccountData; now: number }) {
  const { me, orders, book } = data;
  const lede = [me.name, data.since ? `with us since ${data.since}` : ""].filter(Boolean).join(", ");
  return (
    <section className="container-page flex-1 pt-6 pb-16 md:pt-10 md:pb-24">
      <header className="flex items-center gap-4 md:gap-5">
        <Avatar mark={data.mark} name={me.name || me.email} hasPhoto={hasPicture(me)} className="size-14 shrink-0 text-2xl md:size-16" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className={TITLE}>Your account</h1>
          {lede ? <p className="font-display text-base text-muted-foreground italic first-letter:uppercase">{lede}</p> : null}
        </div>
      </header>
      <div className="mt-8 md:mt-10">
        <AccountTabs
          tabs={[
            {
              value: "orders",
              label: "Orders",
              icon: <Package />,
              parts: ["orders"],
              content: (
                <div className="grid grid-cols-1 gap-4">
                  {data.kept.length ? (
                    // A code kept for them (9 Dec 2026) greets them on the tab they land on, as well as under Your codes.
                    <LabelledBlock id="kept" title="Kept for you" className={ROOM}>
                      <KeptCodes kept={data.kept} titled />
                    </LabelledBlock>
                  ) : null}
                  <OrdersRoom orders={orders} now={now} />
                </div>
              ),
            },
            {
              value: "details",
              label: "Details",
              icon: <UserRound />,
              parts: ["details", "profile", "addresses", "sizes"],
              content: (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <LabelledBlock id="details" title="Your details" className={ROOM}>
                    <div className="flex flex-col gap-1">
                      <p className="break-words text-base text-foreground">{me.email}</p>
                      <p className="text-sm text-muted-foreground">This is the email you sign in with and receive your codes at.</p>
                    </div>
                    <div className="mt-4">
                      <DetailsForm name={me.name} />
                    </div>
                  </LabelledBlock>
                  <LabelledBlock id="profile" title="Picture and about you" className={cn(ROOM, "lg:row-span-2")}>
                    <ProfileSection me={me} mark={data.mark} />
                  </LabelledBlock>
                  <LabelledBlock id="sizes" title="Your sizes" className={ROOM}>
                    <SizesSection initial={data.sizes} />
                  </LabelledBlock>
                  {book ? (
                    <LabelledBlock id="addresses" title="Addresses" className={cn(ROOM, "lg:col-span-2")}>
                      <AddressBook initial={book} />
                    </LabelledBlock>
                  ) : null}
                </div>
              ),
            },
            {
              value: "saved",
              label: "Saved",
              icon: <Heart />,
              parts: ["saved", "lists", "codes"],
              content: (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <LabelledBlock id="saved" title="Saved pieces" className={cn(ROOM, "lg:col-span-2")}>
                    <SavedSection />
                  </LabelledBlock>
                  <LabelledBlock id="lists" title="Lists you are on" className={ROOM}>
                    <ListsSection lists={data.lists} />
                  </LabelledBlock>
                  {orders ? (
                    // Your codes (Phase 7e3): read from the orders, so no other call is made.
                    <LabelledBlock id="codes" title="Your codes" className={ROOM}>
                      <CodesSection orders={orders} kept={data.kept} />
                    </LabelledBlock>
                  ) : null}
                </div>
              ),
            },
            {
              value: "settings",
              label: "Settings",
              icon: <Settings />,
              parts: ["messages", "password", "devices", "delete"],
              content: (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <LabelledBlock id="messages" title="Message choices" className={ROOM}>
                    <MessageChoices batchEmails={me.batch_emails} offersEmails={me.offers_emails} reviewEmails={me.review_emails} />
                  </LabelledBlock>
                  <LabelledBlock id="password" title="Password" className={ROOM}>
                    <PasswordSection email={me.email} hasPassword={me.has_password} canSet={me.can_set_password} />
                  </LabelledBlock>
                  <LabelledBlock id="devices" title="Signed in on" className={ROOM}>
                    <DevicesList devices={data.devices} />
                  </LabelledBlock>
                  <LabelledBlock id="delete" title="Delete my account" className={ROOM}>
                    <DeleteAccount email={me.email} />
                  </LabelledBlock>
                </div>
              ),
            },
          ]}
        />
      </div>
    </section>
  );
}

/**
 * The Orders tab: the order on its way as the large card, three shortcuts (all orders, Buy again and help for the
 * latest order), then the orders before it, each opening its own page.
 */
function OrdersRoom({ orders, now }: { orders: OrderLine[] | null; now: number }) {
  if (orders === null) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-card bg-card p-6 md:p-8">
        <p className="text-base text-foreground">Your orders could not load. Please try again in a moment.</p>
        <RetryButton />
      </div>
    );
  }
  const [latest] = orders;
  if (!latest) {
    return (
      <div id="orders" className="flex flex-col items-start gap-5 rounded-card bg-card p-6 md:p-8">
        <p className={cn(LABEL, "text-muted-foreground")}>Your orders</p>
        <p className="font-luxe text-2xl text-foreground">No orders yet.</p>
        <Link href="/" className={PILL}>
          <ButtonIcon label="Explore the store" />
          Explore the store
        </Link>
      </div>
    );
  }
  const lead = orders.find((o) => onJourney(o, now));
  const earlier = orders.filter((o) => o !== lead).slice(0, EARLIER);
  return (
    <div id="orders" className="flex scroll-mt-32 flex-col gap-4">
      {lead ? <JourneyCard order={lead} now={now} lead /> : null}
      <nav aria-label="Order shortcuts" className="grid gap-3 sm:grid-cols-3">
        <Shortcut href="/account/orders" icon={Package} label="All your orders" note={orders.length === 1 ? "1 order" : `${orders.length} orders`} />
        <Shortcut href={`/orders/${latest.number}#buy-again`} icon={RotateCcw} label="Buy again" note={`From ${latest.number}`} />
        <Shortcut href={`/orders/${latest.number}#help`} icon={LifeBuoy} label="Get help" note={`With ${latest.number}`} />
      </nav>
      {earlier.length > 0 ? (
        <LabelledBlock id="earlier" title={lead ? "Earlier orders" : "Your orders"} className={ROOM}>
          <ul className="flex list-none flex-col divide-y divide-border">
            {earlier.map((o) => (
              <li key={o.number}>
                <OrderRow order={o} />
              </li>
            ))}
          </ul>
          {orders.length > earlier.length + (lead ? 1 : 0) ? (
            <Link href="/account/orders" className={cn(TEXT_BUTTON, "mt-2 self-start")}>
              <ButtonIcon label="All your orders" />
              All your orders ({orders.length})
            </Link>
          ) : null}
        </LabelledBlock>
      ) : null}
    </div>
  );
}

/** One of the Orders tab's three shortcuts: a card with its icon, its words and where it leads. */
function Shortcut({ href, icon: Icon, label, note }: { href: string; icon: LucideIcon; label: string; note: string }) {
  return (
    <Link
      href={href}
      className="group flex min-h-16 items-center gap-4 rounded-inner bg-card px-5 py-4 outline-none transition-transform duration-120 ease-snap active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-foreground" strokeWidth={1.5} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base text-foreground">{label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{note}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-120 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}

/** An earlier order as one row: its first photo, number and day, its total and state, opening the order's page. */
function OrderRow({ order: o }: { order: OrderLine }) {
  const first = o.items[0];
  const gone = o.status === "cancelled" || o.status === "refunded" || o.refund !== "";
  return (
    <Link href={`/orders/${o.number}`} className="group flex items-center gap-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <PiecePhoto image={first?.image ?? null} name={first?.name ?? o.number} sizes="56px" faded={gone} className="w-14 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-base text-foreground">{first?.name ?? o.number}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {o.number} · {formatInstantDay(o.placed_at)}
          {o.test ? " · Test order" : ""}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
        <span className="text-base text-foreground tabular-nums">{formatPrice(o.total_paise)}</span>
        <span className="text-sm text-muted-foreground">{orderState(o.status, o.refund, o.cancel_requested_at !== null)}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-120 group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </Link>
  );
}

/** Your account while it loads: the name, the four tabs, the order card and the shortcuts. */
export function V2AccountSkeleton() {
  return (
    <section aria-hidden className="container-page flex-1 pt-6 pb-16 md:pt-10 md:pb-24">
      <div className="flex items-center gap-4 md:gap-5">
        <Skeleton className="size-14 shrink-0 rounded-full md:size-16" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10 w-60 max-w-full rounded-sm" />
          <Skeleton className="h-4 w-48 rounded-sm" />
        </div>
      </div>
      <div className="mt-8 flex gap-1 md:mt-10">
        {["w-20", "w-20", "w-18", "w-22"].map((w, i) => (
          <Skeleton key={i} className={cn("h-11 rounded-full", w)} />
        ))}
      </div>
      <div className="mt-6 grid gap-6 rounded-card bg-card p-5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:p-8 md:mt-8 md:grid-cols-[12rem_minmax(0,1fr)]">
        <Skeleton className="aspect-[4/5] w-32 rounded-inner sm:w-full" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-3 w-40 rounded-sm" />
          <Skeleton className="h-9 w-72 max-w-full rounded-sm" />
          <Skeleton className="h-4 w-56 max-w-full rounded-sm" />
          <Skeleton className="mt-4 h-px w-full" />
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-16 items-center gap-4 rounded-inner bg-card px-5 py-4">
            <Skeleton className="size-5 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className={cn("h-4 rounded-sm", skeletonWidth(i * 2))} />
              <Skeleton className={cn("h-3 rounded-sm", skeletonWidth(i * 2 + 1))} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
