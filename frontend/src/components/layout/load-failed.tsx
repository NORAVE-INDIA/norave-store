import { RetryButton } from "./retry-button";

/** The page's content could not be fetched just now: one plain line and a way to try again. */
export function LoadFailed({ title }: { title: string }) {
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
      <h1 className="font-luxe text-4xl text-ink">{title}</h1>
      <p className="text-muted-foreground">Please try again in a moment.</p>
      <RetryButton />
    </section>
  );
}
