/**
 * Checks the store's own /api routes make before they trust a request: it came from this site's own pages, it says
 * it is JSON, and its body is small. They keep the open internet from posting straight to the routes.
 */

/** True when the request is this site's own page talking to it: same origin, never a form posted from another site. */
export function isSameSite(headers: Headers): boolean {
  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite) return fetchSite === "same-origin";
  // An older browser sends no Sec-Fetch-Site: its Origin must be this site's own address.
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** True when the request says its body is JSON. */
export function isJson(headers: Headers): boolean {
  return /^application\/json\s*(;|$)/i.test(headers.get("content-type") ?? "");
}

/**
 * Reads the body as text, never more than `max` bytes. The announced length is checked first, and the stream is
 * cancelled the moment it passes the limit, so a huge body is never held in memory. Returns null when it is too big.
 */
export async function readLimited(request: Request, max: number): Promise<string | null> {
  const bytes = await readLimitedBytes(request, max);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

/** readLimited for a body that is not text, such as a voice recording. */
export async function readLimitedBytes(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const announced = Number(request.headers.get("content-length"));
  if (Number.isFinite(announced) && announced > max) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return all;
}
