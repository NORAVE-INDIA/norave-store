import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { loadAccountData } from "@/features/account/account-data";
import { V2Account, V2AccountSkeleton } from "@/v2/account/account-page";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** Your account in the new store (Phase 19g): the account as tabs, Orders first. Read fresh on every visit. */
export default function AccountPage() {
  return (
    <Suspense fallback={<V2AccountSkeleton />}>
      <AccountBody />
    </Suspense>
  );
}

/** The account and the moment it was read, which decides the order still on its way. */
async function readAccount() {
  const data = await loadAccountData();
  // The moment is this request's, never one fixed while the page was prerendered.
  await connection();
  return { data, now: Date.now() };
}

async function AccountBody() {
  const { data, now } = await readAccount();
  if (!data) {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-display text-4xl text-foreground">Your account could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  return <V2Account data={data} now={now} />;
}
