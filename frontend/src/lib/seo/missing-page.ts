/**
 * Pages that must answer a real 404 when their content is missing.
 *
 * The root layout streams the shell inside Suspense, so by the time a page
 * calls notFound() the 200 status has already gone out (a "soft 404" that
 * search engines may keep in their index). The proxy asks the API first, with
 * this helper, and rewrites a missing page to a path that does not exist.
 */

export type ApiAnswer = { status: number; body: unknown };
/** Asks the store API for a path. Null means it could not be reached. */
export type ApiAsk = (path: string) => Promise<ApiAnswer | null>;

export type PageToCheck =
  | { kind: "product"; slug: string }
  | { kind: "page"; slug: string }
  | { kind: "collection"; slug: string }
  | { kind: "collections" }
  | { kind: "journal" }
  | { kind: "contact" };

export function pageToCheck(pathname: string): PageToCheck | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  if (path === "/contact") return { kind: "contact" };
  if (path === "/collections") return { kind: "collections" };
  if (path === "/journal") return { kind: "journal" };
  const page = /^\/pages\/([^/]+)$/.exec(path);
  if (page) return { kind: "page", slug: page[1] };
  const collection = /^\/collections\/([^/]+)$/.exec(path);
  if (collection) return { kind: "collection", slug: collection[1] };
  const match = /^\/products\/([^/]+)$/.exec(path);
  return match ? { kind: "product", slug: match[1] } : null;
}

const asRecord = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

/** A site answer with no contact block counts as empty, as the contact page's own default does. */
function contactIsEmpty(body: unknown): boolean | null {
  const site = asRecord(body);
  if (!site) return null;
  const contact = asRecord(site.contact);
  if (!contact) return true;
  const grievance = asRecord(contact.grievance);
  return !contact.email && !grievance?.name && !grievance?.email;
}

/** True only when the content is surely missing. An outage or odd answer is never a 404. */
export async function isMissingPage(pathname: string, ask: ApiAsk): Promise<boolean> {
  const page = pageToCheck(pathname);
  if (!page) return false;
  if (page.kind === "product") {
    const res = await ask(`/v1/products/${encodeURIComponent(page.slug)}`);
    return res?.status === 404;
  }
  if (page.kind === "page") {
    // Only a 404 means missing. A hidden page is a 404 from the API too.
    const res = await ask(`/v1/pages/${encodeURIComponent(page.slug)}`);
    return res?.status === 404;
  }
  if (page.kind === "collection") {
    // One card is enough to know the collection is live.
    const res = await ask(`/v1/collections/${encodeURIComponent(page.slug)}?limit=1`);
    return res?.status === 404;
  }
  if (page.kind === "collections") {
    // The page of every collection is missing only while the store has none.
    const res = await ask("/v1/collections");
    const list = asRecord(res?.body)?.collections;
    return res?.status === 200 && Array.isArray(list) && list.length === 0;
  }
  if (page.kind === "journal") {
    // The Journal is missing only while no page on the store is a story.
    const res = await ask("/v1/pages");
    const list = asRecord(res?.body)?.pages;
    return res?.status === 200 && Array.isArray(list) && !list.some((p) => asRecord(p)?.story);
  }
  const res = await ask("/v1/site");
  if (!res) return false;
  const code = asRecord(asRecord(res.body)?.error)?.code;
  if (code === "SITE_NOT_PUBLISHED") return true;
  if (res.status !== 200) return false;
  return contactIsEmpty(res.body) === true;
}
