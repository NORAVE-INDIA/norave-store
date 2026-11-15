import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "This device", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** Where a partner's Do not count link lands: whether this device is now left out of the visit counts. */
export default async function TeamDevicePage({ searchParams }: PageProps<"/team-device">) {
  const bad = (await searchParams).link === "bad";
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
      <h1 className="font-luxe text-4xl text-balance text-ink">{bad ? "This link did not work." : "This device is no longer counted."}</h1>
      <p className="max-w-md text-pretty text-muted-foreground">
        {bad
          ? "Make a new link in Mission Control and open it on this device."
          : "Visits from this phone or laptop stay out of Mission Control, so the numbers show only shoppers."}
      </p>
      <Link
        href="/"
        className="tracking-label mt-4 inline-flex min-h-12 items-center border border-foreground px-8 text-xs uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98]"
      >
        Back to the home page
      </Link>
    </section>
  );
}
