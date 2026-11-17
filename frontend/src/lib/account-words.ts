/**
 * The words of sign in and the account pages, as defaults. They are Markdown, shown through the shared Markdown
 * component, so Mission Control can write its own (S8b-5) without any change here.
 */
export const ACCOUNT_WORDS = {
  signInTitle: "Sign in",
  signInLine: "Keep your bag on every device and see the lists you are on. No password: Google tells us your name and email, nothing else.",
  signInSmall: "By continuing you agree to the [Terms](/pages/terms) and the [Privacy notice](/pages/privacy). Accounts are for people 18 and over.",
  noAccountNeeded: "You can always shop and reserve without an account.",
  inAppTitle: "Google does not allow signing in here",
  inAppLine: "Google does not let anyone sign in inside {app}'s own browser. Open this page in Chrome or Safari to sign in, or keep shopping without an account.",
  welcomeTitle: "Your account is ready",
  welcomeLine: "Check your name, and choose whether we may email you when a new batch opens.",
} as const;
