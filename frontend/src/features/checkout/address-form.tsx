"use client";

import { useEffect, useId, useRef, useState } from "react";

import { PxSelect } from "@/components/shared/px-select";
import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON, V2_SELECT } from "@/components/shared/solid-button";
import { goSignInAgain, sendAccount } from "@/features/account/send";
import { type Address, type AddressList, addressListSchema, type State } from "@/lib/api/checkout";
import { ButtonIcon } from "@/components/shared/button-icon";

type Values = Omit<Address, "id" | "is_default"> & { make_default: boolean };
type TextName = Exclude<keyof Values, "make_default">;

const EMPTY: Values = { full_name: "", phone: "", line1: "", line2: "", landmark: "", city: "", state_code: "", pincode: "", note: "", gstin: "", make_default: false };

/** A saved address as the form edits it: only the fields the store takes back, since it refuses any other. */
export function fromAddress(a: Address): Values {
  const { full_name, line1, line2, landmark, city, state_code, pincode, note, gstin } = a;
  return { full_name, phone: localPhone(a.phone), line1, line2, landmark, city, state_code, pincode, note, gstin, make_default: a.is_default };
}

/** The phone as the shopper types it: the 10 digits, without the +91 kept on the server. */
function localPhone(p: string): string {
  return p.startsWith("+91") ? p.slice(3) : p;
}

/**
 * A mobile number as it is typed or pasted, cut down to the 10 digits that go after +91: anything but digits goes, a
 * pasted +91 or a leading 0 is dropped, and nothing past the tenth digit is taken. The store checks it again on save.
 */
export function typedMobile(v: string): string {
  let d = v.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
}

/** The ten digits as they read on a card, five and five ("98765 43210"), the way the placeholder shows them. */
export function shownMobile(d: string): string {
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
}

/** What to say under the mobile number while it is typed, before the store has looked at it. */
export function mobileNote(d: string): string {
  if (d !== "" && !/^[6-9]/.test(d)) return "A mobile number here starts with 6, 7, 8 or 9.";
  return "";
}

/** Said under the form while the store has marked fields; it goes once none is marked any more. */
const FIELDS_PROBLEM = "Please check the fields marked above.";

const MOBILE_HINT = "Kept private, and used only to bring your order to you.";

type MobileProps = { value: string; set: (name: TextName, v: string) => void; error?: string };

/** The mobile number, after a fixed +91: digits only, ten at most, shown five and five, with the phone's number keypad.
 * Only the ten digits are kept; the space is for reading. */
function MobileField({ value, set, error }: MobileProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || mobileNote(value);
  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <label htmlFor={id} className={FIELD_LABEL}>
        Mobile number
      </label>
      <div className={`flex items-stretch overflow-hidden border border-border-strong focus-within:border-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring v2:rounded-full v2:border-border v2:bg-card ${note ? "border-destructive v2:border-destructive" : ""}`}>
        <span aria-hidden className="flex select-none items-center border-r border-border px-4 text-base text-muted-foreground tabular-nums v2:pl-5">
          +91
        </span>
        <input
          id={id}
          name="phone"
          type="tel"
          value={shownMobile(value)}
          onChange={(e) => set("phone", typedMobile(e.target.value))}
          autoComplete="tel-national"
          inputMode="numeric"
          placeholder="98765 43210"
          aria-label="Mobile number, 10 digits after +91"
          aria-invalid={note ? true : undefined}
          aria-describedby={noteId}
          className="h-12 min-w-0 flex-1 bg-transparent px-4 text-base tracking-wide text-foreground tabular-nums outline-none placeholder:text-muted-foreground/60"
        />
      </div>
      <p id={noteId} className={note ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {note || MOBILE_HINT}
      </p>
    </div>
  );
}

