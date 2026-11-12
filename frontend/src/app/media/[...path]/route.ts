/**
 * Product photos passed through from the media bucket, so the 3D trending rail
 * can draw them (a canvas may only read pictures from its own address). Only
 * the bucket's own variant files are allowed, nothing else can be fetched.
 */

const VARIANT = /^media\/[0-9a-f-]{36}\/v\d+-[0-9a-f]{8}\/[0-9a-z]{2,8}\/\d{2,4}\.(webp|jpg)$/;

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
  const key = (await params).path.join("/");
  if (!base || !VARIANT.test(key)) return new Response(null, { status: 404 });
  const res = await fetch(`${base}/${key}`, { signal: AbortSignal.timeout(8000), cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.body) return new Response(null, { status: res?.status === 404 ? 404 : 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "image/webp",
      // Variant keys carry their version, so a file never changes.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
