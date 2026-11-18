import type { Metadata } from "next";

import { TrackForm } from "@/features/checkout/track-form";

export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: true } };

/** Track your order by its number and email, for anyone who is not signed in. */
export default function TrackPage() {
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <div className="flex flex-col gap-3">
        <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Track your order</h1>
        <p className="max-w-xl text-pretty text-muted-foreground">The order number is in the email we sent when you paid.</p>
      </div>
      <div className="mt-10 md:mt-14">
        <TrackForm />
      </div>
    </section>
  );
}
