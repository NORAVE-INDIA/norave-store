/**
 * Product photos and clothing rail 3D models passed through from the media
 * bucket, so the 3D rails can draw them (a canvas may only read files from its
 * own address). Only the bucket's own variant and model files are allowed,
 * nothing else can be fetched.
 */

const VARIANT = /^media\/[0-9a-f-]{36}\/v\d+-[0-9a-f]{8}\/[0-9a-z]{2,8}\/\d{2,4}\.(webp|jpg)$/;
const MODEL = /^models\/[0-9a-f-]{36}\/[0-9a-f]{16}\.glb$/;

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").replace(/\/+$/, "");
  const key = (await params).path.join("/");
  const model = MODEL.test(key);
  if (!base || !(model || VARIANT.test(key))) return new Response(null, { status: 404 });
  // The limit covers the whole download, and a 3D model is far larger than a photo.
  const res = await fetch(`${base}/${key}`, { signal: AbortSignal.timeout(model ? 60_000 : 8000), cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.body) return new Response(null, { status: res?.status === 404 ? 404 : 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": model ? "model/gltf-binary" : (res.headers.get("Content-Type") ?? "image/webp"),
      // Variant and model keys carry their version or hash, so a file never changes.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
