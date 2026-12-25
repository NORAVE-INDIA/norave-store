import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { MouseEvent } from "react";

import type { StoryHit } from "@/lib/api/collections";
import { updatedLabel } from "@/lib/document";
import { cn } from "@/lib/utils";

type Props = {
  stories: StoryHit[];
  /** Closes the search that holds them. */
  onOpen?: (e: MouseEvent) => void;
  /** Takes the search sheet's place in history. */
  replace?: boolean;
  className?: string;
};

/** The Journal's stories that match a search, under the pieces, in either store's look. */
export function StoryRows({ stories, onOpen, replace = false, className }: Props) {
  if (stories.length === 0) return null;
  return (
    <section aria-label="Stories" className={cn("flex flex-col gap-2.5", className)}>
      <h2 className="tracking-label text-[0.7rem] text-muted-foreground uppercase v2:px-1 v2:text-[0.66rem] v2:font-semibold v2:tracking-[0.16em]">Stories</h2>
      <ul className="list-none divide-y divide-border border-y border-border v2:overflow-hidden v2:rounded-card v2:border-0 v2:bg-card">
        {stories.map((s) => (
          <li key={s.slug}>
            <Link
              href={`/pages/${s.slug}`}
              replace={replace}
              onClick={onOpen}
              className="group flex items-center gap-4 py-3 outline-offset-2 transition-colors duration-200 v2:gap-3.5 v2:p-2.5 v2:pr-4 v2:outline-none v2:hover:bg-foreground/[0.03] v2:focus-visible:bg-foreground/[0.05]"
            >
              <span className="relative block aspect-[4/5] w-14 shrink-0 overflow-hidden bg-surface v2:rounded-inner">
                <Image src={s.image} alt="" fill unoptimized sizes="56px" className="object-cover" style={{ objectPosition: s.focus }} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="font-luxe text-lg leading-snug text-balance text-foreground">{s.title}</span>
                <time dateTime={s.date} className="text-sm text-muted-foreground tabular-nums">
                  {updatedLabel(s.date)}
                </time>
              </span>
              <ArrowRight aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-snap group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
