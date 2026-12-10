import type { Site } from "./site";

/** How a collection page can be ordered. Featured is the order the owner set in Mission Control. */
export const SORTS = ["featured", "price_asc", "price_desc"] as const;
export type Sort = (typeof SORTS)[number];

export const SORT_OPTIONS: readonly { value: Sort; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "price_asc", label: "Price, low to high" },
  { value: "price_desc", label: "Price, high to low" },
];

/** What a shopper picked on a collection page. It lives in the page address and nowhere else. */
/** `offers`: only pieces on sale, their price below the MRP (the dock's Offers, Phase 19e). */
export type CollectionQuery = { sort: Sort; sizes: string[]; colours: string[]; available: boolean; offers: boolean };

export const DEFAULT_QUERY: CollectionQuery = { sort: "featured", sizes: [], colours: [], available: false, offers: false };

/** Cards per page: the first page and each one loaded while scrolling. */
export const PAGE_SIZE = 24;

/** The store API takes at most this many sizes or colours, each at most this long. */
const MAX_VALUES = 12;
const MAX_VALUE = 40;

export type Params = Record<string, string | string[] | undefined>;

function many(v: string | string[] | undefined): string[] {
  const all = (Array.isArray(v) ? v : v === undefined ? [] : [v]).map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= MAX_VALUE);
  return [...new Set(all)].slice(0, MAX_VALUES);
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The shopper's picks from the page address. Anything odd is dropped, so a hand edited address never breaks the page. */
export function readQuery(params: Params): CollectionQuery {
  const sort = first(params.sort) ?? "";
  const on = (v: string | string[] | undefined) => ["1", "true"].includes(first(v) ?? "");
  return {
    sort: (SORTS as readonly string[]).includes(sort) ? (sort as Sort) : "featured",
    sizes: many(params.size),
    colours: many(params.colour),
    available: on(params.available),
    offers: on(params.offers),
  };
}

/** Address parameters with repeated keys kept, in the shape readQuery takes. */
export function paramsOf(search: URLSearchParams): Params {
  const out: Record<string, string[]> = {};
  for (const [key, value] of search) (out[key] ??= []).push(value);
  return out;
}

export function hasFilters(q: CollectionQuery): boolean {
  return q.sizes.length > 0 || q.colours.length > 0 || q.available || q.offers;
}

/** How many filters in the filter panel are on, for its Filter button. Offers has its own chip, so it is not counted. */
export function filterCount(q: CollectionQuery): number {
  return q.sizes.length + q.colours.length + (q.available ? 1 : 0);
}

/** The picks as a query string in one fixed order (defaults left out), for the page address and the store API. */
export function queryString(q: CollectionQuery, extra: { cursor?: string; limit?: number } = {}): string {
  const s = new URLSearchParams();
  if (q.sort !== "featured") s.set("sort", q.sort);
  for (const size of q.sizes) s.append("size", size);
  for (const colour of q.colours) s.append("colour", colour);
  if (q.available) s.set("available", "1");
  if (q.offers) s.set("offers", "1");
  if (extra.cursor) s.set("cursor", extra.cursor);
  if (extra.limit) s.set("limit", String(extra.limit));
  return s.toString();
}

/** The value added to the list, or taken out when it is already in it. */
export function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Shorter searches show the recent searches instead of results. */
export const SEARCH_MIN = 2;
/** A whole spoken sentence fits: "black boots for a wedding, size 32, under five thousand". */
export const SEARCH_MAX = 160;

/** A search as the store API takes it: trimmed, single spaces, at most 160 characters. */
export function cleanSearch(q: string): string {
  return [...q.trim().replace(/\s+/g, " ")].slice(0, SEARCH_MAX).join("").trim();
}

/** Characters, not code units, so a search in any script counts the same. */
export function searchLength(q: string): number {
  return [...q].length;
}

/**
 * The name shoppers see for the page of every collection: the owner's own label on a menu or footer link to
 * /collections, else "Collections".
 */
export function collectionsLabel(site: Pick<Site, "nav" | "footer"> | null): string {
  return menuLabel(site, "/collections", "Collections");
}

/** The shop page's name: the label of its menu or footer link, else "Shop". */
export function shopLabel(site: Pick<Site, "nav" | "footer"> | null): string {
  return menuLabel(site, "/shop", "Shop");
}

function menuLabel(site: Pick<Site, "nav" | "footer"> | null, href: string, fallback: string): string {
  const links = site ? [...site.nav, ...site.footer.columns.flatMap((c) => c.links)] : [];
  return links.find((l) => l.href === href)?.label ?? fallback;
}