type FieldProps = {
  name: TextName;
  label: string;
  value: string;
  set: (name: TextName, v: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  autoComplete?: string;
  inputMode?: "numeric" | "tel" | "text";
  maxLength: number;
  className?: string;
};

/** One labelled field with its hint and its own mistake under it. */
function Field({ name, label, value, set, error, hint, optional, autoComplete, inputMode, maxLength, className = "" }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
        {optional ? <span className="tracking-normal normal-case"> (optional)</span> : null}
      </label>
      <input
        id={id}
        name={name}
        value={value}
        onChange={(e) => set(name, e.target.value)}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
        className={FIELD}
      />
      {error ? (
        <p id={noteId} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={noteId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Add or change a delivery address. Written in English letters, a 10 digit mobile number after +91 and a 6 digit pin code; the
 * store API checks every field again and says what to fix. A GSTIN is only for a business that wants it on the invoice.
 */
export function AddressForm({
  states,
  address,
  onSaved,
  onCancel,
  next,
  saveLabel = "Save address",
  name = "",
}: {
  states: State[];
  address?: Address;
  onSaved: (list: AddressList) => void;
  onCancel?: () => void;
  /** Where to come back to after signing in again. */
  next: string;
  saveLabel?: string;
  /** A new address starts with this name (the account's own, for the first address at checkout). */
  name?: string;
}) {
  const [values, setValues] = useState<Values>(() => (address ? fromAddress(address) : { ...EMPTY, full_name: name }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const [pending, setPending] = useState(false);
  const stateId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const showFirst = useRef(false);
  // After the store marks fields, the first one takes the focus, so a phone scrolls to it and a screen reader reads it.
  useEffect(() => {
    if (!showFirst.current) return;
    showFirst.current = false;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  const set = (name: TextName, v: string) => {
    setValues((s) => ({ ...s, [name]: v }));
    setErrors((e) => (e[name] ? { ...e, [name]: "" } : e));
  };
  const field = (name: TextName) => ({ name, value: values[name], set, error: errors[name] });
  // Where India Post lists the last pin code looked up, to warn (never block) when the chosen state is none of them.
  const [listed, setListed] = useState<{ pincode: string; states: string[] } | null>(null);
  // A pin code nobody knows: the shopper is told to fill the city and state themselves.
  const [unknown, setUnknown] = useState("");
  const setPin = (v: string) => {
    set("pincode", v);
    const pin = v.trim();
    if (!/^[1-9][0-9]{5}$/.test(pin)) return;
    void fetch(`/api/pincodes/${pin}`)
      .then((r) => {
        if (r.status === 404) setUnknown(pin);
        return r.ok ? (r.json() as Promise<{ pincode: string; city: string; state_code: string; state_codes?: string[] }>) : null;
      })
      .then((place) => {
        if (!place || !states.some((st) => st.code === place.state_code)) return;
        setValues((s) => {
          if (s.pincode.trim() !== place.pincode) return s; // the shopper has typed on since
          // The pin code is the more exact of the two, so its city wins over one typed before it (City said Pune
          // beside Punjab on 11 Dec 2026); a city changed after this stays, since nothing is looked up again.
          return { ...s, city: place.city.trim() || s.city, state_code: place.state_code };
        });
        setListed({ pincode: place.pincode, states: place.state_codes?.length ? place.state_codes : [place.state_code] });
        setErrors((e) => ({ ...e, city: "", state_code: "", pincode: "" }));
      })
      .catch(() => {});
  };

  const elsewhere = listed && listed.pincode === values.pincode.trim() && values.state_code && !listed.states.includes(values.state_code) ? listed.states[0] : "";
  const pinHint = elsewhere
    ? `This pin code is usually in ${states.find((st) => st.code === elsewhere)?.name ?? "another state"}. Please check it or the state.`
    : unknown && unknown === values.pincode.trim()
      ? "We could not find this pin code. Please type the city and choose the state."
      : "Fills in the city and state.";

  const shownProblem = problem === FIELDS_PROBLEM && !Object.values(errors).some(Boolean) ? "" : problem;

  const save = async () => {
    setPending(true);
    setProblem("");
    const res = await sendAccount("POST", "/api/addresses", { ...values, ...(address ? { id: address.id } : {}) });
    setPending(false);
    if (res.ok) {
      const list = addressListSchema.safeParse(res.body);
      if (list.success) onSaved(list.data);
      else setProblem("That could not be saved just now. Please try again.");
      return;
    }
    if (res.code === "SIGNED_OUT") return goSignInAgain(next);
    showFirst.current = Boolean(res.fields);
    setErrors(res.fields ?? {});
    setProblem(res.fields ? FIELDS_PROBLEM : res.message);
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="grid gap-5 sm:grid-cols-2"
    >
      <p className="text-sm text-pretty text-muted-foreground sm:col-span-2">Please write the address in English letters, the way the courier reads it.</p>
      <Field {...field("full_name")} label="Full name" autoComplete="name" maxLength={80} className="sm:col-span-2" />
      <MobileField value={values.phone} set={set} error={errors.phone} />
      <Field {...field("line1")} label="House and street" autoComplete="address-line1" maxLength={120} className="sm:col-span-2" />
      <Field {...field("line2")} label="Area" optional autoComplete="address-line2" maxLength={120} className="sm:col-span-2" />
      <Field {...field("landmark")} label="Landmark" optional maxLength={80} className="sm:col-span-2" />
      <Field {...field("pincode")} set={(_, v) => setPin(v)} label="Pin code" hint={pinHint} autoComplete="postal-code" inputMode="numeric" maxLength={6} />
      <Field {...field("city")} label="City" autoComplete="address-level2" maxLength={60} />
      <div className="flex flex-col gap-2 sm:col-span-2">
        <span id={stateId} className={FIELD_LABEL}>
          State
        </span>
        <PxSelect
          value={values.state_code}
          onChange={(v) => set("state_code", v)}
          items={states.map((s) => ({ value: s.code, label: s.name }))}
          placeholder="Choose the state"
          invalid={Boolean(errors.state_code)}
          describedBy={stateId}
          label="State"
          className={`h-12 w-full ${V2_SELECT}`}
        />
        {errors.state_code ? <p className="text-sm text-destructive">{errors.state_code}</p> : null}
      </div>
      <Field {...field("note")} label="Note for delivery" optional maxLength={200} className="sm:col-span-2" />
      <Field {...field("gstin")} label="GSTIN" optional hint="Only for a business that wants its GSTIN on the invoice." maxLength={15} className="sm:col-span-2" />
      <label className="flex min-h-11 items-center gap-3 text-sm text-foreground sm:col-span-2">
        <input type="checkbox" checked={values.make_default} onChange={(e) => setValues((s) => ({ ...s, make_default: e.target.checked }))} className="size-5 accent-foreground" />
        Use this address first next time
      </label>
      {shownProblem ? (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {shownProblem}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 sm:col-span-2">
        <button type="submit" disabled={pending} aria-busy={pending} className={`${SOLID_BUTTON} sm:w-auto`}>
          <ButtonIcon label={pending ? "Saving" : saveLabel} />
          {pending ? "Saving" : saveLabel}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} disabled={pending} className={TEXT_BUTTON}>
            <ButtonIcon label="Cancel" />
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** A saved address in lines, as the courier will read it. */
export function AddressText({ a, stateName }: { a: { full_name: string; line1: string; line2: string; landmark: string; city: string; pincode: string }; stateName: string }) {
  return (
    <span className="flex flex-col text-sm leading-relaxed text-pretty text-muted-foreground">
      <span className="text-base text-foreground">{a.full_name}</span>
      <span>{[a.line1, a.line2].filter(Boolean).join(", ")}</span>
      {a.landmark ? <span>Near {a.landmark}</span> : null}
      <span>
        {a.city}, {stateName} {a.pincode}
      </span>
    </span>
  );
}
