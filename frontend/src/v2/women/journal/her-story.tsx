import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { SectionList } from "@/components/sections/section-list";
import { HeadingRise } from "@/components/shared/heading-rise";
import { type ArticleProps, StoryPhoto, StoryWords } from "@/features/pages/story-article";
import type { Section, SectionOf } from "@/lib/api/sections";
import { updatedLabel } from "@/lib/document";
import { HERS } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { LABEL } from "../../look";
import { HER_ARROW, HER_TITLE } from "../kit";
import { ReadingRibbon } from "./reading-ribbon";

type Run = { kind: "read"; parts: (SectionOf<"text"> | SectionOf<"photo">)[] } | { kind: "wide"; from: number; to: number };

/** A story as she reads it: words and photos together on one plate, and any other section (a piece, a list) across the page between plates. */
export function herRuns(sections: Section[]): Run[] {
  const runs: Run[] = [];
  sections.forEach((s, i) => {
    const last = runs.at(-1);
    if (s.type === "text" || s.type === "photo") {
      if (last?.kind === "read") last.parts.push(s);
      else runs.push({ kind: "read", parts: [s] });
    } else if (last?.kind === "wide") last.to = i + 1;
    else runs.push({ kind: "wide", from: i, to: i + 1 });
  });
  return runs;
}

/** A women's story: the title over its cover in the house curve, the words on a plate with a satin bookmark, then the next story. */
export function HerStory({ page, sections, journal, next, notify, draw }: ArticleProps) {
  const { story } = page;
  const reading = sections[0]?.type === "document" ? sections[0] : null;
  const shown = reading ? [{ ...reading, heading: "" }, ...sections.slice(1)] : sections;
  const title = reading?.heading.trim() || page.title;
  const lede = reading ? "" : story.excerpt || page.seo.description;
  const runs = herRuns(shown);
  const parts = shown.filter((s) => s.type === "text" && s.heading);
  return (
    <article className="container-page flex flex-col gap-10 pt-6 pb-28 md:gap-14 md:pt-10 lg:pb-24">
      <Link href={HERS.journal} className={cn(LABEL, "group -ml-2 inline-flex min-h-11 w-max items-center gap-2 rounded-full px-2 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
        <ArrowLeft aria-hidden strokeWidth={1.75} className="size-4 transition-transform duration-200 ease-snap motion-reduce:transition-none [@media(hover:hover)]:group-hover:-translate-x-0.5" />
        {journal}
      </Link>
      <header className="mx-auto max-w-4xl text-center">
        <HeadingRise as="h1" immediate text={title} className={cn("text-[clamp(2.75rem,6.4vw,5.75rem)]", HER_TITLE)} />
        <p className={cn(LABEL, "mt-5 text-foreground")}>
          <time dateTime={story.date}>{updatedLabel(story.date)}</time>
        </p>
      </header>
      <div className="drop-shadow-(--her-shadow)">
        <div className="relative aspect-[4/5] overflow-hidden bg-surface [clip-path:url(#her-curve)] md:aspect-[2/1] md:[clip-path:url(#her-curve-wide)]">
          <Image src={story.image} alt={story.alt} fill priority unoptimized sizes="100vw" className="object-cover" style={{ objectPosition: story.focus }} /> {/* the point Mission Control keeps in view */}
        </div>
      </div>
      {lede && runs[0]?.kind !== "read" ? <Lede text={lede} /> : null}
      {runs.map((run, i) =>
        run.kind === "wide" ? (
          <div key={i} className="-mx-(--gutter)">
            <SectionList sections={shown} page={page.slug} titled notify={notify} from={run.from} to={run.to} draw={draw} side="women" />
          </div>
        ) : (
          <ReadingRibbon key={i}>
            {i === 0 && lede ? <Lede text={lede} /> : null}
            {run.parts.map((s) => (s.type === "photo" ? <StoryPhoto key={s.id} {...s} /> : <StoryWords key={s.id} text={s} part={parts.length > 1 ? parts.indexOf(s) + 1 : 0} />))}
          </ReadingRibbon>
        ),
      )}
      {next ? (
        <nav aria-label="More stories" className="flex justify-center">
          <Link href={`/pages/${next.slug}`} className="group flex min-h-14 max-w-full items-center gap-4 rounded-full bg-(--plate) py-2 pr-6 pl-2.5 outline-none transition-[scale] duration-120 ease-snap active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring">
            <Image src={next.story.image} alt="" width={48} height={48} unoptimized className="size-12 flex-none rounded-full object-cover" style={{ objectPosition: next.story.focus }} />
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">Next story</span>
              <span className="block font-luxe text-xl leading-tight font-medium text-foreground">{next.title}</span>
            </span>
            <ArrowRight aria-hidden strokeWidth={1.75} className={cn(HER_ARROW, "size-5 text-foreground")} />
          </Link>
        </nav>
      ) : null}
    </article>
  );
}

const Lede = ({ text }: { text: string }) => <p className="mx-auto max-w-3xl font-luxe text-2xl leading-snug text-pretty text-foreground italic md:text-3xl">{text}</p>;
