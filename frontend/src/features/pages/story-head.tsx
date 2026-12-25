import { Breadcrumb } from "@/components/shared/breadcrumb";
import { HeadingRise } from "@/components/shared/heading-rise";
import { DOC_COLUMNS } from "@/components/sections/document-section";
import { updatedLabel } from "@/lib/document";
import { cn } from "@/lib/utils";

type Props = {
  /** The Journal's name, as the menu says it. */
  journal: string;
  /** YYYY-MM-DD. */
  date: string;
  /** The story's title, or null when a hero or a titled reading page opens it. */
  title: string | null;
  /** A reading page follows: stand over its words column and close to its title. */
  beside: boolean;
};

/** What opens a story: the way back to the Journal, and "Journal" with its day over the title. */
export function StoryHead({ journal, date, title, beside }: Props) {
  return (
    <header className="container-page pt-6 pb-10 md:pt-10 [&+.doc-article]:pt-0">
      <div className={cn(beside && DOC_COLUMNS)}>
        <div className={cn("grid justify-items-start gap-6 md:gap-10", beside && "lg:col-start-2")}>
          <Breadcrumb trail={[{ label: "Home", href: "/" }, { label: journal, href: "/journal" }]} />
          <p className="rule-label tracking-label text-[0.7rem] uppercase text-muted-foreground">
            <span>
              {journal} · <time dateTime={date}>{updatedLabel(date)}</time>
            </span>
          </p>
          {title ? <HeadingRise as="h1" text={title} immediate className="font-luxe max-w-[42rem] text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.05] font-light text-balance text-ink" /> : null}
        </div>
      </div>
    </header>
  );
}
