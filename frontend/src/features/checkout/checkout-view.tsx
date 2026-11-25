"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { goSignInAgain, goTo, sendAccount } from "@/features/account/send";
import { MERGE_FULL_NOTE } from "@/features/bag/bag-provider";
import { type Address, doneSchema, type Summary, windowSchema } from "@/lib/api/checkout";
import { formatPrice } from "@/lib/format/price";

import { AddressForm, AddressText } from "./address-form";
import { openRazorpay } from "./pay-window";
import { minutesAndSeconds, usePayAgain } from "./use-pay-again";
import { TestWindow } from "./test-window";

const NOTHING_CHARGED = "Nothing was charged, so you can try again.";

/** A new key for one checkout: a double tap or a retried request with it makes one order. */
function newKey(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

/** The first address to offer: the one the shopper marked first, else the most recently used (the API sends it first). */
function firstChoice(list: Address[]): string {
  return (list.find((a) => a.is_default) ?? list[0])?.id ?? "";
}

/** A numbered step: a small spaced label over a hairline, like every plain page. */
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="grid gap-5 border-t border-border pt-6">
      <h2 id={`step-${n}`} className="tracking-label flex items-baseline gap-3 text-xs uppercase text-muted-foreground">
        <span className="tabular-nums text-foreground">{String(n).padStart(2, "0")}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Checkout in three steps beside the bag: who is ordering, where it goes, and Pay. The total and every price come
 * from the store; the page only carries the shopper's choice and the payment window's ids, and paid is decided on
 * the server.
 */
export function CheckoutView({ summary, brand, mergeFull = false }: { summary: Summary; brand: string; mergeFull?: boolean }) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(summary.addresses);
  const [chosen, setChosen] = useState(() => firstChoice(summary.addresses));
  const [editing, setEditing] = useState<"new" | string | null>(summary.addresses.length === 0 ? "new" : null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const [test, setTest] = useState<{ order: string; provider: string; amount: number } | null>(null);
  const [choosing, setChoosing] = useState(false);
  // One key per address and total: a new choice after a closed window is a new order, never the old one.
  const key = useRef({ value: "", for: "" });
  const { left: waitLeft, waitFor } = usePayAgain();
  const stateName = (code: string) => summary.states.find((s) => s.code === code)?.name ?? "";
  const { plan } = summary;
  const editingAddress = editing && editing !== "new" ? addresses.find((a) => a.id === editing) : undefined;

  const finished = (number: string) => goTo(`/orders/${encodeURIComponent(number)}?placed=1`);

  /** A refusal from the store, in plain words; a changed bag reloads the summary so the shopper sees today's. */
  const refused = (code: string, message: string, fields?: Record<string, string>) => {
    if (code === "SIGNED_OUT") return goSignInAgain("/checkout");
    const retryIn = Number(fields?.retry_in);
    if (code === "TOO_MANY_OPEN" && retryIn > 0) {
      // The countdown below says it, and Pay comes back on its own when it ends.
      setProblem("");
      return waitFor(retryIn);
    }
    if (code === "START_OVER") key.current = { value: "", for: "" };
    if (code === "BAG_CHANGED" || code === "EMPTY_BAG" || code === "START_OVER") router.refresh();
    setProblem(message);
  };

  const pay = async () => {
    if (!chosen) {
      setProblem("Please choose a delivery address.");
      return;
    }
    setPending(true);
    setProblem("");
    const choice = `${chosen}|${plan.total_paise}`;
    if (key.current.for !== choice) key.current = { value: newKey(), for: choice };
    const res = await sendAccount("POST", "/api/checkout/pay", { address_id: chosen, key: key.current.value, total_paise: plan.total_paise });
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
      setTest({ order: w.data.order_number, provider: w.data.provider_order_id ?? "", amount: w.data.amount_paise });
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
    const res = await sendAccount("POST", "/api/checkout/simulate", { provider_order_id: test.provider, outcome });
    if (res.ok) {
      const d = doneSchema.safeParse(res.body);
      return finished(d.success ? d.data.order_number : test.order);
    }
    setChoosing(false);
    setTest(null);
    setPending(false);
    refused(res.code, res.message);
  };

  return (
    <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:gap-16">
      <div className="flex flex-col gap-12">
        {mergeFull ? (
          <p role="status" className="border-l-2 border-foreground py-1 pl-4 text-sm text-pretty text-foreground">
            {MERGE_FULL_NOTE}
          </p>
        ) : null}
        <Step n={1} title="You">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <p className="break-words text-base text-foreground">{summary.email}</p>
            <button
              type="button"
              className={TEXT_BUTTON}
              onClick={async () => {
                await sendAccount("POST", "/api/account/sign-out", {});
                goTo("/sign-in?next=%2Fcheckout");
              }}
            >
              Not you?
            </button>
          </div>
          <p className="text-sm text-muted-foreground">We send the order and its updates to this email.</p>
        </Step>

        <Step n={2} title="Delivery">
          {editing ? (
            <AddressForm
              key={editing}
              states={summary.states}
              address={editingAddress}
              next="/checkout"
              saveLabel="Deliver here"
              onCancel={addresses.length > 0 ? () => setEditing(null) : undefined}
              onSaved={(list) => {
                setAddresses(list.addresses);
                setChosen(list.saved ?? firstChoice(list.addresses));
                // A changed address, even under the same id, is a new order.
                key.current = { value: "", for: "" };
                setEditing(null);
              }}
            />
          ) : (
            <>
              <fieldset className="flex flex-col gap-3">
                <legend className="sr-only">Deliver to</legend>
                {addresses.map((a) => (
                  <label
                    key={a.id}
                    className="flex cursor-pointer items-start gap-4 border border-border p-4 transition-colors duration-(--duration-base) has-checked:border-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
                  >
                    <input type="radio" name="address" value={a.id} checked={chosen === a.id} onChange={() => setChosen(a.id)} className="mt-1 size-5 shrink-0 accent-foreground" />
                    <span className="flex min-w-0 flex-1 flex-col gap-2">
                      <AddressText a={a} stateName={stateName(a.state_code)} />
                      <button
                        type="button"
                        className={`${TEXT_BUTTON} self-start`}
                        onClick={(e) => {
                          e.preventDefault();
                          setEditing(a.id);
                        }}
                      >
                        Change
                      </button>
                    </span>
                  </label>
                ))}
              </fieldset>
              <button type="button" className={`${TEXT_BUTTON} justify-self-start`} onClick={() => setEditing("new")}>
                Add a new address
              </button>
            </>
          )}
          <p className="text-sm text-muted-foreground">Delivery is free.</p>
        </Step>

        <Step n={3} title="Pay">
          {summary.test ? (
            <p className="justify-self-start border border-foreground px-3 py-1 text-[0.7rem] tracking-label uppercase text-foreground">Test payment</p>
          ) : null}
          <p className="flex items-baseline justify-between text-base text-foreground">
            <span>Total</span>
            <span className="text-2xl tabular-nums">{formatPrice(plan.total_paise)}</span>
          </p>
          <p className="text-sm text-pretty text-muted-foreground">
            You pay in full now, by UPI, card or netbanking. You can cancel for a full refund until your order leaves us.
          </p>
          {waitLeft > 0 ? (
            <p role="status" className="border-l-2 border-foreground py-1 pl-4 text-sm text-pretty text-foreground">
              You have checkouts still open. You can pay again in{" "}
              <span aria-live="off" className="tabular-nums">
                {minutesAndSeconds(waitLeft)}
              </span>
              .
            </p>
          ) : null}
          {problem ? (
            <p role="alert" className="border-l-2 border-foreground py-1 pl-4 text-sm text-pretty text-foreground">
              {problem}
            </p>
          ) : null}
          <button type="button" onClick={() => void pay()} disabled={pending || editing !== null} aria-busy={pending} className={`${SOLID_BUTTON} sm:max-w-xs`}>
            {pending ? "Opening payment" : `Pay ${formatPrice(plan.total_paise)}`}
          </button>
          {editing !== null && addresses.length > 0 ? <p className="text-sm text-muted-foreground">Save or cancel the address first.</p> : null}
        </Step>
      </div>

      <aside aria-labelledby="summary-title" className="flex flex-col gap-5 md:sticky md:top-28 md:self-start">
        <h2 id="summary-title" className="tracking-label border-t border-border pt-6 text-xs uppercase text-muted-foreground">
          Your bag
        </h2>
        <ul className="flex list-none flex-col divide-y divide-border">
          {plan.lines.map((l, i) => (
            <li key={`${l.name}-${l.size}-${l.colour}-${i}`} className="flex flex-col gap-1 py-4 first:pt-0">
              <p className="flex items-baseline justify-between gap-4 text-base text-foreground">
                <span className="min-w-0">{l.name}</span>
                <span className="shrink-0 tabular-nums">{formatPrice(l.total_paise)}</span>
              </p>
              <p className="text-sm text-muted-foreground">{[l.size, l.colour, l.quantity > 1 ? `${l.quantity} pieces` : ""].filter(Boolean).join(" · ")}</p>
              <p className="text-sm text-muted-foreground">{l.promise}</p>
            </li>
          ))}
        </ul>
        {plan.left_out > 0 ? (
          <p className="text-sm text-pretty text-muted-foreground">
            {plan.left_out === 1 ? "One piece in your bag can no longer be ordered, so it is left out." : `${plan.left_out} pieces in your bag can no longer be ordered, so they are left out.`}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
          <p className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatPrice(plan.subtotal_paise)}</span>
          </p>
          <p className="flex justify-between text-muted-foreground">
            <span>Delivery</span>
            <span>Free</span>
          </p>
          <p className="flex justify-between text-base text-foreground">
            <span>Total</span>
            <span className="tabular-nums">{formatPrice(plan.total_paise)}</span>
          </p>
        </div>
      </aside>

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
  );
}
