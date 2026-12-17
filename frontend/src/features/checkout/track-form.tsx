"use client";

import { useId, useState } from "react";

import { FIELD, FIELD_LABEL, PART_LABEL, SOLID_BUTTON } from "@/components/shared/solid-button";
import { sendAccount } from "@/features/account/send";
import { type OrderPage, orderPageSchema } from "@/lib/api/checkout";

import { OrderView } from "./order-view";
import { ButtonIcon } from "@/components/shared/button-icon";

/** Track your order without signing in: the order number and the email it was placed with. No address is shown. */
export function TrackForm() {
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const [order, setOrder] = useState<OrderPage | null>(null);
  const numberId = useId();
  const emailId = useId();

  const find = async () => {
    if (!number.trim() || !email.trim()) {
      setProblem("Please add the order number and the email.");
      return;
    }
    setPending(true);
    setProblem("");
    const res = await sendAccount("POST", "/api/orders/track", { number: number.trim(), email: email.trim() });
    setPending(false);
    if (!res.ok) {
      setOrder(null);
      setProblem(res.message);
      return;
    }
    const o = orderPageSchema.safeParse(res.body);
    if (o.success) setOrder(o.data);
    else setProblem("That could not be read just now. Please try again.");
  };

  return (
    <div className="flex flex-col gap-12">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
        className="grid max-w-xl gap-5 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-2">
          <label htmlFor={numberId} className={FIELD_LABEL}>
            Order number
          </label>
          <input id={numberId} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="NRV-1001" autoCapitalize="characters" spellCheck={false} maxLength={20} className={FIELD} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={emailId} className={FIELD_LABEL}>
            Email
          </label>
          <input id={emailId} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} className={FIELD} />
        </div>
        {problem ? (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {problem}
          </p>
        ) : null}
        <button type="submit" disabled={pending} aria-busy={pending} className={`${SOLID_BUTTON} sm:col-span-2 sm:w-auto sm:justify-self-start`}>
          <ButtonIcon label={pending ? "Finding" : "Find my order"} />
          {pending ? "Finding" : "Find my order"}
        </button>
      </form>
      {order ? (
        <div className="flex flex-col gap-6" aria-live="polite">
          <p className={PART_LABEL}>Order {order.number}</p>
          <OrderView order={order} />
        </div>
      ) : null}
    </div>
  );
}
