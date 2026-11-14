import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RetryButton } from "@/components/layout/retry-button";
import { SectionList } from "@/components/sections/section-list";
import { JsonLd } from "@/components/shared/json-ld";
import { loadPage } from "@/lib/api/pages-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { sectionPlaces } from "@/lib/sections/places";
import { pageSearch, socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/pages/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadPage(slug);
  // A page with nothing on it is kept out of search too, there is nothing to find.
  if (result.state !== "ready" || result.page.sections.length === 0) return { title: "Page", robots: { index: false }, openGraph: null, twitter: null };
  const { page } = result;
  const site = await loadSite();
  const { title, description } = pageSearch(page);
  const url = `/pages/${page.slug}`;
  return {
    title,
    description: description || undefined,
    alternates: { canonical: url },
    ...socialMetadata({ siteName: site.state === "ready" ? site.site.brand.name : page.title, title, description, url, images: [] }),
  };
}

export default async function ContentPage({ params }: PageProps<"/pages/[slug]">) {
  const { slug } = await params;
  const result = await loadPage(slug);
  // A hidden or unknown page is a real 404 with the header and footer (the proxy answers the status first).
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">This page could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const { page } = result;
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: page.title, path: `/pages/${page.slug}` }], env.NEXT_PUBLIC_SITE_URL)} />
      {sectionPlaces(page.sections).title === -1 ? <h1 className="sr-only">{page.title}</h1> : null}
      <SectionList sections={page.sections} />
    </>
  );
}
