import Link from "next/link";

import { loadSignIn, SignInWaysBlock } from "@/features/account/sign-in-body";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { AccountSplit } from "@/v2/account/account-split";

export { metadata } from "@/app/(site)/sign-in/page";
// Next reads this setting from the file itself, so it is written here rather than passed on.
export const instant = false;

/** Sign in in the new store (Phase 19g2): the same ways in as today, in design 23's split. */
export default async function SignInPage({ searchParams }: PageProps<"/v2/sign-in">) {
  const view = await loadSignIn(searchParams);
  return (
    <AccountSplit
      title={ACCOUNT_WORDS.signInTitle}
      line={ACCOUNT_WORDS.signInLine}
      foot={
        <p className="border-t border-border pt-5 text-sm text-pretty text-muted-foreground">
          {ACCOUNT_WORDS.noAccountNeeded}{" "}
          <Link href={view.back} className="text-foreground underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current">
            Keep shopping
          </Link>
        </p>
      }
    >
      <SignInWaysBlock view={view} />
    </AccountSplit>
  );
}
