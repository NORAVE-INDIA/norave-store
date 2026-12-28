import { ArrowLeft, ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { SectionCta } from "@/components/sections/section-cta";
import { SectionList, type SectionDraw } from "@/components/sections/section-list";
import { Breadcrumb } from "@/components/shared/breadcrumb";
import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import type { Page, Section, SectionOf, Story } from "@/lib/api/sections";
import { updatedLabel } from "@/lib/document";
import { lineWords } from "@/lib/markdown";
import type { NotifyWords } from "@/lib/notify-defaults";
import { cn } from "@/lib/utils";

import "@/styles/document.css";

type Text = SectionOf<"text">;
type Block = { kind: "spread"; photo: SectionOf<"photo"> | null; texts: Text[] } | { kind: "wide"; from: number; to: number };

/**
 * A story laid out like a magazine: the words that stand beside its cover, then a spread per photograph with the
 * words after it. Any other section (a piece, a list, a sign up) keeps the store's own full width drawing, between
 * the spreads.
 */
export function storyBlocks(sections: Section[]): { lead: Text[]; blocks: Block[] } {
  const lead: Text[] = [];
  const blocks: Block[] = [];
  sections.forEach((s, i) => {
    const last = blocks.at(-1);
    if (s.type === "photo") blocks.push({ kind: "spread", photo: s, texts: [] });
    else if (s.type === "text") {
      if (!last && lead.length === i) lead.push(s);
      else if (last?.kind === "spread") last.texts.push(s);
      else blocks.push({ kind: "spread", photo: null, texts: [s] });
    } else if (last?.kind === "wide") last.to = i + 1;
    else blocks.push({ kind: "wide", from: i, to: i + 1 });
  });
  return { lead, blocks };
}

const FRAME = "mx-auto max-w-[74rem]";
const SPREAD = "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-x-16 xl:gap-x-24";
const LABEL = "tracking-label text-[0.7rem] uppercase text-muted-foreground";

/**
 * A photograph at its own full shape, so a hat or a boot is never cut off.
 * shortcut: the space is held at 4:5, so a photo of another shape settles once as it loads; send sizes with the page when that shows.
 */
export function StoryPhoto({ image, alt, caption = "", priority = false, className }: { image: string; alt: string; caption?: string; priority?: boolean; className?: string }) {
  return (
    <figure className={className}>
      <Image src={image} alt={alt} width={960} height={1200} priority={priority} unoptimized className="h-auto w-full bg-surface v2:rounded-card" />
      {caption.trim() ? (
        <figcaption>
          <Markdown text={caption} className="mt-3 text-sm leading-relaxed text-pretty text-muted-foreground" />
        </figcaption>
      ) : null}
    </figure>
  );
}

/** The words of one part, in the house reading style: its label after a short rule, its heading, then the text. */
export function StoryWords({ text, part }: { text: Text; part: number }) {
  const { eyebrow, heading, body, cta, align } = text;
  const centre = align === "center";
  return (
    <section className={cn("grid gap-5", centre && "justify-items-center text-center")}>
      {eyebrow || heading ? (
        <div className={cn("grid w-full gap-4", heading && "border-t border-border-strong pt-5", centre && "justify-items-center")}>
          {eyebrow || part ? (
            <p className={cn("rule-label", LABEL)}>
              <span>{eyebrow ? <MarkdownLine text={eyebrow} /> : `Part ${String(part).padStart(2, "0")}`}</span>
            </p>
          ) : null}
          {heading ? <HeadingRise as="h2" text={lineWords(heading)} className="font-luxe text-[1.75rem] leading-[1.15] font-light text-balance text-ink" /> : null}
        </div>
      ) : null}
      <Markdown text={body} className={cn("text-[1.0625rem] leading-[1.75] text-pretty text-foreground", !centre && "doc-body")} />
      {cta ? (
        <div className="-mt-5">
          <SectionCta cta={cta} className="season-edge v2:rounded-full v2:bg-foreground v2:text-sm v2:font-medium v2:tracking-normal v2:text-background v2:normal-case" />
        </div>
      ) : null}
    </section>
  );
}

export type ArticleProps = {
  page: Page & { story: NonNullable<Page["story"]> };
  /** The page's sections, after the store left out the ones it does not draw. */
  sections: Section[];
  /** The Journal's name, as the menu says it. */
  journal: string;
  next: Story | null;
  notify?: NotifyWords;
  draw?: SectionDraw;
};

/** A Journal story: its cover and opening words side by side, its spreads, then the story to read next. */
export function StoryArticle({ page, sections, journal, next, notify, draw }: ArticleProps) {
  const { story } = page;
  const first = sections[0];
  // A hero opens the story by itself. A reading page gives the opening its title and keeps its own first line.
  const hero = first?.type === "hero";
  const reading = first?.type === "document" ? first : null;
  const shown = reading ? [{ ...reading, heading: "" }, ...sections.slice(1)] : sections;
  const title = reading?.heading.trim() || page.title;
  const lede = reading ? "" : story.excerpt || page.seo.description;
  const { lead, blocks } = storyBlocks(shown);
  const parts = shown.filter((s) => s.type === "text" && s.heading);
  const words = (texts: Text[]) => texts.map((t) => <StoryWords key={t.id} text={t} part={parts.length > 1 ? parts.indexOf(t) + 1 : 0} />);
  const day = (
    <p className={cn("rule-label", LABEL)}>
      <time dateTime={story.date}>{updatedLabel(story.date)}</time>
    </p>
  );
  return (
    <article className="story">
      <div className="container-page pt-6 md:pt-10">
        <div className={FRAME}>
          <Breadcrumb trail={[{ label: "Home", href: "/" }, { label: journal, href: "/journal" }]} />
          {hero ? (
            <div className="pt-4 pb-10">{day}</div>
          ) : (
            <div className={cn(SPREAD, "pt-4 pb-12 md:pt-8 md:pb-20 lg:grid-rows-[auto_1fr]")}>
              <header className="grid content-start justify-items-start gap-5 lg:col-start-2 lg:row-start-1">
                {day}
                <HeadingRise as="h1" text={title} immediate className="font-luxe text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.05] font-light text-balance text-ink" />
                {lede ? <p className="font-luxe text-[1.4rem] leading-[1.4] text-pretty text-foreground italic">{lede}</p> : null}
              </header>
              <StoryPhoto image={story.image} alt={story.alt} priority className="mt-8 lg:sticky lg:top-28 v2:lg:top-40 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-start" />
              {lead.length > 0 ? <div className="mt-10 grid content-start gap-10 lg:col-start-2 lg:row-start-2">{words(lead)}</div> : null}
            </div>
          )}
        </div>
      </div>
      {blocks.map((b, i) =>
        b.kind === "wide" ? (
          <SectionList key={i} sections={shown} page={page.slug} titled={!hero} notify={notify} from={b.from} to={b.to} draw={draw} />
        ) : (
          <div key={i} className="container-page pb-12 md:pb-20">
            {b.photo && b.texts.length > 0 ? (
              <div className={cn(FRAME, SPREAD)}>
                <StoryPhoto {...b.photo} className="lg:sticky lg:top-28 v2:lg:top-40 lg:self-start" />
                <div className="mt-10 grid content-start gap-10 lg:mt-0">{words(b.texts)}</div>
              </div>
            ) : (
              <div className="mx-auto grid max-w-[36rem] gap-10">{b.photo ? <StoryPhoto {...b.photo} /> : words(b.texts)}</div>
            )}
          </div>
        ),
      )}
      <StoryEnd next={next} />
    </article>
  );
}

/** What a finished story leads to: the next one with its cover, and the way back to them all. */
function StoryEnd({ next }: { next: Story | null }) {
  return (
    <nav aria-label="More stories" className="container-page pb-16 md:pb-24 v2:pb-28 v2:lg:pb-24">
      <div className={cn(FRAME, "grid justify-items-start gap-8 border-t border-border-strong pt-8 md:pt-12")}>
        {next ? (
          <Link href={`/pages/${next.slug}`} className="group flex items-center gap-5 outline-offset-4 md:gap-10">
            <span className="relative block aspect-[4/5] w-28 shrink-0 overflow-hidden bg-surface md:w-44 v2:rounded-card">
              <Image
                src={next.story.image}
                alt=""
                fill
                unoptimized
                sizes="(min-width: 768px) 176px, 112px"
                className="object-cover transition-transform duration-[1400ms] ease-(--ease-soft) motion-reduce:transition-none [@media(hover:hover)]:group-hover:scale-[1.04]"
                style={{ objectPosition: next.story.focus }}
              />
            </span>
            <span className="grid justify-items-start gap-3">
              <span className={LABEL}>Next story</span>
              <span className="font-luxe text-2xl leading-snug font-light text-balance text-ink md:text-4xl">{next.title}</span>
              <ArrowRight aria-hidden strokeWidth={1.5} className="size-5 text-foreground transition-transform duration-(--duration-base) motion-reduce:transition-none [@media(hover:hover)]:group-hover:translate-x-1" />
            </span>
          </Link>
        ) : null}
        <Link href="/journal" className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground underline decoration-current/40 underline-offset-4 transition-[text-decoration-color] duration-(--duration-base) hover:decoration-current">
          <ArrowLeft aria-hidden strokeWidth={1.5} className="size-4" />
          All stories
        </Link>
      </div>
    </nav>
  );
}
