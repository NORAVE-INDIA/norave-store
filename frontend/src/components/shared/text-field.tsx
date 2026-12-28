import { useId } from "react";

import { FIELD, FIELD_LABEL, TEXT_BOX } from "@/components/shared/solid-button";
import { cn } from "@/lib/utils";

type FieldProps<T extends string> = {
  name: T;
  label: string;
  value: string;
  set: (name: T, v: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  type?: "text" | "email";
  autoComplete?: string;
  inputMode?: "numeric" | "tel" | "text" | "email";
  maxLength: number;
  className?: string;
};

/** One labelled field with its hint and its own mistake under it. */
export function TextField<T extends string>({ name, label, value, set, error, hint, optional, type, autoComplete, inputMode, maxLength, className = "" }: FieldProps<T>) {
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
        type={type}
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

type WordsProps = { id: string; value: string; onChange: (v: string) => void; disabled: boolean; label: string; max: number; rows?: number; error?: string; hint?: string };

/** A message box with its letter count, for help with an order and a question from the contact page. */
export function WordsField({ id, value, onChange, disabled, label, max, rows = 4, error, hint }: WordsProps) {
  const note = error || hint;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={max}
        rows={rows}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note ${id}-count` : `${id}-count`}
        className={cn(TEXT_BOX, "resize-y")}
      />
      <div className="flex justify-between gap-4">
        {note ? (
          <p id={`${id}-note`} className={cn("text-sm text-pretty", error ? "text-destructive" : "text-muted-foreground")}>
            {note}
          </p>
        ) : null}
        <p id={`${id}-count`} className="ml-auto shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
          {value.length} of {max}
        </p>
      </div>
    </div>
  );
}
