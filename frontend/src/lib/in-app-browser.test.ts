import { describe, expect, it } from "vitest";

import { inAppBrowser, openInChromeHref } from "./in-app-browser";

const UA = {
  instagramIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 350.0.0.18.111 (iPhone15,2; iOS 18_0; en_IN; en; scale=3.00; 1179x2556; 642137891)",
  instagramAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 350.0.0.42.89 Android",
  facebookIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 [FBAN/FBIOS;FBAV/490.0.0.38.109;FBBV/650000000;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.0;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]",
  whatsappAndroid:
    "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.21.80",
  unknownAndroidWebView:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  unknownIphoneWebView: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  chromeIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  chromeMac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
};

describe("inAppBrowser", () => {
  it.each([
    ["instagramIphone", "Instagram", false],
    ["instagramAndroid", "Instagram", true],
    ["facebookIphone", "Facebook", false],
    ["whatsappAndroid", "WhatsApp", true],
    ["unknownAndroidWebView", null, true],
    ["unknownIphoneWebView", null, false],
  ] as const)("%s is an app's own browser", (key, app, android) => {
    expect(inAppBrowser(UA[key])).toEqual({ app, android });
  });

  it.each(["safariIphone", "chromeIphone", "chromeAndroid", "chromeMac"] as const)("%s is a real browser", (key) => {
    expect(inAppBrowser(UA[key])).toBeNull();
  });

  it("opened from the Home Screen, only an app that says its name is an app's own browser", () => {
    expect(inAppBrowser(UA.unknownIphoneWebView, true)).toBeNull();
    expect(inAppBrowser(UA.instagramIphone, true)).toEqual({ app: "Instagram", android: false });
  });

  it("an empty description is a real browser", () => {
    expect(inAppBrowser("")).toBeNull();
  });
});

describe("openInChromeHref", () => {
  it("keeps the page and its query", () => {
    expect(openInChromeHref("https://norave.example/sign-in?next=%2Fproducts%2Fhat")).toBe(
      "intent://norave.example/sign-in?next=%2Fproducts%2Fhat#Intent;scheme=https;package=com.android.chrome;end",
    );
  });
  it("refuses anything but a web page", () => {
    expect(openInChromeHref("javascript:alert(1)")).toBeNull();
    expect(openInChromeHref("not a url")).toBeNull();
  });
});
