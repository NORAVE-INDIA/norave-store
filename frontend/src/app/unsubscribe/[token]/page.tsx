import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { RetryButton } from "@/components/layout/retry-button";
import { siteStyleCSS } from "@/components/layout/site-frame";
import { StatusPage } from "@/components/layout/status-page";
import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { UnsubscribeForm } from "@/features/unsubscribe/unsubscribe-form";
import { ApiError, apiGet } from "@/lib/api/client";
import { loadSite } from "@/lib/api/site";
import { channelLine, UNSUB_TOKEN, unsubSchema, UNSUBSCRIBE_WORDS } from "@/lib/unsubscribe";
import { ButtonIcon } from "@/components/shared/button-icon";

// The link's token is in the address, so it is never indexed and never passed on to another site.
export const metadata: Metadata = { title: "Your emails", robots: { index: false, follow: false }, referrer: "no-referrer", openGraph: null, twitter: null };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * Where an email's Unsubscribe link lands. Opening it changes nothing (mail scanners open links on their own); the
 * one button does. It stands outside the store frame, so it works while the store is closed and in either design.
 */
export default function UnsubscribeRoute(props: Props) {
  return (
    <Suspense fallback={<UnsubscribeSkeleton />}>
      <Unsubscribe {...props} />
    </Suspense>
  );
}

async function Unsubscribe({ params, searchParams }: Props) {
  // Every visit asks the store fresh, so a link used in another tab never shows the button again.
  await connection();
  const { token } = await params;
  const failed = (await searchParams).failed === "1";
  const site = await loadSite();
  const ready = site.state === "ready" ? site.site : null;
  const words = ready?.unsubscribe ?? UNSUBSCRIBE_WORDS;
  const brand = ready?.brand.name;
  const style = ready ? siteStyleCSS(ready) : null;
  const back = (
    <Link href="/" className={`${OUTLINE_BUTTON} w-auto px-8`}>
      <ButtonIcon label={words.back} />
      {words.back}
    </Link>
  );

  let info: { channel: string; done: boolean } | "unknown" | "down" = "unknown";
  if (UNSUB_TOKEN.test(token)) {
    try {
      info = await apiGet(`/v1/unsubscribe/${token}`, unsubSchema);
    } catch (e) {
      info = e instanceof ApiError && e.status === 404 ? "unknown" : "down";
    }
  }

  const page =
    info === "unknown" ? (
      <StatusPage brand={brand} eyebrow={words.label} title={words.unknown_title} body={words.unknown_line} action={back} />
    ) : info === "down" ? (
      <StatusPage brand={brand} eyebrow={words.label} title="This page could not load." body="Please try again in a moment." action={<RetryButton />} />
    ) : info.done ? (
      <StatusPage brand={brand} eyebrow={words.label} title={words.done_title} body={words.done_line} action={back} />
    ) : (
      <StatusPage
        brand={brand}
        eyebrow={words.label}
        title={words.ask_title}
        body={`${channelLine(words, info.channel)} ${words.keep}`}
        action={
          <div className="flex flex-col items-center gap-6">
            {failed ? (
              <p role="alert" className="border-l-2 border-foreground py-1 pl-4 text-left text-sm text-foreground">
                {words.failed}
              </p>
            ) : null}
            <UnsubscribeForm token={token} label={words.button} />
          </div>
        }
      />
    );
  return (
    <>
      {style ? <style>{style}</style> : null}
      {page}
    </>
  );
}

/** The page while it loads: the lockup, the label, the title, two lines and the button, where they will stand. */
function UnsubscribeSkeleton() {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="container-page flex flex-1 flex-col items-center justify-center py-20">
        <Skeleton className="mb-10 h-5 w-24 rounded-sm" />
        <Skeleton className="mb-6 h-3 w-20 rounded-sm" />
        <Skeleton className="h-12 w-72 max-w-full rounded-sm" />
        <Skeleton className="mt-16 h-4 w-80 max-w-full rounded-sm" />
        <Skeleton className="mt-3 h-4 w-56 max-w-full rounded-sm" />
        <Skeleton className="mt-10 h-12 w-56 rounded-sm" />
      </div>
    </main>
  );
}
