import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { RetryButton } from "@/components/layout/retry-button";
import { LabelledBlock } from "@/components/shared/labelled-block";
import { Avatar } from "@/features/account/avatar";
import { DeleteAccount } from "@/features/account/delete-account";
import { DetailsForm } from "@/features/account/details-form";
import { type DeviceLine, DevicesList } from "@/features/account/devices-list";
import { type ListLine, ListsSection } from "@/features/account/lists-section";
import { PasswordSection } from "@/features/account/password-section";
import { hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_MARK, MARK } from "@/lib/api/account";
import { loadAccount } from "@/lib/api/account-load";
import { formatInstantDay } from "@/lib/format/date";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * Your account: the photo, the name and the batch emails choice, the lists you are on, the password, the devices
 * signed in, and Delete my account. Read fresh on every visit and never kept by any cache, so no other shopper ever
 * sees it. (Orders and addresses arrive with S9a and S10a1; until then there is no empty box for them.)
 */
export default async function AccountPage() {
  if (!(await hasSessionCookie())) redirect("/sign-in?next=%2Faccount");
  const account = await loadAccount();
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
