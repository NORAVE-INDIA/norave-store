import Link from "next/link";

/** The quiet link under a shortened list of pieces to the shop page, where every piece is. */
export function ViewAllLink({ label }: { label: string }) {
  return (
    <div className="mt-12 flex justify-center md:mt-16">
      <Link
        href="/shop"
        className="tracking-label inline-flex min-h-11 items-center border-b border-foreground text-xs uppercase text-foreground transition-opacity duration-(--duration-base) hover:opacity-60 motion-reduce:transition-none"
      >
        {label}
      </Link>
    </div>
  );
}
