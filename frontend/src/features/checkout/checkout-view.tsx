"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Markdown } from "@/components/shared/markdown";
import { NOTE, SOLID_BUTTON, TEXT_BUTTON, V2_LABEL } from "@/components/shared/solid-button";
import { goSignInAgain, goTo, sendAccount } from "@/features/account/send";
import { MERGE_FULL_NOTE } from "@/features/bag/bag-provider";
import {
  type Address,
  doneSchema,
  type Summary,
  windowSchema,
} from "@/lib/api/checkout";
import type { CheckoutWords } from "@/lib/checkout-words";
import { formatPrice } from "@/lib/format/price";

import { AddressForm } from "./address-form";
import { AddressPicker, NotYou, Step } from "./checkout-parts";
import { OrderBar, OrderCard, PlanSum } from "./order-card";
import { openRazorpay } from "./pay-window";
import { minutesAndSeconds, usePayAgain } from "./use-pay-again";
import { TestWindow } from "./test-window";
import { useCheckoutSteps } from "./use-checkout-steps";
import { ButtonIcon } from "@/components/shared/button-icon";

const NOTHING_CHARGED = "Nothing was charged, so you can try again.";

/**
 * A new key for one checkout: a double tap or a retried request with it makes one order. 32 hex characters from
 * getRandomValues, not randomUUID: a phone on the Wi-Fi address (plain http, not localhost) has no randomUUID.
 */
export function newKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The first address to offer: the one the shopper marked first, else the most recently used (the API sends it first). */
function firstChoice(list: Address[]): string {
  return (list.find((a) => a.is_default) ?? list[0])?.id ?? "";
}

/**
 * Checkout in three steps beside the bag: who is ordering, where it goes, and Pay. The total and every price come
 * from the store; the page only carries the shopper's choice and the payment window's ids, and paid is decided on
 * the server.
 */
