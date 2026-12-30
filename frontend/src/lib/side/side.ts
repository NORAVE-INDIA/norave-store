/**
 * The two sides of the store (WOMENS-STORE-PLAN.md, section 6): which one a page opens on, asked in one place by the
 * script before paint, the header, the menus and proxy.ts. The page's address decides first, then what the page is
 * about (a piece made for women), then the side this shopper was on.
 */
export type Side = "men" | "women";
/** Mission Control's switch: nobody, the team's own devices, or everyone. */
export type WomenState = "off" | "team" | "everyone";

/** The side someone picked with the switch, kept for 180 days; this visit's side has the same name in the tab's own store. */
export const SIDE_KEY = "norave-side";
export const SIDE_DAYS = 180;
/** Said by proxy.ts to a good team device while only the team sees her side. It opens nothing by itself: /women asks again. */
export const TEAM_SIDE_COOKIE = "norave-side-team";

/** Her four pages. Anything else under /women is no page of ours. */
export const HERS = { home: "/women", shop: "/women/shop", lookbook: "/women/lookbook", journal: "/women/journal" } as const;
/** His Lookbook. His other pages are the store's own: /, /shop and /journal. */
export const HIS_LOOKBOOK = "/lookbook";

/** What each side is called on screen. */
export const SIDE_NAME: Record<Side, string> = { men: "Men", women: "Women" };
export const otherSide = (side: Side): Side => (side === "women" ? "men" : "women");

export const isSide = (v: unknown): v is Side => v === "men" || v === "women";

export function underWomen(path: string): boolean {
  return path === HERS.home || path.startsWith(`${HERS.home}/`);
}

/** The side an address says by itself, or null when it is for either (a product, the bag, a page). */
export function sideOfAddress(path: string, said: string | null): Side | null {
  if (underWomen(path)) return "women";
  if (path === "/" || path === "/shop" || path === "/journal" || path === HIS_LOOKBOOK) return "men";
  return isSide(said) && /^\/(search|collections|preview)(\/|$)/.test(path) ? said : null;
}

/** His half on its own, once everyone can reach hers. Until then the store has no sides and shows everything. */
export const hisSide = (state: WomenState): Side | undefined => (state === "everyone" ? "men" : undefined);

/** The side an address asks for (for=women), once her side is open to anyone at all; nothing else in it counts. */
export function askedSide(v: string | string[] | undefined, state: WomenState | undefined): Side | undefined {
  const said = Array.isArray(v) ? v[0] : v;
  return state && state !== "off" && isSide(said) ? said : undefined;
}

/** A store API address asking for one side's half; without a side it is the whole store. */
export function askSide(path: string, side: Side | undefined): string {
  return side ? `${path}${path.includes("?") ? "&" : "?"}for=${side}` : path;
}

/** The address with the side on it, for the pages that show either: search and the collections. */
export function withSide(href: string, side: Side | null): string {
  if (!side || !/^\/(search|collections)([/?]|$)/.test(href) || /[?&]for=/.test(href)) return href;
  return `${href}${href.includes("?") ? "&" : "?"}for=${side}`;
}

/**
 * Where the switch leads: the same page on the other side when it has one, else that side's front page. On the side
 * already open it stays, so a second tap changes nothing. `search` is the address's own, without its question mark, and
 * `menus` the pages both menus lead to, as a Lookbook or Journal with nothing on it is in neither (lib/side/menus.ts).
 */
export function acrossHref(to: Side, path: string, search: string, menus: readonly string[]): string {
  if (/^\/(search|collections)(\/|$)/.test(path)) {
    const q = new URLSearchParams(search);
    q.set("for", to);
    return `${path}?${q}`;
  }
  if (path === "/shop" || path === HERS.shop) return to === "women" ? HERS.shop : "/shop";
  if (path === "/journal" || path === HERS.journal) return to === "men" ? "/journal" : menus.includes(HERS.journal) ? HERS.journal : HERS.home;
  if (path === HIS_LOOKBOOK || path === HERS.lookbook) {
    const there = to === "women" ? HERS.lookbook : HIS_LOOKBOOK;
    if (path === there || menus.includes(there)) return there;
  }
  return to === "women" ? HERS.home : "/";
}

/**
 * Before the first paint: shows the switch to whoever may use it and opens the page in its own colours. The page from
 * the server is the same for everybody. In step with sideOfAddress and settleSide (side.test.ts runs both).
 */
export const sideScript = (state: WomenState) =>
  `(function(){try{var d=document.documentElement;if(${JSON.stringify(state)}==="team"&&!/(?:^|;\\s*)${TEAM_SIDE_COOKIE}=1(?:;|$)/.test(document.cookie))return;d.setAttribute("data-women","");var p=location.pathname,f=new URLSearchParams(location.search).get("for"),s=/^\\/women(\\/|$)/.test(p)?"women":/^\\/(shop|journal|lookbook)?$/.test(p)?"men":(f==="men"||f==="women")&&/^\\/(search|collections|preview)(\\/|$)/.test(p)?f:null;if(!s){try{s=sessionStorage.getItem("${SIDE_KEY}")}catch(e){}s=s||(/(?:^|;\\s*)${SIDE_KEY}=(men|women)(?:;|$)/.exec(document.cookie)||[])[1]}d.setAttribute("data-side",s==="women"?"women":"men")}catch(e){}})();`;

/** For a page about one side (a women's piece, a women's story): runs where the page is drawn, after the script above. */
export const pageSideScript = (side: Side) => `(function(){var d=document.documentElement;if(d.hasAttribute("data-women"))d.setAttribute("data-side","${side}")})();`;

/** For the first paint of an address under /women, which only opens to someone who may see it (proxy.ts). */
export const herAddressScript = `(function(){if(/^\\/women(\\/|$)/.test(location.pathname))document.documentElement.setAttribute("data-side","women")})();`;
