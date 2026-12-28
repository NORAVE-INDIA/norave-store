import Link from "next/link";

import { cn } from "@/lib/utils";

type WordmarkProps = {
  name: string;
  tagline?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  /** Where the lockup leads; null draws it without a link (a title, such as the phone menu's). */
  href?: string | null;
};

const sizes = {
  sm: { mark: "size-1.5", name: "text-[0.95rem]", tag: "text-[0.55rem]" },
  md: { mark: "size-2", name: "text-[1.15rem] sm:text-[1.35rem]", tag: "text-[0.6rem]" },
  lg: { mark: "size-2.5", name: "text-3xl sm:text-4xl", tag: "text-[0.7rem]" },
  // The new store's footer: the lockup across the page (design 5).
  xl: { mark: "size-3 md:size-4", name: "text-[clamp(2.25rem,11vw,10rem)]", tag: "text-[0.7rem]" },
} as const;

/** The brand lockup: a small solid diamond above the serif wordmark. */
export function Wordmark({ name, tagline, size = "md", className, href = "/" }: WordmarkProps) {
  const s = sizes[size];
  const inner = (
    <>
      <span aria-hidden className={cn("season-diamond rotate-45 bg-ink", s.mark)} />
      <span className={cn("tracking-wordmark font-wordmark uppercase leading-none", s.name)}>
        {name}
      </span>
      {tagline ? (
        <span className={cn("tracking-label uppercase leading-none text-muted-foreground", s.tag)}>
          {tagline}
        </span>
      ) : null}
    </>
  );
  const look = "inline-flex flex-col items-center gap-1.5 text-ink outline-none";
  if (href === null) return <span className={cn(look, className)}>{inner}</span>;
  return (
    <Link
      href={href}
      aria-label={`${name}, home`}
      className={cn(look, "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background", className)}
    >
      {inner}
    </Link>
  );
}
