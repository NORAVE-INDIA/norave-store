"use client";

import { useId } from "react";

import { ChoiceMark } from "@/components/shared/choice-mark";
import { PxSelect } from "@/components/shared/px-select";
import { FIELD_LABEL, V2_SELECT } from "@/components/shared/solid-button";
import { arrowsMoveFocus } from "@/lib/focus";
import { cn } from "@/lib/utils";

/** What About you keeps (onboarding O2): the birthday as day and month only, an age range from 18 up, a gender. */
export type AboutValues = { birth_day: number; birth_month: number; age_range: string; gender: string };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_ITEMS = MONTHS.map((m, i) => ({ value: String(i + 1), label: m }));
const AGE_RANGES = [
  { value: "18-24", label: "18 to 24" },
  { value: "25-34", label: "25 to 34" },
  { value: "35-44", label: "35 to 44" },
  { value: "45-54", label: "45 to 54" },
  { value: "55+", label: "55 and over" },
] as const;
const GENDERS = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "another", label: "Another" },
  { value: "rather_not_say", label: "Rather not say" },
] as const;

/** The days a month has, 29 for February so a leap day birthday fits. */
export function daysIn(month: number): number {
  return month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** The answers as the store API takes them, and nothing else: a birthday only when both its parts are there and fit. */
export function cleanAbout(v: AboutValues): AboutValues {
  const whole = v.birth_day > 0 && v.birth_month > 0 && v.birth_day <= daysIn(v.birth_month);
  return { birth_day: whole ? v.birth_day : 0, birth_month: whole ? v.birth_month : 0, age_range: v.age_range, gender: v.gender };
}

/** Whether two sets of answers keep the same thing once cleaned, so an unchanged form never saves. */
export const sameAbout = (a: AboutValues, b: AboutValues) => JSON.stringify(cleanAbout(a)) === JSON.stringify(cleanAbout(b));

const CHIP =
  "inline-flex min-h-11 items-center justify-center gap-1.5 border px-4 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring v2:rounded-full v2:px-5 v2:transition-[color,background-color,border-color,scale] v2:active:scale-[0.97]";

/**
 * About you: the birthday (a month, then its day), the age range and the gender. Every part is optional, a chosen chip
 * is taken back by tapping it again, and nothing here is ever shown to anyone else.
 */
export function AboutFields({ value, onChange, disabled }: { value: AboutValues; onChange: (next: AboutValues) => void; disabled?: boolean }) {
  const ids = { day: useId(), month: useId(), age: useId(), gender: useId() };
  const dayItems = Array.from({ length: daysIn(value.birth_month || 1) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
  return (
    <div className="flex flex-col gap-7">
      <fieldset className="flex min-w-0 flex-col gap-3" disabled={disabled}>
        <legend className={cn(FIELD_LABEL, "mb-3")}>Your birthday</legend>
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
          <PxSelect
            id={ids.month}
            label="Month"
            value={value.birth_month ? String(value.birth_month) : ""}
            placeholder="Month"
            items={MONTH_ITEMS}
            className={V2_SELECT}
            onChange={(m) => {
              const month = Number(m);
              // A day the new month does not have is let go, so 31 never sits under April.
              onChange({ ...value, birth_month: month, birth_day: value.birth_day > daysIn(month) ? 0 : value.birth_day });
            }}
          />
          <PxSelect
            id={ids.day}
            label="Day"
            value={value.birth_day ? String(value.birth_day) : ""}
            placeholder="Day"
            items={dayItems}
            className={V2_SELECT}
            onChange={(d) => onChange({ ...value, birth_day: Number(d) })}
          />
        </div>
        <p className="text-xs text-pretty text-muted-foreground">
          {(value.birth_day > 0) !== (value.birth_month > 0)
            ? `Choose the ${value.birth_day ? "month" : "day"} as well, or the birthday is left out.`
            : "Only the day and month, for a note on your birthday."}
        </p>
      </fieldset>
      <Chips id={ids.age} title="Your age" items={AGE_RANGES} value={value.age_range} disabled={disabled} onPick={(age_range) => onChange({ ...value, age_range })} />
      <Chips id={ids.gender} title="You are" items={GENDERS} value={value.gender} disabled={disabled} onPick={(gender) => onChange({ ...value, gender })} />
    </div>
  );
}

function Chips({ id, title, items, value, disabled, onPick }: { id: string; title: string; items: readonly { value: string; label: string }[]; value: string; disabled?: boolean; onPick: (v: string) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p id={id} className={FIELD_LABEL}>
        {title}
      </p>
      <div role="radiogroup" aria-labelledby={id} onKeyDown={(e) => arrowsMoveFocus(e, true)} className="flex flex-wrap gap-2">
        {items.map((it, i) => {
          const on = value === it.value;
          return (
            <button
              key={it.value}
              type="button"
              role="radio"
              aria-checked={on}
              // One Tab stop for the group: the chosen chip, or the first while none is; the arrows move inside.
              tabIndex={on || (!value && i === 0) ? 0 : -1}
              disabled={disabled}
              // Tapping the chosen chip again takes the answer back: every part stays optional.
              onClick={() => onPick(on ? "" : it.value)}
              className={cn(CHIP, on ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground hover:border-foreground v2:border-border v2:bg-card")}
            >
              <ChoiceMark on={on} one />
              {it.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
