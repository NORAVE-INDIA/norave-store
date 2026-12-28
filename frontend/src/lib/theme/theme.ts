/**
 * Theme choice shared by the theme script (runs before paint) and the switch.
 * The saved value is "light", "dark" or "system" (follow the device).
 */
/**
 * shortcut: the theme switch is put away for now (owner, 28 Dec 2026), so the store follows the phone or computer and a
 * theme picked before is not read. True brings back the switch, the picked themes and the season's evening theme.
 */
export const THEME_SWITCH = false as boolean;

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

/** The theme this shopper picked, from a cookie string ("a=1; norave-theme=dark"), or null when they never did. */
export function savedTheme(cookie: string): ThemePreference | null {
  for (const part of cookie.split(";")) {
    const [k, v] = part.trim().split("=");
    if (k === THEME_COOKIE && isThemePreference(v)) return v;
  }
  return null;
}

/** The saved preference, or following the device. */
export const readThemeCookie = (cookie: string): ThemePreference => savedTheme(cookie) ?? "system";

/**
 * The inline script placed in <head>. It must stay tiny, dependency free and
 * in sync with the functions above (covered by theme.test.ts). `picks` reads the theme a shopper picked.
 */
export const themeScriptFor = (picks: boolean) =>
  `(function(){try{var d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)"),p="system",c=${picks ? 'document.cookie.split(";")' : "[]"};for(var i=0;i<c.length;i++){var kv=c[i].trim().split("=");if(kv[0]==="${THEME_COOKIE}"&&(kv[1]==="light"||kv[1]==="dark"||kv[1]==="system"))p=kv[1]}var a=function(){var t=p==="system"?(m.matches?"dark":"light"):p;d.setAttribute("data-theme",t);d.setAttribute("data-theme-pref",p)};a();m.addEventListener("change",function(){p=d.getAttribute("data-theme-pref")||p;if(p==="system")a()})}catch(e){}})();`;
export const themeScript = themeScriptFor(THEME_SWITCH);

/** On <html> while the season's evening theme is on for a shopper who never picked one. */
export const EVENING = "data-evening";

/**
 * While a season's look runs (W3): someone who never picked a theme opens in the dark one, before the first paint.
 * Nothing is saved, so the store is as it was when the season ends. The women's side keeps its own colours, so it is left
 * alone. Runs after the script above and the side's (lib/side), in step with setEvening.
 */
export const eveningScript = `(function(){try{if(/(?:^|;)\\s*${THEME_COOKIE}=(?:light|dark|system)\\s*(?:;|$)/.test(document.cookie))return;var d=document.documentElement;if(d.getAttribute("data-side")==="women")return;d.setAttribute("${EVENING}","");d.setAttribute("data-theme","dark");d.setAttribute("data-theme-pref","dark")}catch(e){}})();`;
