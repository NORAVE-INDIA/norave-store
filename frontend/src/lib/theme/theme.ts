/**
 * Theme choice shared by the theme script (runs before paint) and the switch.
 * The saved value is "light", "dark" or "system" (follow the device).
 */
export const THEME_COOKIE = "norave-theme";
export const THEME_CHANGE_EVENT = "norave:theme";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_PREFERENCES: readonly ThemePreference[] = ["light", "dark", "system"];

export function isThemePreference(v: unknown): v is ThemePreference {
  return v === "light" || v === "dark" || v === "system";
}

export function resolveTheme(pref: ThemePreference, deviceIsDark: boolean): ResolvedTheme {
  if (pref === "system") return deviceIsDark ? "dark" : "light";
  return pref;
}

/** Reads the saved preference from a cookie string ("a=1; norave-theme=dark"). */
export function readThemeCookie(cookie: string): ThemePreference {
  for (const part of cookie.split(";")) {
    const [k, v] = part.trim().split("=");
    if (k === THEME_COOKIE && isThemePreference(v)) return v;
  }
  return "system";
}

/**
 * The inline script placed in <head>. It must stay tiny, dependency free and
 * in sync with the functions above (covered by theme.test.ts).
 */
// Always follows the device (owner, 19 Nov 2026): a choice saved earlier with the theme switch is ignored, so
// every visitor sees their phone or computer's light or dark setting. To bring choices back, restore the cookie loop
// from git history (it read THEME_COOKIE into p before applying).
export const themeScript = `(function(){try{var d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)"),a=function(){d.setAttribute("data-theme",m.matches?"dark":"light");d.setAttribute("data-theme-pref","system")};a();m.addEventListener("change",a)}catch(e){}})();`;
