import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/shared/json-ld";
import { RetryButton } from "@/components/layout/retry-button";
import { loadSite, type Site } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  const brand = result.state === "ready" ? result.site.brand.name : "";
  const title = "Contact";
  const description = brand ? `Write to ${brand} customer care for help with an order, or reach the grievance officer.` : "Write to customer care for help with an order, or reach the grievance officer.";
  return { title, description, alternates: { canonical: "/contact" }, ...socialMetadata({ siteName: brand || title, title, description, url: "/contact", images: [] }) };
}

/** A phone number as a link the phone can dial: digits and a leading plus only. */
const dial = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function Block({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id ?? "care"}-title`} className="grid scroll-mt-28 content-start gap-3 border-t border-border pt-6">
      <h2 id={`${id ?? "care"}-title`} className="tracking-label text-xs uppercase text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

const LINK = "inline-flex min-h-11 items-center break-all text-ink underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-ink lg:min-h-0";

function Details({ contact }: { contact: Site["contact"] }) {
  const g = contact.grievance;
  return (
    <div className="grid gap-10 md:grid-cols-2">
      {contact.email ? (
        <Block title="Customer care">
          <a href={`mailto:${contact.email}`} className={`${LINK} font-luxe text-2xl`}>
            {contact.email}
          </a>
          {contact.phone ? (
            <a href={dial(contact.phone)} className={`${LINK} text-base`}>
              {contact.phone}
            </a>
          ) : null}
          {contact.hours ? <p className="text-sm text-muted-foreground">{contact.hours}</p> : null}
        </Block>
      ) : null}
      {g.name || g.email ? (
        <Block id="grievance-officer" title="Grievance officer">
          {g.name ? <p className="font-luxe text-2xl text-ink">{g.name}</p> : null}
          {g.designation ? <p className="text-sm text-muted-foreground">{g.designation}</p> : null}
          {g.email ? (
            // Without a name the email is the officer's main line, set like the customer care address.
            <a href={`mailto:${g.email}`} className={`${LINK} ${g.name ? "text-base" : "font-luxe text-2xl"}`}>
              {g.email}
            </a>
          ) : null}
          {g.phone ? (
            <a href={dial(g.phone)} className={`${LINK} text-base`}>
              {g.phone}
            </a>
          ) : null}
        </Block>
      ) : null}
    </div>
  );
}

/** The contact page: customer care and the grievance officer, as published in Mission Control. */
export default async function ContactPage() {
  const result = await loadSite();
  if (result.state === "unavailable") {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">This page could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const contact = result.state === "ready" ? result.site.contact : null;
  // With nothing published there is no contact page, the same rule Mission Control uses before a link to it can go live.
  if (!contact || (!contact.email && !contact.grievance.name && !contact.grievance.email)) notFound();
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }], env.NEXT_PUBLIC_SITE_URL)} />
      <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Contact</h1>
      <div className="mt-10 max-w-4xl md:mt-14">
        <Details contact={contact} />
      </div>
    </section>
  );
}
