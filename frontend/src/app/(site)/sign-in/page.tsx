import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { EmailSignIn } from "@/features/account/email-sign-in";
import { GoogleButton } from "@/features/account/google-button";
import { InAppNote } from "@/features/account/in-app-note";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { readProblem, SIGN_IN_PROBLEMS, safeNext } from "@/lib/api/account";
import { loadSignInWays } from "@/lib/api/account-load";
import { inAppBrowser } from "@/lib/in-app-browser";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, openGraph: null, twitter: null };

// This page waits on purpose: it reads where to go next and the session, and sends a signed in shopper on before
// anything shows, so it never opens as an instant shell (Next asks pages like this to say so).
export const instant = false;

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
  const [ways, app] = await Promise.all([loadSignInWays(), headers().then((h) => inAppBrowser(h.get("user-agent") ?? ""))]);
  const on = ways.enabled;
  // Inside an app's own browser Google refuses to sign anyone in, so its button is left out there.
  const google = ways.google && !app;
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
        {google && !ways.email ? <GoogleButton next={next} /> : null}
        {ways.email ? (
          <EmailSignIn
            next={next}
            lead={!google}
            before={
              google ? (
                <>
                  <GoogleButton next={next} />
                  <p className="flex w-full items-center gap-4 text-xs text-muted-foreground" aria-hidden>
                    <span className="h-px flex-1 bg-border" />
                    or
                    <span className="h-px flex-1 bg-border" />
                  </p>
                </>
              ) : null
            }
          />
        ) : null}
        {app && ways.google && ways.email ? (
          <p className="text-xs text-pretty text-muted-foreground">
            <MarkdownLine text={ACCOUNT_WORDS.inAppEmailLine.replace("{app}", app.app ?? "this app")} />
          </p>
        ) : null}
        {app && ways.google && !ways.email ? <InAppNote app={app.app} android={app.android} /> : null}
        {on ? <Markdown text={ACCOUNT_WORDS.signInSmall} className="text-xs leading-relaxed text-pretty text-muted-foreground" /> : null}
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
