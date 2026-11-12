import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Gelasio, Inter } from "next/font/google";
import { Suspense } from "react";

import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";
import { InlineScript } from "@/components/shared/inline-script";
import { SmoothScroll } from "@/components/shared/smooth-scroll";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { themeScript } from "@/lib/theme/theme";

import "./globals.css";
import "@/styles/brand.css";

const gelasio = Gelasio({
  variable: "--font-gelasio",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500"],
  display: "swap",
});
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});
// Luxury display serif for headlines (class "font-luxe" in styles/brand.css). The wordmark keeps Gelasio.
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const result = await loadSite();
  const base: Metadata = { metadataBase: new URL(env.NEXT_PUBLIC_SITE_URL) };
  if (result.state !== "ready")
    return { ...base, title: "Store", robots: { index: false } };
  const { seo, preview } = result.site;
  return {
    ...base,
    title: { default: seo.title, template: seo.title_template },
    description: seo.description,
    robots: preview ? { index: false, follow: false } : undefined,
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
    <html
      lang="en-IN"
      suppressHydrationWarning
      className={`${gelasio.variable} ${inter.variable} ${cormorant.variable}`}
    >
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
