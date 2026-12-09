import type { Metadata } from "next";
import Link from "next/link";

import { MarkdownLine } from "@/components/shared/markdown";
import { loadSignIn, SignInWaysBlock } from "@/features/account/sign-in-body";
import { ACCOUNT_WORDS } from "@/lib/account-words";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, openGraph: null, twitter: null };

// This page waits on purpose: it reads where to go next and the session, and sends a signed in shopper on before
// anything shows, so it never opens as an instant shell (Next asks pages like this to say so).
export const instant = false;

/**
 * Sign in: Continue with Google, or inside an app's own browser the note on opening the page in Chrome or Safari.
 * Never a wall: the page says shopping works without an account, and a signed in shopper goes straight on.
 */
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const view = await loadSignIn(searchParams);
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-16 md:py-24">
      <div className="flex w-full max-w-sm flex-col items-center gap-8 text-center">
        <div className="flex flex-col gap-4">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{ACCOUNT_WORDS.signInTitle}</h1>
          <p className="text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.signInLine} />
          </p>
        </div>
        <SignInWaysBlock view={view} />
        <p className="border-t border-border pt-6 text-sm text-muted-foreground">
          {ACCOUNT_WORDS.noAccountNeeded}{" "}
          <Link href={view.back} className="text-foreground underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current">
            Keep shopping
          </Link>
        </p>
      </div>
    </section>
  );
}
