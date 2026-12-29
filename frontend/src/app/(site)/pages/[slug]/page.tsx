import type { Metadata } from "next";

import { contentPage } from "@/features/pages/content-page";
import { loadPage } from "@/lib/api/pages-load";
import { loadSite } from "@/lib/api/site";
import { houseShare } from "@/lib/seo/house";
import { pageSearch, socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/pages/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadPage(slug);
  if (result.state !== "ready") return { title: "Page", robots: { index: false }, openGraph: null, twitter: null };
  const { page } = result;
  const site = await loadSite();
  const { title, description } = pageSearch(page);
  const url = `/pages/${page.slug}`;
  return {
    title,
    description: description || undefined,
    alternates: { canonical: url },
    ...socialMetadata({ siteName: site.state === "ready" ? site.site.brand.name : page.title, title, description, url, images: page.story ? [{ url: page.story.image, alt: page.story.alt }] : await houseShare(), published: page.story?.date }),
  };
}

export default async function ContentPage({ params }: PageProps<"/pages/[slug]">) {
  return contentPage((await params).slug, "today");
}