export function CheckoutView({
  summary,
  brand,
  words,
  mergeFull = false,
  stepped = false,
}: {
  summary: Summary;
  brand: string;
  words: CheckoutWords;
  mergeFull?: boolean;
  /** The new store: one step open at a time (Address, then Pay), the browser Back going to the step before. */
  stepped?: boolean;
}) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(summary.addresses);
  const [leaving, setLeaving] = useState(false);
  const [chosen, setChosen] = useState(() => firstChoice(summary.addresses));
  const [editing, setEditing] = useState<"new" | string | null>(
    summary.addresses.length === 0 ? "new" : null,
  );
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const [test, setTest] = useState<{
    order: string;
    provider: string;
    amount: number;
  } | null>(null);
  const [choosing, setChoosing] = useState(false);
  // A code was added or taken away: the order is read again, and Pay waits for the new total.
  const [repricing, reprice] = useTransition();
  const onCode = () => reprice(() => router.refresh());
  // One key per address and total: a new choice after a closed window is a new order, never the old one.
  const key = useRef({ value: "", for: "" });
  // When the address form closes, the focus goes to the chosen address, so it is never lost on the page.
  const backToPicker = useRef(false);
  // The bar at the foot of a phone grows with the order; the page's foot keeps room for exactly its height.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const seen = new ResizeObserver(() => root.style.setProperty("--pay-bar", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => {
      seen.disconnect();
      root.style.removeProperty("--pay-bar");
    };
  }, []);
  useEffect(() => {
    if (editing !== null || !backToPicker.current) return;
    backToPicker.current = false;
    document.querySelector<HTMLInputElement>('input[name="address"]:checked')?.focus();
  }, [editing]);
  const { left: waitLeft, waitFor } = usePayAgain();
  const stateName = (code: string) =>
    summary.states.find((s) => s.code === code)?.name ?? "";
  const { plan } = summary;
  const editingAddress =
    editing && editing !== "new"
      ? addresses.find((a) => a.id === editing)
      : undefined;

  // One step at a time (stepped only). Checkout needs a sign in, so You is always done and Address opens first.
  const ready = chosen !== "" && editing === null;
  const busy = pending || choosing || test !== null;
  // Why Pay cannot open yet, or nothing.
  const wait =
    editing !== null
      ? addresses.length > 0
        ? "Save or cancel the address first."
        : "Fill in the address, then tap Deliver here."
      : chosen === ""
        ? "Please choose a delivery address."
        : "";
  const { showYou, showAddress, showPay, stage, go } = useCheckoutSteps({ stepped, wait, busy, say: setProblem });
  // An address form in sight: one step at a time keeps it open, out of sight, while You is looked at.
  const formOpen = editing !== null && (!stepped || stage === "address");

  const finished = (number: string) =>
    goTo(`/orders/${encodeURIComponent(number)}?placed=1`);

  /** A refusal from the store, in plain words; a changed bag reloads the summary so the shopper sees today's. */
  const refused = (
    code: string,
    message: string,
    fields?: Record<string, string>,
  ) => {
    if (code === "SIGNED_OUT") return goSignInAgain("/checkout");
    const retryIn = Number(fields?.retry_in);
    if (code === "TOO_MANY_OPEN" && retryIn > 0) {
      // The countdown below says it, and Pay comes back on its own when it ends.
      setProblem("");
      return waitFor(retryIn);
    }
    if (code === "START_OVER") key.current = { value: "", for: "" };
    // A code used up since the page opened: read again, the order then shows the full price and why.
    if (code === "BAG_CHANGED" || code === "EMPTY_BAG" || code === "START_OVER" || code === "CODE_REFUSED")
      router.refresh();
    setProblem(message);
  };

  const pay = async () => {
    // The order is being read again after a code change: its total is not known yet.
    if (repricing) return;
    if (!chosen) {
      setProblem("Please choose a delivery address.");
      return;
    }
    setPending(true);
    setProblem("");
    const choice = `${chosen}|${plan.total_paise}`;
    if (key.current.for !== choice)
      key.current = { value: newKey(), for: choice };
    const res = await sendAccount("POST", "/api/checkout/pay", {
      address_id: chosen,
      key: key.current.value,
      total_paise: plan.total_paise,
    });
    if (!res.ok) {
      setPending(false);
      return refused(res.code, res.message, res.fields);
    }
    waitFor(0);
    const w = windowSchema.safeParse(res.body);
    if (!w.success) {
      setPending(false);
      setProblem(`The payment could not start just now. ${NOTHING_CHARGED}`);
      return;
    }
    if (w.data.paid) return finished(w.data.order_number);
    if (w.data.engine !== "razorpay") {
      setTest({
        order: w.data.order_number,
        provider: w.data.provider_order_id ?? "",
        amount: w.data.amount_paise,
      });
      return;
    }
    const end = await openRazorpay({
      keyId: w.data.key_id ?? "",
      orderId: w.data.provider_order_id ?? "",
      amountPaise: w.data.amount_paise,
      brand,
      orderNumber: w.data.order_number,
      name: w.data.name,
      email: w.data.email,
      phone: w.data.phone,
    });
    if (end.kind !== "returned") {
      setPending(false);
      setProblem(
        end.kind === "failed"
          ? `${end.reason} ${NOTHING_CHARGED}`
          : end.kind === "no_window"
            ? "The payment window could not open. Please check your connection and try again."
            : `The payment window was closed. ${NOTHING_CHARGED}`,
      );
      return;
    }
    const done = await sendAccount("POST", "/api/checkout/confirm", end.ids);
    if (done.ok) {
      const d = doneSchema.safeParse(done.body);
      return finished(d.success ? d.data.order_number : w.data.order_number);
    }
    setPending(false);
    refused(done.code, done.message);
  };

  const simulate = async (outcome: "paid" | "failed") => {
    if (!test || choosing) return;
    setChoosing(true);
    const res = await sendAccount("POST", "/api/checkout/simulate", {
      provider_order_id: test.provider,
      outcome,
    });
    if (res.ok) {
      const d = doneSchema.safeParse(res.body);
      return finished(d.success ? d.data.order_number : test.order);
    }
    setChoosing(false);
    setTest(null);
    setPending(false);
    refused(res.code, res.message);
  };

  const steps = [
    { id: "you", title: "You", done: true },
    { id: "address", title: stepped ? "Address" : "Delivery", done: ready },
    { id: "pay", title: "Pay", done: false },
  ] as const;
  const chosenAddress = addresses.find((a) => a.id === chosen);
  const payButton = (
    <button
      type="button"
      onClick={() => void pay()}
      disabled={pending || repricing || editing !== null}
      aria-busy={pending || repricing}
      className={SOLID_BUTTON}
    >
      <ButtonIcon label={pending ? "Opening payment" : `Pay ${formatPrice(plan.total_paise)}`} />
      {pending ? "Opening payment" : `Pay ${formatPrice(plan.total_paise)}`}
    </button>
  );
  const continueButton = (
    <button type="button" onClick={() => go(stage === "you" ? "address" : "pay")} disabled={formOpen} className={SOLID_BUTTON}>
      <ButtonIcon label="Continue" />
      Continue
    </button>
  );

  return (
    <>
      {/* The new store shows the whole order under the step instead, so the slim bar would say it twice. */}
      {stepped ? null : <OrderBar plan={plan} closing={words.closing} onCode={onCode} />}
      <div className="mt-10 grid gap-12 md:mt-0 md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] md:gap-16 md:pb-0 lg:gap-24">
        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-7">
            <Markdown
              text={words.lede}
              className="max-w-md font-display text-lg leading-relaxed text-pretty italic text-muted-foreground"
            />
            {stepped ? (
              // The new store's steps are buttons: one step open under them, any other a tap away (owner, 10 Dec 2026).
              // Step buttons, not ARIA tabs: each step is its own place in the browser history, like a page.
              <ol id="checkout-steps" aria-label="Checkout steps" className={`tracking-label flex scroll-mt-32 flex-wrap gap-2 text-xs uppercase ${V2_LABEL}`}>
                {steps.map((st, i) => {
                  const now = stage === st.id;
                  return (
                    <li key={st.id}>
                      <button
                        type="button"
                        aria-current={now ? "step" : undefined}
                        disabled={busy && !now}
                        onClick={() => go(st.id)}
                        className={`inline-flex min-h-11 items-center rounded-full border px-4 uppercase transition-colors duration-(--duration-base) disabled:opacity-50 ${
                          now ? "border-foreground bg-foreground text-background" : "border-border text-foreground hover:border-foreground"
                        }`}
                      >
                        <span className="mr-2 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                        {st.title}
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <ol className={`tracking-label flex flex-wrap gap-x-7 gap-y-2 text-xs uppercase v2:gap-x-2 ${V2_LABEL}`}>
                {steps.map((st, i) => {
                  const now = !st.done && (i === 0 || steps[i - 1].done);
                  return (
                    <li
                      key={st.id}
                      aria-current={now ? "step" : undefined}
                      className={`${st.done || (i > 0 && steps[i - 1].done) ? "text-foreground" : "text-muted-foreground"} v2:rounded-full v2:border v2:px-3 v2:py-1.5 ${now ? "v2:border-foreground" : "v2:border-border"}`}
                    >
                      <span className="mr-2 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                      {st.title}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          {mergeFull ? (
            <p
              role="status"
              className={`${NOTE} text-sm text-pretty text-foreground`}
            >
              {MERGE_FULL_NOTE}
            </p>
          ) : null}
          {/* One step at a time: the open step and the order under it fill at least a screen, so a short step never
              leaves the page bare or shortens it and pulls the step buttons up. */}
          <div className={stepped ? "flex min-h-[calc(100svh-8rem)] flex-col gap-10" : "contents"}>
            {showYou ? (
              <Step n={1} title="You" tab={stepped} focusable={stepped}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <p className="break-words text-base text-foreground">
                    {summary.email}
                  </p>
                  {leaving ? null : (
                    <button
                      type="button"
                      className={TEXT_BUTTON}
                      aria-expanded={false}
                      onClick={() => setLeaving(true)}
                    >
                      <ButtonIcon label="Not you?" />
                      Not you?
                    </button>
                  )}
                </div>
                {leaving ? (
                  <NotYou
                    email={summary.email}
                    onStay={() => setLeaving(false)}
                    onLeave={async () => {
                      await sendAccount("POST", "/api/account/sign-out", {});
                      goTo("/sign-in?next=%2Fcheckout");
                    }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    We send the order and its updates to this email.
                  </p>
                )}
                {stepped ? <div className="hidden flex-col md:flex">{continueButton}</div> : null}
              </Step>
            ) : null}

            {/* Kept, out of sight, while another step is open, so an address half written is still there on return. */}
            <Step n={2} title={stepped ? "Address" : "Delivery"} tab={stepped} focusable={stepped} hidden={!showAddress}>
                {editing ? (
                  <AddressForm
                    key={editing}
                    states={summary.states}
                    address={editingAddress}
                    next="/checkout"
                    saveLabel="Deliver here"
                    onCancel={
                      addresses.length > 0
                        ? () => {
                            backToPicker.current = true;
                            setEditing(null);
                          }
                        : undefined
                    }
                    onSaved={(list) => {
                      setAddresses(list.addresses);
                      setChosen(list.saved ?? firstChoice(list.addresses));
                      // A changed address, even under the same id, is a new order.
                      key.current = { value: "", for: "" };
                      backToPicker.current = true;
                      setEditing(null);
                      if (stepped) setProblem("");
                    }}
                  />
                ) : (
                  <AddressPicker
                    addresses={addresses}
                    chosen={chosen}
                    stateName={stateName}
                    onChoose={(id) => {
                      setChosen(id);
                      // The new store's problem line sits under the addresses, so a choice answers it.
                      if (stepped) setProblem("");
                    }}
                    onEdit={setEditing}
                  />
                )}
                <p className="text-sm text-muted-foreground">
                  Delivery is complimentary, to your door.
                </p>
                {stepped ? (
                  <>
                    {problem ? (
                      <p role="alert" className={`${NOTE} text-sm text-pretty text-foreground`}>
                        {problem}
                      </p>
                    ) : null}
                    <div className="hidden flex-col md:flex">{continueButton}</div>
                  </>
                ) : null}
              </Step>

            {showPay ? (
              <Step
                n={3}
                title="Pay"
                tab={stepped}
                focusable={stepped}
                aside={
                  summary.test ? (
                    <span className={`shrink-0 whitespace-nowrap border border-foreground px-2.5 py-1 text-xs tracking-label uppercase text-foreground v2:rounded-full v2:border-border-strong ${V2_LABEL}`}>
                      Test payment
                    </span>
                  ) : null
                }
              >
                  <>
                    {/* Where it goes, in one line, so the address is looked over once more before paying. */}
                    {stepped && chosenAddress ? (
                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <p className="text-sm text-pretty text-muted-foreground">
                          Delivering to <span className="text-foreground">{chosenAddress.full_name}</span>, {chosenAddress.city} {chosenAddress.pincode}
                        </p>
                        <button type="button" className={TEXT_BUTTON} aria-label="Change the address" disabled={busy} onClick={() => go("address")}>
                          <ButtonIcon label="Change" />
                          Change
                        </button>
                      </div>
                    ) : null}
                    {/* The new store shows the total once: on the Pay button, in the order card and, on a phone, in the bar. */}
                    {stepped ? null : (
                      <p className="flex items-baseline justify-between text-base text-foreground">
                        <span>Total</span>
                        <span className="font-display text-4xl tabular-nums">
                          {formatPrice(plan.total_paise)}
                        </span>
                      </p>
                    )}
                    {waitLeft > 0 ? (
                      <p
                        role="status"
                        className={`${NOTE} text-sm text-pretty text-foreground`}
                      >
                        You have checkouts still open. You can pay again in{" "}
                        <span aria-live="off" className="tabular-nums">
                          {minutesAndSeconds(waitLeft)}
                        </span>
                        .
                      </p>
                    ) : null}
                    {problem ? (
                      <p
                        role="alert"
                        className={`${NOTE} text-sm text-pretty text-foreground`}
                      >
                        {problem}
                      </p>
                    ) : null}
                    <div className="hidden flex-col gap-3 md:flex">
                      {payButton}
                      <p className="text-center text-sm text-muted-foreground">
                        {words.pay_line}
                      </p>
                    </div>
                    {editing !== null && addresses.length > 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Save or cancel the address first.
                      </p>
                    ) : null}
                    <ul className="grid list-none gap-5 sm:grid-cols-3 sm:gap-6 md:grid-cols-1 xl:grid-cols-3">
                      {([1, 2, 3] as const).map((n) => (
                        <li
                          key={n}
                          className="border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground"
                        >
                          <p className="mb-1 font-medium text-foreground">
                            {words[`note${n}_title`]}
                          </p>
                          <Markdown text={words[`note${n}_line`]} />
                        </li>
                      ))}
                    </ul>
                  </>
              </Step>
            ) : null}
            {/* On a phone the order sits under the open step, with its code box; beside the steps from a tablet up. */}
            {stepped ? (
              <div className="md:hidden">
                <OrderCard plan={plan} closing={words.closing} headingId="order-steps-title" onCode={onCode} />
              </div>
            ) : null}
          </div>
        </div>

        <aside
          aria-labelledby="summary-title"
          className="hidden md:sticky md:top-28 md:block md:self-start v2:md:top-32"
        >
          <OrderCard
            plan={plan}
            closing={words.closing}
            headingId="summary-title"
            onCode={onCode}
          />
        </aside>

        {/* On a phone Pay (or Continue, a step before) stays at the bottom of the screen with the total, never far away. */}
        <div ref={bar} data-pay-bar className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
          {stepped ? <PlanSum plan={plan} /> : null}
          <p className="mb-2 flex items-baseline justify-between text-sm text-muted-foreground">
            <span>Total</span>
            <span className="font-display text-xl tabular-nums text-foreground">
              {formatPrice(plan.total_paise)}
            </span>
          </p>
          {showPay ? payButton : continueButton}
          {formOpen && (addresses.length > 0 || stepped) ? (
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {addresses.length > 0 ? "Save or cancel the address first." : "Fill in the address, then tap Deliver here."}
            </p>
          ) : null}
        </div>

        <TestWindow
          open={test !== null}
          amountPaise={test?.amount ?? 0}
          orderNumber={test?.order ?? ""}
          pending={choosing}
          onChoose={(o) => void simulate(o)}
          onClose={() => {
            setTest(null);
            setPending(false);
            setProblem(`The payment window was closed. ${NOTHING_CHARGED}`);
          }}
        />
      </div>
    </>
  );
}
