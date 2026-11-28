import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown } from "@/components/shared/markdown";
import { NotifyJoin } from "@/features/notify/notify-join";
import type { SectionOf } from "@/lib/api/sections";
import type { NotifyWords } from "@/lib/notify-defaults";

/**
 * Notify me for every new batch, not one piece: a heading, the line on how the details are used and the form.
 * Words left empty in Mission Control fall back to the store's Notify me words, so the line is always there.
 * `page` is the address word of the page it is on ("home" for the home page), kept on the person it makes.
 */
export function SignupSection({ section, page, notify }: { section: SectionOf<"signup">; page: string; notify: NotifyWords }) {
  const headingId = `${section.id}-heading`;
  return (
    <section aria-labelledby={section.heading ? headingId : undefined} aria-label={section.heading ? undefined : "Notify me"} className="container-page py-16 md:py-24">
      <div className="mx-auto flex max-w-md flex-col gap-8 border-t border-border pt-12 md:pt-16">
        {section.heading ? (
          <HeadingRise as="h2" id={headingId} text={section.heading} className="text-center font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink" />
        ) : null}
        <NotifyJoin list={{ kind: "signup", slug: page }} button={section.button_label || notify.button} done={notify.done}>
          <Markdown text={section.body || notify.line} />
        </NotifyJoin>
      </div>
    </section>
  );
}
