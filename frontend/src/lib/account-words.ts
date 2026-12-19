/**
 * The words of sign in and the account pages, as defaults. They are Markdown, shown through the shared Markdown
 * component, so Mission Control can write its own (S8b-5) without any change here.
 */
export const ACCOUNT_WORDS = {
  signInTitle: "Sign in",
  signInLine: "Sign in or create your account in one step. Keep your bag on every device and follow your orders.",
  signInSmall: "By continuing you agree to the [Terms](/pages/terms) and the [Privacy notice](/pages/privacy). Accounts are for people 18 and over.",
  noAccountNeeded: "You can browse and fill your bag without an account.",
  inAppTitle: "Google does not allow signing in here",
  inAppEmailLine: "Google does not allow signing in inside {app}'s own browser, so continue with your email here, or open this page in Chrome or Safari.",
  inAppLine: "Google does not let anyone sign in inside {app}'s own browser. Open this page in Chrome or Safari to sign in, or keep shopping without an account.",
  welcomeTitle: "Your account is ready",
  welcomeLine: "A few short steps. Only your name is needed, and the rest may wait.",
  // The welcome on the way to checkout (U1): the name alone.
  checkoutNameTitle: "One last thing",
  checkoutNameLine: "Your name goes on your order and its parcel. The rest can wait for your account.",
} as const;
