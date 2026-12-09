import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown } from "@/components/shared/markdown";
import { NotifyJoin } from "@/features/notify/notify-join";
import type { SectionOf } from "@/lib/api/sections";
import { type NotifyWords, SIGNUP_DEFAULTS } from "@/lib/notify-defaults";

/**
 * Notify me for every new batch, not one piece: a heading, the line on how the details are used and the form.
 * Words left empty in Mission Control fall back to the signup's own words, so the line is always there; the thank
 * you line is the store's Notify me one. `page` is the address word of the page it is on ("home" for the home page),
 * kept on the person; empty in a draft preview, where the form is not live so nobody signs up by testing it.
 */
export function SignupSection({ section, page, notify }: { section: SectionOf<"signup">; page: string; notify: NotifyWords }) {
  const headingId = `${section.id}-heading`;
  return (
    <section aria-labelledby={section.heading ? headingId : undefined} aria-label={section.heading ? undefined : "Notify me"} className="container-page py-16 md:py-24">
      <div className="mx-auto flex max-w-md flex-col gap-8 border-t border-border pt-12 md:pt-16">
        {section.heading ? (
          <HeadingRise as="h2" id={headingId} text={section.heading} className="text-center font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink" />
        ) : null}
        {page ? (
          <NotifyJoin
            list={{ kind: "signup", slug: page }}
            button={section.button_label || SIGNUP_DEFAULTS.button}
            done={notify.done}
            offers={section.offers ? section.offers_label || SIGNUP_DEFAULTS.offers : ""}
          >
            <Markdown text={section.body || (section.offers ? SIGNUP_DEFAULTS.lineWithOffers : SIGNUP_DEFAULTS.line)} />
          </NotifyJoin>
        ) : (
          <div className="flex flex-col gap-3 text-sm leading-relaxed text-pretty text-muted-foreground">
            <Markdown text={section.body || SIGNUP_DEFAULTS.line} />
            <p>The form works on the live store, not in a preview.</p>
          </div>
        )}
      </div>
    </section>
  );
}
