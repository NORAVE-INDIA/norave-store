/**
 * The store's own address for a photo from the media host (the /media route passes it through), so code on the page
 * that reads its pixels, like the loupe's sharpening, may use it. Anything not from the media host gives null.
 */
export function throughStore(src: string): string | null {
  if (src.startsWith("/media/")) return src;
  const base = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL ?? "").trim().replace(/\/+$/, "");
  if (!base || !src.startsWith(`${base}/`)) return null;
  const key = src.slice(base.length + 1);
  return key.includes("..") ? null : `/media/${key}`;
}
