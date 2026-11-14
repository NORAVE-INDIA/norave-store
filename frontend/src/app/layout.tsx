import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";
import { InlineScript } from "@/components/shared/inline-script";
import { SmoothScroll } from "@/components/shared/smooth-scroll";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { fontVariables } from "@/lib/fonts";
import { siteDescription, socialMetadata } from "@/lib/seo/meta";
import { themeScript } from "@/lib/theme/theme";

import "./globals.css";
import "@/styles/brand.css";

export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  const base: Metadata = { metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL) };
  if (result.state !== "ready")
    return { ...base, title: "Store", robots: { index: false } };
  const { seo, preview } = result.site;
  const description = siteDescription(result.site);
  return {
    ...base,
    title: { default: seo.title, template: seo.title_template },
    description,
    ...socialMetadata({ siteName: result.site.brand.name, title: seo.title, description, url: "/", images: [] }),
    // A store closed from Mission Control (opening soon or back shortly) is kept out of search results too.
    robots: preview || result.site.mode.state === "coming_soon" || result.site.mode.state === "maintenance" ? { index: false, follow: false } : undefined,
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" suppressHydrationWarning className={fontVariables}>
      <head>
        <InlineScript html={themeScript} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <SmoothScroll>
          <Suspense fallback={<ShellSkeleton />}>
            <SiteShell>{children}</SiteShell>
          </Suspense>
        </SmoothScroll>
      </body>
    </html>
  );
}
