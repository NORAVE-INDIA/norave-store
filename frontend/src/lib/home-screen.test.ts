import { describe, expect, it } from "vitest";

import { cardPage, homeScreenWay, offersCard, systemOf, type Device, type Way } from "./home-screen";

const SAFARI = (version: string, os = "18_7") =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Mobile/15E148 Safari/604.1`;
const MAC_SAFARI = (version: string) =>
  `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${version} Safari/605.1.15`;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

const device = (ua: string, more: Partial<Device> = {}): Device => ({ ua, touch: false, narrow: false, standalone: false, offer: false, ...more });
const phone = { touch: true, narrow: true };

describe("homeScreenWay", () => {
  it.each<[string, Device, Way, boolean]>([
    // The system number is frozen from iOS 26, so only Version/ may decide (seen on iOS 27.2, 26 Dec 2026).
    ["Safari on iOS 27, which says it is iOS 18", device(SAFARI("27.2"), phone), "iphone-27", true],
    ["a later Safari", device(SAFARI("28.0"), phone), "iphone-27", true],
    ["Safari on iOS 26", device(SAFARI("26.1", "18_6"), phone), "iphone-26", true],
    ["Safari on iOS 18", device(SAFARI("18.5", "18_5"), phone), "iphone-18", true],
    ["Safari on iOS 17", device(SAFARI("17.4", "17_4"), phone), "iphone-18", true],
    ["an iPhone asking for the desktop site", device(MAC_SAFARI("27.0"), phone), "iphone-27", true],
    ["an iPad, which says it is a Mac", device(MAC_SAFARI("27.0"), { touch: true }), "ipad", true],
    ["Chrome on iPhone", device(`${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, phone), "ios-browser", true],
    ["Edge on iPhone", device(`${IPHONE} Version/18.0 EdgiOS/143.0 Mobile/15E148 Safari/604.1`, phone), "ios-browser", true],
    ["Firefox on iPhone", device(`${IPHONE} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`, phone), "ios-browser", true],
    ["Chrome on iPad asking for the desktop site", device(MAC_SAFARI("18.0").replace("Version/18.0", "CriOS/143.0"), { touch: true }), "ios-browser", true],
    ["the Google app", device(`${IPHONE} GSA/390.0 Mobile/15E148 Safari/604.1`, phone), "ios-other", false],
    ["DuckDuckGo, which also carries Version/", device(`${SAFARI("18.0")} Ddg/18.0`, phone), "ios-other", false],
    ["Instagram on iPhone", device(`${IPHONE} Mobile/22A3354 Instagram 350.0.0.18.111`, phone), "in-app", false],
    ["another app's browser on iPad", device(MAC_SAFARI("18.0").replace(/ Version.*/, ""), { touch: true }), "in-app", false],
    ["Chrome on Android with the browser's offer", device(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, { ...phone, offer: true }), "offer", true],
    ["Chrome on Android without it", device(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, phone), "android", false],
    ["Samsung Internet", device(`${ANDROID} SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`, phone), "samsung", false],
    ["Firefox on Android", device("Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0", phone), "android", false],
    ["Instagram on Android, offer or not", device(`${ANDROID.replace("; K", "; K; wv")} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 350.0`, { ...phone, offer: true }), "in-app", false],
    ["Chrome on a computer with the offer", device(WINDOWS, { offer: true }), "offer", true],
    ["Chrome on a computer without it", device(MAC_CHROME), "computer", false],
    ["a Windows computer with a touch screen", device(WINDOWS, { touch: true }), "computer", false],
    ["Safari on a Mac", device(MAC_SAFARI("27.0")), "mac", true],
    ["Safari on a Mac too old to add", device(MAC_SAFARI("16.6")), "none", false],
    ["Firefox on a computer", device("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0"), "none", false],
    ["the app itself, whatever else is true", device(SAFARI("27.2"), { ...phone, standalone: true, offer: true }), "app", false],
    ["no user agent", device(""), "none", false],
  ])("%s", (_, d, way, card) => {
    expect(homeScreenWay(d)).toBe(way);
    expect(offersCard(way)).toBe(card);
  });
});

describe("systemOf", () => {
  it.each([
    [device(SAFARI("27.2"), phone), "iphone"],
    [device(MAC_SAFARI("27.0"), phone), "iphone"],
    [device(MAC_SAFARI("27.0"), { touch: true }), "ipad"],
    [device(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, phone), "android"],
    [device(MAC_CHROME), "mac"],
    [device(WINDOWS), "windows"],
    [device("Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0.0.0"), "other"],
  ] as const)("names the kind of device", (d, system) => expect(systemOf(d)).toBe(system));
});

describe("cardPage", () => {
  it.each(["/", "/shop", "/collections", "/collections/hats", "/journal", "/journal/boots", "/products/ranch-belt", "/pages/story", "/account"])("may show on %s", (p) =>
    expect(cardPage(p)).toBe(true));
  it.each(["/checkout", "/bag", "/sign-in", "/account/welcome", "/account/orders", "/orders/NRV-1", "/track", "/search", "/s/key", "/preview", "/shopping", "/team-device"])("never shows on %s", (p) =>
    expect(cardPage(p)).toBe(false));
});
