import { Onboarding } from "@/features/account/onboarding";
import { loadWelcome } from "@/features/account/sign-in-body";
import { ACCOUNT_WORDS } from "@/lib/account-words";
import { AccountSplit } from "@/v2/account/account-split";

export { metadata } from "@/app/(site)/account/welcome/page";

// It reads this shopper's session before anything shows, so it never opens as an instant shell (as the v2 sign-in page).
export const instant = false;

/** The welcome in the new store (Phase 19g2): the same onboarding steps as today, in design 23's split. */
export default async function WelcomePage({ searchParams }: PageProps<"/v2/account/welcome">) {
  const { next, mark, me } = await loadWelcome(searchParams);
  return (
    <AccountSplit title={ACCOUNT_WORDS.welcomeTitle} line={ACCOUNT_WORDS.welcomeLine}>
      <Onboarding me={me} mark={mark} next={next} />
    </AccountSplit>
  );
}
