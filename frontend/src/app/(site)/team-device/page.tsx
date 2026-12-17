import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { V2_OUTLINE } from "@/components/shared/solid-button";
import { COOKIE } from "@/lib/analytics/ids";
import { ButtonIcon } from "@/components/shared/button-icon";

export const metadata: Metadata = { title: "This device", robots: { index: false, follow: false }, openGraph: null, twitter: null };

// The answer depends on this visit's link and cookie, so it never opens as an instant shell (Next asks pages like this to say so).
export const instant = false;

/** What the page says: the link failed, this device is left out, or it was opened here with no link at all. */
const WORDS = {
  bad: { title: "This link did not work.", line: "Make a new link in Mission Control and open it on this device." },
  marked: { title: "This device is no longer counted.", line: "Visits from this phone or laptop stay out of Mission Control, so the numbers show only shoppers." },
  counted: { title: "This device is still counted.", line: "Open a link made in Mission Control on this phone or laptop to leave it out of the numbers." },
};

/** Where a partner's Do not count link lands: whether this device is now left out of the visit counts. */
export default async function TeamDevicePage({ searchParams }: PageProps<"/team-device">) {
  const bad = (await searchParams).link === "bad";
  // Only the store's team device route sets this cookie, and only for a link the store API checked.
  const marked = (await cookies()).has(COOKIE.team);
  const words = bad ? WORDS.bad : marked ? WORDS.marked : WORDS.counted;
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
      <h1 className="font-luxe text-4xl text-balance text-ink">{words.title}</h1>
      <p className="max-w-md text-pretty text-muted-foreground">{words.line}</p>
      <Link
        href="/"
        className={`tracking-label mt-4 inline-flex min-h-12 items-center gap-2 border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98] ${V2_OUTLINE}`}
      >
        <ButtonIcon label="Back to the home page" />
        Back to the home page
      </Link>
    </section>
  );
}
