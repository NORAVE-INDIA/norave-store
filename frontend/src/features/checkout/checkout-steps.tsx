import { V2_LABEL } from "@/components/shared/solid-button";

export type CheckoutStep<T extends string = string> = { id: T; title: string };

/** Checkout's three steps as the new store names them, for the pages before checkout itself (U1). */
export const CHECKOUT_STEPS: readonly CheckoutStep[] = [
  { id: "you", title: "You" },
  { id: "address", title: "Address" },
  { id: "pay", title: "Pay" },
];

const PILL = "inline-flex min-h-11 items-center rounded-full border px-4 uppercase transition-colors duration-(--duration-base)";
const NOW = "border-foreground bg-foreground text-background";

/**
 * The new store's checkout steps as numbered pills (19h2), the open one in ink. With onGo they are buttons, each step a
 * tap away (checkout itself); without, they only say where the shopper is, so sign in and the welcome from checkout
 * read as checkout's first step (U1), with the steps ahead greyed and not tappable.
 */
export function CheckoutStepPills<T extends string>({
  steps,
  current,
  onGo,
  busy = false,
  id,
}: {
  steps: readonly CheckoutStep<T>[];
  current: T;
  onGo?: (id: T) => void;
  busy?: boolean;
  id?: string;
}) {
  return (
    <ol id={id} aria-label="Checkout steps" className={`tracking-label flex scroll-mt-32 flex-wrap gap-2 text-xs uppercase ${V2_LABEL}`}>
      {steps.map((st, i) => {
        const now = current === st.id;
        const label = (
          <>
            <span className="mr-2 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
            {st.title}
          </>
        );
        return (
          <li key={st.id}>
            {onGo ? (
              <button
                type="button"
                aria-current={now ? "step" : undefined}
                disabled={busy && !now}
                onClick={() => onGo(st.id)}
                className={`${PILL} disabled:opacity-50 ${now ? NOW : "border-border text-foreground hover:border-foreground"}`}
              >
                {label}
              </button>
            ) : (
              <span aria-current={now ? "step" : undefined} className={`${PILL} ${now ? NOW : "border-border text-muted-foreground"}`}>
                {label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
