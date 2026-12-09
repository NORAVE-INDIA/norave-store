"use client";

import { useId, useState } from "react";

import { PxSelect } from "@/components/shared/px-select";
import { V2_SELECT } from "@/components/shared/solid-button";
import type { Sizes } from "@/lib/api/account";

import { SIZE_KIND_LABELS, useMySizes } from "./use-my-sizes";

const ORDER = Object.keys(SIZE_KIND_LABELS);

/**
 * Your sizes (Phase 4, step 4b): one size per kind, picked from the sizes our charts offer. The product page marks the
 * same size; it never picks it for you. null: the sizes could not be read just now.
 */
export function SizesSection({ initial }: { initial: Sizes | null }) {
  const [sizes, setSizes] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  // The one way a size is saved: it updates the sizes product pages read, and asks to sign in again when needed.
  const { save: keep } = useMySizes(false);

  if (sizes === null) return <p className="text-sm text-muted-foreground">Your sizes could not be read just now. Please try again in a moment.</p>;
  const kinds = ORDER.filter((k) => (sizes.choices[k] ?? []).length > 0);
  if (kinds.length === 0) return <p className="text-sm text-pretty text-muted-foreground">Your sizes can be kept here once our pieces have size charts.</p>;

  const save = async (kind: string, size: string) => {
    setBusy(kind);
    setSaid(null);
    try {
      setSizes(await keep.mutateAsync({ kind, size }));
      setSaid({ text: size ? `Kept. Pieces in ${size} show it as your size.` : "Taken off.", bad: false });
    } catch (e) {
      setSaid({ text: e instanceof Error ? e.message : "That could not be saved just now. Please try again.", bad: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-pretty text-muted-foreground">Keep your usual size once. A piece in that size shows it as yours; you still choose.</p>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {kinds.map((k) => (
          <SizeRow key={k} kind={k} value={sizes.mine[k] ?? ""} choices={sizes.choices[k] ?? []} busy={busy === k} onPick={(s) => void save(k, s)} />
        ))}
      </ul>
      {said ? (
        <p role="status" aria-live="polite" className={said.bad ? "text-sm text-foreground" : "text-sm text-muted-foreground"}>
          {said.text}
        </p>
      ) : null}
    </div>
  );
}

type RowProps = { kind: string; value: string; choices: string[]; busy: boolean; onPick: (size: string) => void };

function SizeRow({ kind, value, choices, busy, onPick }: RowProps) {
  const id = useId();
  // A kept size a chart no longer offers still shows, so it can be changed or taken off.
  const items = [{ value: "", label: "Not set" }, ...[...new Set(value ? [...choices, value] : choices)].map((s) => ({ value: s, label: s }))];
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
      <label htmlFor={id} className="text-base text-foreground">
        {SIZE_KIND_LABELS[kind]}
      </label>
      <PxSelect id={id} value={value} items={items} disabled={busy} onChange={onPick} className={`min-h-11 w-40 ${V2_SELECT}`} />
    </li>
  );
}
