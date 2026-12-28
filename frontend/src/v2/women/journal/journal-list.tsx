import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { Story } from "@/lib/api/sections";
import { updatedLabel } from "@/lib/document";
import { cn } from "@/lib/utils";

import { LABEL } from "../../look";
import { HER_ARROW, HER_ZOOM } from "../kit";
import { RIBBON } from "./ribbon";

type Level = "h2" | "h3";
const wordsOf = ({ story, seo }: Story) => story.excerpt || seo.description;

/** The newest story as a cover: a wide photo in the house curve, a satin bookmark hanging from its edge, the title on a plate laid across it. */
export function JournalLead({ page, level: Title = "h2", priority }: { page: Story; level?: Level; priority?: boolean }) {
  const { story } = page;
  const words = wordsOf(page);
  return (
    <Link href={`/pages/${page.slug}`} className="group relative block rounded-[2rem] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-transparent">
      <div className="drop-shadow-(--her-shadow)">
        <div className="relative aspect-square overflow-hidden bg-surface [clip-path:url(#her-curve)] md:aspect-[16/9] md:[clip-path:url(#her-curve-wide)]">
          <Image
            src={story.image}
            alt={story.alt}
            fill
            priority={priority}
            unoptimized
            sizes="100vw"
            className={cn("object-cover [@media(hover:hover)]:group-hover:scale-[1.025]", HER_ZOOM)}
            style={{ objectPosition: story.focus }} // the point Mission Control keeps in view
          />
          <Image {...RIBBON} alt="" className="pointer-events-none absolute -top-4 right-[11%] w-9 drop-shadow-lg transition-transform duration-500 ease-out motion-reduce:transition-none md:right-[14%] md:w-13 [@media(hover:hover)]:group-hover:translate-y-3" />
        </div>
      </div>
      <div className="relative z-10 mx-3 -mt-20 rounded-[1.6rem] bg-(--plate-solid) p-6 md:absolute md:right-[7%] md:-bottom-10 md:m-0 md:max-w-[30rem] md:p-9">
        <p className={cn(LABEL, "text-muted-foreground")}>
          <time dateTime={story.date}>{updatedLabel(story.date)}</time>
        </p>
        <Title className="mt-3 font-luxe text-[clamp(2rem,3.6vw,3.4rem)] leading-[0.98] font-light text-balance text-foreground italic">{page.title}</Title>
        {words ? <p className="mt-3 text-base leading-relaxed text-pretty text-muted-foreground">{words}</p> : null}
        <span className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-foreground">
          Read the story
          <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
        </span>
      </div>
    </Link>
  );
}

/** The other stories as an index: a small curved photo, the title, the first words and the day. */
export function JournalIndex({ pages, level: Title = "h2" }: { pages: Story[]; level?: Level }) {
  if (pages.length === 0) return null;
  return (
    <ul className="list-none rounded-[1.6rem] bg-(--plate) px-4 md:px-8">
      {pages.map((page) => {
        const { story } = page;
        const words = wordsOf(page);
        return (
          <li key={page.slug} className="border-b border-border last:border-0">
            <Link href={`/pages/${page.slug}`} className="group grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-4 rounded-xl py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[8rem_minmax(0,1fr)_auto] md:gap-8 md:py-6">
              <span className="relative block aspect-[3/4] overflow-hidden bg-surface [clip-path:url(#her-curve)]">
                {/* The link is named by its words. */}
                <Image src={story.image} alt="" fill unoptimized sizes="(min-width: 768px) 128px, 88px" className={cn("object-cover [@media(hover:hover)]:group-hover:scale-[1.05]", HER_ZOOM)} style={{ objectPosition: story.focus }} />
              </span>
              <div>
                <Title className="font-luxe text-[1.6rem] leading-[1.02] font-medium text-balance text-foreground md:text-4xl md:font-light">{page.title}</Title>
                {words ? <span className="mt-2 block text-sm leading-relaxed text-pretty text-muted-foreground max-md:line-clamp-2 md:max-w-lg md:text-base">{words}</span> : null}
                <time dateTime={story.date} className={cn(LABEL, "mt-2.5 block text-muted-foreground")}>
                  {updatedLabel(story.date)}
                </time>
              </div>
              <ArrowRight aria-hidden strokeWidth={1.5} className={cn(HER_ARROW, "hidden size-6 text-foreground md:block")} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
