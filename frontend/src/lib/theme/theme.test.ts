import { beforeEach, describe, expect, it, vi } from "vitest";

import { setDeviceDark } from "@/test/setup";

import { EVENING, THEME_COOKIE, eveningScript, readThemeCookie, resolveTheme, THEME_SWITCH, themeScript, themeScriptFor } from "./theme";
import { getThemePreference, setEvening, setThemePreference } from "./theme-store";

/** The script as it is put in <head>, where shoppers may pick a theme. */
function runScript() {
  new Function(themeScriptFor(true))();
}

function clearCookie() {
  document.cookie = `${THEME_COOKIE}=; Path=/; Max-Age=0`;
}

describe("theme", () => {
  beforeEach(() => {
    clearCookie();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.removeAttribute("data-theme-pref");
    document.documentElement.removeAttribute(EVENING);
    setDeviceDark(false);
  });

  it("resolves the device choice", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("reads only valid cookie values", () => {
    expect(readThemeCookie(`a=1; ${THEME_COOKIE}=dark`)).toBe("dark");
    expect(readThemeCookie(`${THEME_COOKIE}=purple`)).toBe("system");
    expect(readThemeCookie("")).toBe("system");
  });

  it("follows the device whatever was picked before, while the theme switch is put away (owner, 28 Dec 2026)", () => {
    expect(THEME_SWITCH).toBe(false);
    document.cookie = `${THEME_COOKIE}=light; Path=/`;
    setDeviceDark(true);
    new Function(themeScript)();
    expect(document.documentElement.dataset).toMatchObject({ theme: "dark", themePref: "system" });
  });

  it("script follows the device when nothing is saved", () => {
    setDeviceDark(true);
    runScript();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.themePref).toBe("system");
  });

  it("script applies a saved choice over the device", () => {
    setDeviceDark(true);
    document.cookie = `${THEME_COOKIE}=light; Path=/`;
    runScript();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("script follows the device when it changes, while no choice is saved", () => {
    runScript();
    expect(document.documentElement.dataset.theme).toBe("light");
    // The device switches to dark: the script's own listener applies it.
    const mq = vi.mocked(window.matchMedia).mock.results.at(-1)!.value;
    mq.matches = true;
    mq.addEventListener.mock.calls[0][1]();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("script ignores a tampered cookie", () => {
    document.cookie = `${THEME_COOKIE}=<img>; Path=/`;
    runScript();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.themePref).toBe("system");
  });

  it("switch saves and applies at once", () => {
    setThemePreference("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(getThemePreference()).toBe("dark");
    expect(readThemeCookie(document.cookie)).toBe("dark");
    setDeviceDark(true);
    setThemePreference("system");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(readThemeCookie(document.cookie)).toBe("system");
  });

  describe("the season's evening (W3)", () => {
    const evening = () => new Function(eveningScript)();
    const page = () => document.documentElement.dataset;

    it("opens the dark store for someone who never picked a theme, saves nothing, and ends with the season", () => {
      runScript();
      evening();
      expect(page()).toMatchObject({ theme: "dark", themePref: "dark", evening: "" });
      expect(document.cookie).not.toContain(THEME_COOKIE);
      setEvening(true); // the page's own mark says the same a moment later
      expect(page().theme).toBe("dark");
      setEvening(false);
      expect(page()).toMatchObject({ theme: "light", themePref: "system" });
      expect(page().evening).toBeUndefined();
    });

    it.each(["light", "dark", "system"] as const)("leaves a shopper who picked %s alone", (pick) => {
      document.cookie = `${THEME_COOKIE}=${pick}; Path=/`;
      runScript();
      evening();
      setEvening(true);
      expect(page().themePref).toBe(pick);
      expect(page().evening).toBeUndefined();
    });

    it("keeps a theme picked during the evening after it ends", () => {
      runScript();
      setEvening(true);
      expect(page().theme).toBe("dark");
      setThemePreference("light");
      setEvening(true);
      expect(page().theme).toBe("light");
      setDeviceDark(true);
      setEvening(false);
      expect(page().theme).toBe("light");
    });
  });
});
