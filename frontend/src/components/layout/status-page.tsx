import { Ornament } from "@/components/shared/ornament";
// Theme switch hidden (owner, 19 Nov 2026): the store always follows the device theme. To bring it back, uncomment it here and restore the cookie loop in lib/theme/theme.ts.
// import { ThemeSwitch } from "@/components/shared/theme-switch";

type StatusPageProps = {
  eyebrow?: string;
  title: React.ReactNode;
  body: React.ReactNode;
  action?: React.ReactNode;
  reference?: string;
};

/**
 * Full page message used when there is no store content to show: not yet
 * published, closed from Mission Control (opening soon or back shortly), the
 * service is unreachable, or an unexpected error.
 */
export function StatusPage({ eyebrow, title, body, action, reference }: StatusPageProps) {
  return (
    <main id="main" className="flex min-h-dvh flex-col">
      <div className="container-page flex flex-1 flex-col items-center justify-center py-20 text-center">
        <span aria-hidden className="mb-10 size-2 rotate-45 bg-ink" />
        {eyebrow ? <p className="tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground">{eyebrow}</p> : null}
        <h1 className="max-w-2xl font-display text-[clamp(2rem,6vw,3.75rem)] leading-tight text-balance text-ink">{title}</h1>
        <Ornament className="my-8" />
        <div className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground">{body}</div>
        {action ? <div className="mt-10">{action}</div> : null}
        {reference ? <p className="mt-8 font-mono text-[0.7rem] text-muted-foreground">Reference {reference}</p> : null}
      </div>
      {/* <div className="container-page flex justify-center pb-8">
        <ThemeSwitch side="top" align="center" />
      </div> */}
    </main>
  );
}
