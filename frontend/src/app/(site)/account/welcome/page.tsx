import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { MarkdownLine } from "@/components/shared/markdown";
import { DetailsForm } from "@/features/account/details-form";
import { hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { safeNext } from "@/lib/api/account";
import { loadAccount } from "@/lib/api/account-load";

export const metadata: Metadata = { title: "Welcome", robots: { index: false, follow: false }, openGraph: null, twitter: null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * The short welcome after the first sign in: the name from Google, which can be changed, and the unticked batch
 * emails box. Continue goes back to the page the shopper came from.
 */
export default async function WelcomePage({ searchParams }: PageProps<"/account/welcome">) {
  const raw = safeNext(one((await searchParams).next));
  // Never back into the welcome itself.
  const next = raw.startsWith("/account/welcome") ? "/" : raw;
  const here = `/account/welcome${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;
  if (!(await hasSessionCookie())) redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  const account = await loadAccount();
  if (account.state === "signed_out") redirect(`/auth/ended?next=${encodeURIComponent(here)}`);
  // When the store cannot answer, the welcome is skipped: the account page has the same choices.
  if (account.state === "unavailable") redirect(next);

  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-16 md:py-24">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-4 text-center">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{ACCOUNT_WORDS.welcomeTitle}</h1>
          <p className="text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.welcomeLine} />
          </p>
        </div>
        <DetailsForm name={account.me.name} batchEmails={account.me.batch_emails} mode={{ kind: "welcome", next }} />
      </div>
    </section>
  );
}
