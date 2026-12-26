import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { callAccount, hasSessionCookie } from "@/lib/account-server";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { ACCOUNT_MARK, MARK, readProblem, SIGN_IN_PROBLEMS, type SignInProblem, type SignInWays, safeNext } from "@/lib/api/account";
import { type AccountLoad, loadAccount, loadSignInWays } from "@/lib/api/account-load";
import { APP_COOKIE } from "@/lib/app-card";
import { type InAppBrowser, inAppBrowser } from "@/lib/in-app-browser";

import { EmailSignIn } from "./email-sign-in";
import { GoogleButton } from "./google-button";
import { InAppNote } from "./in-app-note";

type Params = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Everything the sign in page shows, read once for today's store and the new one alike. */
export type SignInView = {
  next: string;
  /** Where Keep shopping goes: never back into the account pages, which would only ask to sign in again. */
  back: string;
  problem: SignInProblem | null;
  /** The notice above the ways in: the problem, or "off" while sign in is closed. */
  shown: SignInProblem | "off" | null;
  on: boolean;
  ways: SignInWays;
  google: boolean;
  app: InAppBrowser | null;
};

/** Pages that open only signed in: your account, checkout and one order. */
const SIGNED_IN_ONLY = /^\/(?:account|checkout|orders)(?:\/|\?|$)/;

/** Whether sign in or the welcome is on the way to checkout (U1), so it shows as checkout's first step. */
export const isCheckoutNext = (next: string) => /^\/checkout(?:\/|\?|#|$)/.test(next);

/**
 * Reads where to go next and the session, and sends a signed in shopper on before anything shows; a session that
 * ended is forgotten first, so the header stops showing the account.
 */
export async function loadSignIn(searchParams: Params): Promise<SignInView> {
  const params = await searchParams;
  const next = safeNext(one(params.next));
  const problem = readProblem(one(params.error));
  if (await hasSessionCookie()) {
    const me = await callAccount("GET", "/v1/account/me");
    if (me.ok) redirect(next === "/" ? "/account" : next);
    if (me.status === 401) redirect(`/auth/ended?next=${encodeURIComponent(next)}`);
  }
  const [ways, head, jar] = await Promise.all([loadSignInWays(), headers(), cookies()]);
  const app = inAppBrowser(head.get("user-agent") ?? "", jar.get(APP_COOKIE.app) !== undefined);
  return {
    next,
    // Keep shopping never leads to a page that needs a sign in, which would only send the shopper straight back here.
    back: SIGNED_IN_ONLY.test(next) ? "/" : next,
    problem,
    // While sign in is closed, that is the only thing worth saying; an earlier problem no longer matters.
    shown: ways.enabled ? problem : "off",
    on: ways.enabled,
    ways,
    // Inside an app's own browser Google refuses to sign anyone in, so its button is left out there.
    google: ways.google && !app,
    app,
  };
}

/**
 * The ways in: the notice, Continue with Google, the email, or inside an app's own browser the note on opening the
 * page in Chrome or Safari; then the small print. The same in both stores; the new one's look comes from its classes.
 */
export function SignInWaysBlock({ view }: { view: SignInView }) {
  const { next, problem, shown, ways, google, app, on } = view;
  return (
    <>
      {shown ? (
        <p
          role={problem ? "alert" : "status"}
          className="w-full border-l-2 border-foreground py-1 pl-4 text-left text-sm text-pretty text-foreground v2:rounded-inner v2:border-l-0 v2:bg-background v2:px-4 v2:py-3"
        >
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
    </>
  );
}

/** The welcome's next page and the account, after the same checks for today's store and the new one. */
export async function loadWelcome(searchParams: Params): Promise<{ next: string; mark: string; me: Extract<AccountLoad, { state: "ready" }>["me"] }> {
  const raw = safeNext(one((await searchParams).next));
  // Never back into the welcome itself.
  const next = raw.startsWith("/account/welcome") ? "/" : raw;
  const here = `/account/welcome${next === "/" ? "" : `?next=${encodeURIComponent(next)}`}`;
  if (!(await hasSessionCookie())) redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  const account = await loadAccount();
  if (account.state === "signed_out") redirect(`/auth/ended?next=${encodeURIComponent(here)}`);
  // When the store cannot answer, the welcome is skipped: the account page has the same choices.
  if (account.state === "unavailable") redirect(next);
  const mark = (await cookies()).get(ACCOUNT_MARK)?.value ?? "";
  return { next, mark: MARK.test(mark) ? mark : "", me: account.me };
}
