import { GoogleMark } from "@/components/brand/google-mark";

/**
 * Continue with Google, in Google's neutral style (its G mark, the page's own colours around it). A plain link to the
 * store's /auth/google route, which starts the sign in and sends the shopper to Google; a full page visit, never a
 * script, so it works with scripts still loading.
 */
export function GoogleButton({ next }: { next: string }) {
  const href = next === "/" ? "/auth/google" : `/auth/google?next=${encodeURIComponent(next)}`;
  return (
    <a
      href={href}
      className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-full border border-foreground/40 bg-background px-6 text-sm font-medium text-foreground transition-[border-color,scale] duration-(--duration-base) hover:border-foreground active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <GoogleMark className="size-5" />
      Continue with Google
    </a>
  );
}
