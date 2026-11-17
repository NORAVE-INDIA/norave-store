import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { GoogleButton } from "@/features/account/google-button";
import { InAppNote } from "@/features/account/in-app-note";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { readProblem, SIGN_IN_PROBLEMS, safeNext } from "@/lib/api/account";
import { loadSignInOn } from "@/lib/api/account-load";
import { inAppBrowser } from "@/lib/in-app-browser";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, openGraph: null, twitter: null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Sign in: Continue with Google, or inside an app's own browser the note on opening the page in Chrome or Safari.
 * Never a wall: the page says shopping works without an account, and a signed in shopper goes straight on.
 */
export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const next = safeNext(one(params.next));
  const problem = readProblem(one(params.error));
  if (await hasSessionCookie()) {
    const me = await callAccount("GET", "/v1/account/me");
    if (me.ok) redirect(next === "/" ? "/account" : next);
    // The session ended: the store forgets it here so the header stops showing the account, then comes back.
    if (me.status === 401) redirect(`/auth/ended?next=${encodeURIComponent(next)}`);
  }
  const [on, app] = await Promise.all([loadSignInOn(), headers().then((h) => inAppBrowser(h.get("user-agent") ?? ""))]);
  // While sign in is closed, that is the only thing worth saying; an earlier problem no longer matters.
  const shown = on ? problem : "off";
  // Keep shopping never leads back into the account pages, which would only ask to sign in again.
  const back = /^\/account(\/|\?|$)/.test(next) ? "/" : next;

  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-16 md:py-24">
      <div className="flex w-full max-w-sm flex-col items-center gap-8 text-center">
        <div className="flex flex-col gap-4">
          <h1 className="font-luxe text-4xl text-balance text-ink md:text-5xl">{ACCOUNT_WORDS.signInTitle}</h1>
          <p className="text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.signInLine} />
          </p>
        </div>
        {shown ? (
          <p role={problem ? "alert" : "status"} className="w-full border-l-2 border-foreground py-1 pl-4 text-left text-sm text-pretty text-foreground">
            {SIGN_IN_PROBLEMS[shown]}
          </p>
        ) : null}
        {on ? (
          app ? (
            <InAppNote app={app.app} android={app.android} />
          ) : (
            <div className="flex w-full flex-col gap-4">
              <GoogleButton next={next} />
              <Markdown text={ACCOUNT_WORDS.signInSmall} className="text-xs leading-relaxed text-pretty text-muted-foreground" />
            </div>
          )
        ) : null}
        <p className="border-t border-border pt-6 text-sm text-muted-foreground">
          {ACCOUNT_WORDS.noAccountNeeded}{" "}
          <Link href={back} className="text-foreground underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current">
            Keep shopping
          </Link>
        </p>
      </div>
    </section>
  );
}
