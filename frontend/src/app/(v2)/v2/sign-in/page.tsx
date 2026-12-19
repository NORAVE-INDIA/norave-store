import Link from "next/link";

import { ButtonIcon } from "@/components/shared/button-icon";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { isCheckoutNext, loadSignIn, SignInWaysBlock } from "@/features/account/sign-in-body";
import { CheckoutStart } from "@/features/checkout/checkout-start";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { AccountSplit } from "@/v2/account/account-split";

export { metadata } from "@/app/(site)/sign-in/page";
// Next reads this setting from the file itself, so it is written here rather than passed on.
export const instant = false;

/**
 * Sign in in the new store (Phase 19g2): the same ways in as today, in design 23's split. On the way to checkout it is
 * checkout's first step (U1): the steps and the bag above the title, and the way back leads to the bag.
 */
export default async function SignInPage({ searchParams }: PageProps<"/v2/sign-in">) {
  const view = await loadSignIn(searchParams);
  const checkout = isCheckoutNext(view.next);
  return (
    <AccountSplit
      title={ACCOUNT_WORDS.signInTitle}
      line={ACCOUNT_WORDS.signInLine}
      above={checkout ? <CheckoutStart /> : undefined}
      foot={
        checkout ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Link href="/bag" className={TEXT_BUTTON}>
              <ButtonIcon label="Back to your bag" />
              Back to your bag
            </Link>
            <Link href="/" className={TEXT_BUTTON}>
              <ButtonIcon label="Keep shopping" />
              Keep shopping
            </Link>
          </div>
        ) : (
          <p className="border-t border-border pt-5 text-sm text-pretty text-muted-foreground">
            {ACCOUNT_WORDS.noAccountNeeded}{" "}
            <Link href={view.back} className="text-foreground underline decoration-current/40 underline-offset-4 transition-colors hover:decoration-current">
              Keep shopping
            </Link>
          </p>
        )
      }
    >
      <SignInWaysBlock view={view} />
    </AccountSplit>
  );
}
