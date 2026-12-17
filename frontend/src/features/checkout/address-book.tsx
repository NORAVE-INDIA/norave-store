"use client";

import { useState } from "react";

import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { goSignInAgain, sendAccount } from "@/features/account/send";
import { type AddressList, addressListSchema } from "@/lib/api/checkout";

import { AddressForm, AddressText } from "./address-form";
import { ButtonIcon } from "@/components/shared/button-icon";

/** Saved addresses on Your account: change one, remove one, or add another. Orders keep their own copy, so nothing placed changes. */
export function AddressBook({ initial }: { initial: AddressList }) {
  const [book, setBook] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState("");
  const [problem, setProblem] = useState("");
  const stateName = (code: string) => book.states.find((s) => s.code === code)?.name ?? "";

  const remove = async (id: string) => {
    setRemoving(id);
    setProblem("");
    const res = await sendAccount("DELETE", `/api/addresses/${id}`, {});
    setRemoving("");
    if (res.ok) {
      const list = addressListSchema.safeParse(res.body);
      if (list.success) setBook(list.data);
      return;
    }
    if (res.code === "SIGNED_OUT") return goSignInAgain("/account#addresses");
    setProblem(res.message);
  };

  if (editing) {
    return (
      <AddressForm
        key={editing}
        states={book.states}
        address={editing === "new" ? undefined : book.addresses.find((a) => a.id === editing)}
        next="/account#addresses"
        onCancel={() => setEditing(null)}
        onSaved={(list) => {
          setBook(list);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {book.addresses.length === 0 ? <p className="text-sm text-muted-foreground">No addresses yet. The one you deliver to at checkout is kept here.</p> : null}
      <ul className="flex list-none flex-col divide-y divide-border">
        {book.addresses.map((a) => (
          <li key={a.id} className="flex flex-col gap-2 py-4 first:pt-0">
            <AddressText a={a} stateName={stateName(a.state_code)} />
            {a.is_default ? <p className="text-sm text-foreground">Used first at checkout</p> : null}
            <div className="flex flex-wrap gap-x-6">
              <button type="button" className={TEXT_BUTTON} onClick={() => setEditing(a.id)}>
                <ButtonIcon label="Change" />
                Change
              </button>
              <button type="button" className={TEXT_BUTTON} disabled={removing === a.id} aria-busy={removing === a.id} onClick={() => void remove(a.id)}>
                <ButtonIcon label={removing === a.id ? "Removing" : "Remove"} />
                {removing === a.id ? "Removing" : "Remove"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <button type="button" className={`${TEXT_BUTTON} self-start`} onClick={() => setEditing("new")}>
        <ButtonIcon label="Add an address" />
        Add an address
      </button>
    </div>
  );
}
