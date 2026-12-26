/**
 * Apps that open links in their own browser, where Google refuses to sign anyone in (its "use secure browsers"
 * rule answers with an error page). Instagram is the store's front door, so the sign in page shows how to open the
 * page in Chrome or Safari there, instead of a Google button that would fail. Plan: S8B-SHOPPER-ACCOUNTS-PLAN.md.
 */

export type InAppBrowser = {
  /** The app's name for the sentence ("inside Instagram"), or null when the app is not known. */
  app: string | null;
  /** Android can be sent to Chrome with an intent link; iPhone and iPad cannot, so they get Copy link only. */
  android: boolean;
};

const APPS: ReadonlyArray<[RegExp, string]> = [
  [/Instagram/i, "Instagram"],
  [/FBAN\/Messenger|MessengerForiOS|FB_IAB\/MESSENGER/i, "Messenger"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/WhatsApp/i, "WhatsApp"],
  [/LinkedInApp/i, "LinkedIn"],
  [/Snapchat/i, "Snapchat"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
  [/Pinterest/i, "Pinterest"],
  [/Twitter|XApp/i, "X"],
];

/**
 * The app whose own browser this is, or null for a real browser (Chrome, Safari, Firefox, Edge and so on). `homeScreen`:
 * the store was opened from the Home Screen here, where an older iPhone leaves out "Safari" too, so only an app that
 * says its name still counts.
 */
export function inAppBrowser(userAgent: string, homeScreen = false): InAppBrowser | null {
  const ua = userAgent ?? "";
  const android = /Android/i.test(ua);
  for (const [re, app] of APPS) {
    if (re.test(ua)) return { app, android };
  }
  if (homeScreen) return null;
  // Another app's browser: Android marks its web view with "; wv)", and on iPhone or iPad a web view leaves out
  // "Safari" (Safari, Chrome, Firefox and Edge for iPhone all keep it).
  if (android && /; wv\)/.test(ua)) return { app: null, android };
  if (/(iPhone|iPad|iPod)/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua)) return { app: null, android: false };
  return null;
}

/** An Android link that opens this page in Chrome, leaving the app's browser. Only for http(s) pages. */
export function openInChromeHref(pageUrl: string): string | null {
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.slice(0, -1)};package=com.android.chrome;end`;
  } catch {
    return null;
  }
}
