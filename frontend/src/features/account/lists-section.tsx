"use client";

import Link from "next/link";
import { useState } from "react";

import { TEXT_BUTTON } from "@/components/shared/solid-button";

import { goSignInAgain, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

/** A Notify me list as the page shows it, with its day already written in words by the server. */
export type ListLine = { id: string; href: string | null; name: string; joined: string };

/**
 * Lists you are on: each Notify me list, newest first, with Leave. A piece no longer on the store keeps its line
 * (without a link) so it can still be left. null: the lists could not be read just now.
 */
export function ListsSection({ lists: start }: { lists: ListLine[] | null }) {
  const [lists, setLists] = useState(start);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [left, setLeft] = useState("");

  if (lists === null) return <p className="text-sm text-muted-foreground">Your lists could not be read just now. Please try again in a moment.</p>;

  const leave = async (l: ListLine) => {
    setBusy(l.id);
    setError("");
    setLeft("");
    const res = await sendAccount("DELETE", `/api/account/lists/${l.id}`, {});
    setBusy(null);
    if (!res.ok && res.code === "SIGNED_OUT") return goSignInAgain("/account");
    // Already off the list is as good as leaving it.
    if (!res.ok && res.code !== "NOT_ON_LIST") {
      setError(res.message);
      return;
    }
    setLists((all) => (all ?? []).filter((x) => x.id !== l.id));
    setLeft(`You left the list for ${l.name || "that piece"}.`);
  };

  return (
    <div className="flex flex-col gap-4">
      {lists.length === 0 ? (
        <p className="text-sm text-pretty text-muted-foreground">You are not on any lists. Tap Notify me on a piece, or a size that is sold out, and we will tell you when it is here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {lists.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
              <div className="flex min-w-0 flex-col gap-1">
                {l.href ? (
                  <Link href={l.href} className="break-words text-base text-foreground underline-offset-4 hover:underline">
                    {l.name}
                  </Link>
                ) : (
                  <p className="text-base text-muted-foreground">{l.name || "A piece no longer on the store"}</p>
                )}
                {l.joined ? <p className="text-sm text-muted-foreground">Joined {l.joined}</p> : null}
              </div>
              <button
                type="button"
                disabled={busy !== null}
                aria-busy={busy === l.id}
                aria-label={`Leave the list for ${l.name || "this piece"}`}
                onClick={() => void leave(l)}
                className={TEXT_BUTTON}
              >
                <ButtonIcon label={busy === l.id ? "Leaving" : "Leave"} />
                {busy === l.id ? "Leaving" : "Leave"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {left}
      </p>
    </div>
  );
}
