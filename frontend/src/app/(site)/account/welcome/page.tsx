import type { Metadata } from "next";

import { MarkdownLine } from "@/components/shared/markdown";
import { DetailsForm } from "@/features/account/details-form";
import { loadWelcome } from "@/features/account/sign-in-body";
import { ACCOUNT_WORDS } from "@/lib/account-words";

export const metadata: Metadata = { title: "Welcome", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * The short welcome after the first sign in: the name from Google, which can be changed, and the unticked batch
 * emails box. Continue goes back to the page the shopper came from.
 */
export default async function WelcomePage({ searchParams }: PageProps<"/account/welcome">) {
  const { next, me } = await loadWelcome(searchParams);
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-16 md:py-24">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col gap-4 text-center">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{ACCOUNT_WORDS.welcomeTitle}</h1>
          <p className="text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.welcomeLine} />
          </p>
        </div>
        <DetailsForm name={me.name} batchEmails={me.batch_emails} mode={{ kind: "welcome", next }} />
      </div>
    </section>
  );
}
