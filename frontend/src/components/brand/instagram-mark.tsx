/**
 * Instagram's glyph (rounded square, lens, flash dot), drawn in the store's own line style and the theme's colour,
 * so the store never loads anything from Instagram.
 */
export function InstagramMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className}>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** True for a link to Instagram, so its chip can carry the glyph. */
export function isInstagram(href: string): boolean {
  try {
    const host = new URL(href).hostname;
    return host === "instagram.com" || host.endsWith(".instagram.com");
  } catch {
    return false;
  }
}
