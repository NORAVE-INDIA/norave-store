import { inAppBrowser } from "./in-app-browser";

/**
 * How this phone or computer adds the store to its Home Screen or Dock (HOME-SCREEN-APP-PLAN.md, the device table).
 * Each way has its own steps; the card offers itself only where adding is simple (offersCard).
 */
export type Way =
  /** running as the app already */
  | "app"
  /** inside Instagram, WhatsApp and so on, which cannot add: open the page in a real browser first */
  | "in-app"
  | "iphone-27"
  | "iphone-26"
  /** iOS 18 and older, where Share sits in the bar */
  | "iphone-18"
  | "ipad"
  /** Chrome, Edge or Firefox on an iPhone or iPad */
  | "ios-browser"
  /** any other browser on an iPhone or iPad: open the page in Safari */
  | "ios-other"
  /** the browser itself offered to add it (Android, Chrome and Edge on computers) */
  | "offer"
  | "samsung"
  | "android"
  /** Safari on a Mac: Add to Dock */
  | "mac"
  /** Chrome or Edge on a computer, by hand */
  | "computer"
  | "none";

export type System = "iphone" | "ipad" | "android" | "mac" | "windows" | "other";

export type Device = {
  ua: string;
  /** more than one touch point: an iPad says it is a Mac, and only this tells them apart */
  touch: boolean;
  /** a phone sized screen: an iPhone asking for the desktop site says it is a Mac too */
  narrow: boolean;
  standalone: boolean;
  /** the browser gave its install offer (beforeinstallprompt) */
  offer: boolean;
};

export function systemOf({ ua, touch, narrow }: Pick<Device, "ua" | "touch" | "narrow">): System {
  if (/iPhone|iPod/.test(ua)) return "iphone";
  if (/iPad/.test(ua)) return "ipad";
  if (/Macintosh/.test(ua)) return !touch ? "mac" : narrow ? "iphone" : "ipad";
  if (/Android/.test(ua)) return "android";
  return /Windows/.test(ua) ? "windows" : "other";
}

/** Safari's own version. From iOS 26 the system number in the user agent stays at 18, so this is the only true one. */
const safariVersion = (ua: string) => (/Safari\//.test(ua) ? Number(/Version\/(\d+)/.exec(ua)?.[1] ?? 0) : 0);

export function homeScreenWay(device: Device): Way {
  const { ua } = device;
  if (device.standalone) return "app";
  if (inAppBrowser(ua)) return "in-app";
  const system = systemOf(device);
  if (system === "iphone" || system === "ipad") {
    // Another app's browser on an iPad says it is a Mac without Safari, which inAppBrowser cannot tell from a computer.
    if (!/Safari\//.test(ua)) return "in-app";
    if (/CriOS|EdgiOS|FxiOS/.test(ua)) return "ios-browser";
    const version = safariVersion(ua);
    if (!version || /GSA\/|Ddg\/|OPT\/|OPiOS|YaBrowser/.test(ua)) return "ios-other";
    if (system === "ipad") return "ipad";
    return version >= 27 ? "iphone-27" : version === 26 ? "iphone-26" : "iphone-18";
  }
  if (device.offer) return "offer";
  if (system === "android") return /SamsungBrowser/.test(ua) ? "samsung" : "android";
  if (/Chrome\//.test(ua)) return "computer";
  return system === "mac" && safariVersion(ua) >= 17 ? "mac" : "none";
}

const CARD: ReadonlySet<Way> = new Set(["iphone-27", "iphone-26", "iphone-18", "ipad", "ios-browser", "offer", "mac"]);

/** Whether the card may offer itself for this way. The others are reached from the footer link. */
export const offersCard = (way: Way): boolean => CARD.has(way);

/** The pages the card may appear on: browsing, never paying, signing in, orders or search. */
export const cardPage = (path: string): boolean => /^\/($|shop$|account$|(collections|journal|products|pages)(\/|$))/.test(path);
