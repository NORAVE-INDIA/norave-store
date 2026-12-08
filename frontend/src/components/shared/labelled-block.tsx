import { V2_LABEL } from "@/components/shared/solid-button";

/**
 * A part of a plain page (contact, your account): a small spaced label over a hairline, then its content. The label
 * names the part for screen readers too.
 */
export function LabelledBlock({ id, title, children, className = "" }: { id: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`grid scroll-mt-28 content-start gap-3 border-t border-border pt-6 ${className}`}>
      <h2 id={`${id}-title`} className={`tracking-label text-xs uppercase text-muted-foreground ${V2_LABEL}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}
