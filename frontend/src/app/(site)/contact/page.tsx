import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/shared/json-ld";
import { LabelledBlock } from "@/components/shared/labelled-block";
import { RetryButton } from "@/components/layout/retry-button";
import { QuestionForm } from "@/features/contact/question-form";
import { QuestionList } from "@/features/products/product-questions";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, questionsJsonLd } from "@/lib/seo/json-ld";
import { houseShare } from "@/lib/seo/house";
import { socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  const brand = result.state === "ready" ? result.site.brand.name : "";
  const title = "Contact";
  const description = brand ? `Write to ${brand} customer care, or read the answers to common questions about delivery, sizes and returns.` : "Write to customer care, or read the answers to common questions about delivery, sizes and returns.";
  return { title, description, alternates: { canonical: "/contact" }, ...socialMetadata({ siteName: brand || title, title, description, url: "/contact", images: await houseShare() }) };
}

/** A phone number as a link the phone can dial: digits and a leading plus only. */
const dial = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

const LINK = "inline-flex min-h-11 items-center break-all text-ink underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-ink lg:min-h-0";

/**
 * The contact page (G4): the customer care email first, then the common questions, then a form to ask one, all from
 * Mission Control. On a computer the form stands beside them.
 */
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
  // With no email published there is no contact page, the same rule Mission Control uses before a link to it can go live.
  if (!contact?.email) notFound();
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const faq = questionsJsonLd(contact.questions, `${siteUrl.replace(/\/$/, "")}/contact`);
  return (
    <section className="container-page flex-1 py-16 md:py-24">
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Contact", path: "/contact" }], siteUrl)} />
      {faq ? <JsonLd data={faq} /> : null}
      <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">Contact</h1>
      <div className="mt-10 grid max-w-6xl gap-12 md:mt-14 lg:grid-cols-2 lg:gap-20">
        <div className="grid content-start gap-12">
          <LabelledBlock id="customer-care" title="Customer care">
            <a href={`mailto:${contact.email}`} className={`${LINK} font-luxe text-2xl`}>
              {contact.email}
            </a>
            {contact.phone ? (
              <a href={dial(contact.phone)} className={`${LINK} text-base`}>
                {contact.phone}
              </a>
            ) : null}
            {contact.hours ? <p className="text-sm text-muted-foreground">{contact.hours}</p> : null}
          </LabelledBlock>
          {contact.questions.length > 0 ? (
            <LabelledBlock id="questions" title="Common questions">
              <QuestionList questions={contact.questions} />
            </LabelledBlock>
          ) : null}
        </div>
        <LabelledBlock id="ask" title="Ask us a question" className="gap-y-6">
          <QuestionForm />
        </LabelledBlock>
      </div>
    </section>
  );
}
