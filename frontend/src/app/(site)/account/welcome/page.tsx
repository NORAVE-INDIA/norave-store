import type { Metadata } from "next";

import { MarkdownLine } from "@/components/shared/markdown";
import { Onboarding } from "@/features/account/onboarding";
import { loadWelcome } from "@/features/account/sign-in-body";
import { ACCOUNT_WORDS } from "@/lib/account-words";

export const metadata: Metadata = { title: "Welcome", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * The welcome (onboarding): a picture and a name, then about you, sizes and the unticked batch emails box. Every
 * account without a name is sent here from any page; Done goes back to the page the shopper came from.
 */
export default async function WelcomePage({ searchParams }: PageProps<"/account/welcome">) {
  const { next, mark, me } = await loadWelcome(searchParams);
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-16 md:py-24">
      <div className="flex w-full max-w-md flex-col gap-10">
        <div className="flex flex-col gap-4 text-center">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{ACCOUNT_WORDS.welcomeTitle}</h1>
          <p className="text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.welcomeLine} />
          </p>
        </div>
        <Onboarding me={me} mark={mark} next={next} />
      </div>
    </section>
  );
}
