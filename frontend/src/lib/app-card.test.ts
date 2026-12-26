import { afterEach, describe, expect, it, vi } from "vitest";

import { APP_COOKIE, appCookies, OFFER_EVENT, offerScript, REST_S } from "./app-card";
import { YEAR_S } from "./analytics/ids";

const card = (answer: Parameters<typeof appCookies>[0], have?: string) => appCookies(answer, have).find((c) => c.name === APP_COOKIE.card);

describe("appCookies", () => {
  it("counts the visits that ignored the card, and rests at the third", () => {
    expect(card("shown")?.value).toBe("1");
    expect(card("shown", "1")?.value).toBe("2");
    expect(card("shown", "2")).toEqual({ name: APP_COOKIE.card, value: "rest", maxAge: REST_S });
    expect(card("shown", "a broken value")?.value).toBe("1");
  });
  it("never shortens or restarts a rest that is already running", () => {
    expect(card("shown", "rest")).toBeUndefined();
    expect(card("shown", "added")).toBeUndefined();
    expect(card("later", "added")).toBeUndefined();
  });
  it("rests 30 days after Not now and a year once added", () => {
    expect(card("later")).toEqual({ name: APP_COOKIE.card, value: "rest", maxAge: REST_S });
    expect(card("added", "2")).toEqual({ name: APP_COOKIE.card, value: "added", maxAge: YEAR_S });
  });
  it("opening the app never touches the card's rest", () => {
    expect(appCookies("opened", undefined)).toEqual([{ name: APP_COOKIE.app, value: "1", maxAge: YEAR_S }]);
    expect(appCookies("offered", undefined)[0].value).toBe("2");
  });
});

describe("offerScript", () => {
  const offer = () => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(e);
    return e;
  };
  afterEach(() => {
    document.cookie = `${APP_COOKIE.card}=; Max-Age=0`;
  });

  it("keeps the browser's offer, and holds its own prompt back unless the card rests", () => {
    const heard = vi.fn();
    window.addEventListener(OFFER_EVENT, heard);
    new Function(offerScript)();
    const first = offer();
    expect(first.defaultPrevented).toBe(true);
    expect(window.nvOffer).toBe(first);
    document.cookie = `${APP_COOKIE.card}=2`;
    expect(offer().defaultPrevented).toBe(true);
    document.cookie = `${APP_COOKIE.card}=added`;
    const resting = offer();
    expect(resting.defaultPrevented).toBe(false);
    expect(window.nvOffer).toBe(resting);
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
