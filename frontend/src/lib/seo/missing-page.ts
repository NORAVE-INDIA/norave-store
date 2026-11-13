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

export type PageToCheck = { kind: "product"; slug: string } | { kind: "contact" };

export function pageToCheck(pathname: string): PageToCheck | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  if (path === "/contact") return { kind: "contact" };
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
  return !contact.email && !grievance?.name;
}

/** True only when the content is surely missing. An outage or odd answer is never a 404. */
export async function isMissingPage(pathname: string, ask: ApiAsk): Promise<boolean> {
  const page = pageToCheck(pathname);
  if (!page) return false;
  if (page.kind === "product") {
    const res = await ask(`/v1/products/${encodeURIComponent(page.slug)}`);
    return res?.status === 404;
  }
  const res = await ask("/v1/site");
  if (!res) return false;
  const code = asRecord(asRecord(res.body)?.error)?.code;
  if (code === "SITE_NOT_PUBLISHED") return true;
  if (res.status !== 200) return false;
  return contactIsEmpty(res.body) === true;
}
