"use client";

import Image from "next/image";
import { useState } from "react";

import { Markdown, MarkdownLine } from "@/components/shared/markdown";
import { initials, type Person } from "@/lib/sections/people";
import { cn } from "@/lib/utils";

/** Up to three columns of portraits. The middle one sits lowest and the third a little lower than the first. */
const COLS = ["grid-cols-1", "grid-cols-2", "grid-cols-3"] as const;
const STEPS = ["mt-0", "mt-[22%]", "mt-[10%]"] as const;

/**
 * The partners as a magazine spread (after the Team Showcase on 21st.dev, set in the house type): portraits in
 * black and white in stepped columns, and beside them (below them on a phone) the names with their roles and words.
 * Pointing at a portrait or a name, or tapping one on a phone, fades that portrait into colour, lifts its name and
 * quiets the others; moving away fades it back. The photos themselves are colour photos; only the resting state is
 * shown in black and white (owner, 16 Nov 2026).
 */
/** The new store's own corners for the portraits and type for the roles; each replaces today's whole, never merged. */
export type TeamDress = { corners: string; role: string };
const TODAY: TeamDress = { corners: "rounded-sm", role: "tracking-label text-[0.7rem] uppercase" };

export function TeamShowcase({ people, dress = TODAY }: { people: Person[]; dress?: TeamDress }) {
  const [active, setActive] = useState<string | null>(null);
  const cols = Math.min(3, people.length);
  const columns = Array.from({ length: cols }, (_, c) => people.filter((_, i) => i % cols === c));
  // A phone sends a pointer arriving just before the tap, so a tap only ever selects: it never toggles off.
  const point = (id: string) => setActive(id);

  return (
    <div className="flex flex-col items-start gap-12 md:flex-row md:items-center md:gap-14 lg:gap-20" onMouseLeave={() => setActive(null)}>
      <div className={cn("grid w-full max-w-xl gap-2 md:w-[55%] md:gap-3", COLS[cols - 1])}>
        {columns.map((column, c) => (
          <div key={c} className={cn("grid content-start gap-2 md:gap-3", STEPS[c])}>
            {column.map((p) => (
              <Portrait key={p.id} person={p} on={active === p.id} dim={active !== null && active !== p.id} onPoint={point} corners={dress.corners} />
            ))}
          </div>
        ))}
      </div>
      <ul className="grid w-full flex-1 list-none gap-8 sm:grid-cols-2 md:grid-cols-1 md:gap-9">
        {people.map((p) => (
          <NameRow key={p.id} person={p} on={active === p.id} dim={active !== null && active !== p.id} onPoint={point} role={dress.role} />
        ))}
      </ul>
    </div>
  );
}

type Row = { person: Person; on: boolean; dim: boolean; onPoint: (id: string) => void };

function Portrait({ person, on, dim, onPoint, corners }: Row & { corners: string }) {
  const { id, heading, image, alt, focus } = person;
  return (
    <div
      className={cn(
        "relative aspect-[15/16] overflow-hidden bg-muted transition-opacity duration-500 motion-reduce:transition-none",
        dim && "opacity-60",
        corners,
      )}
      onMouseEnter={() => onPoint(id)}
      onClick={() => onPoint(id)}
    >
      {image ? (
        <Image
          src={image}
          alt={alt}
          fill
          unoptimized
          sizes="(min-width: 768px) 20vw, 33vw"
          className={cn(
            "object-cover transition-[filter,scale] duration-700 ease-(--ease-soft) motion-reduce:transition-none",
            on ? "scale-[1.03] brightness-100 grayscale-0" : "brightness-[0.77] grayscale",
          )}
          style={{ objectPosition: focus }}
        />
      ) : (
        <span aria-hidden className="absolute inset-0 grid place-items-center font-luxe text-[clamp(2rem,6vw,3.75rem)] font-light text-muted-foreground">
          {initials(heading)}
        </span>
      )}
    </div>
  );
}

function NameRow({ person, on, dim, onPoint, role }: Row & { role: string }) {
  const { id, heading, eyebrow, body } = person;
  return (
    <li
      className={cn("transition-opacity duration-300 motion-reduce:transition-none", dim && "opacity-50")}
      onMouseEnter={() => onPoint(id)}
      onClick={() => onPoint(id)}
    >
      <h3 className="flex items-center gap-3 font-luxe text-[clamp(1.6rem,2.4vw,2.25rem)] leading-[1.1] font-light text-ink">
        <span
          aria-hidden
          className={cn(
            "h-3 flex-none rounded-[5px] transition-[width,background-color] duration-300 motion-reduce:transition-none",
            on ? "w-5 bg-ink" : "w-4 bg-ink/25",
          )}
        />
        <span>
          <MarkdownLine text={heading} />
        </span>
      </h3>
      {eyebrow ? (
        <p className={cn(role, "mt-2.5 ps-7 text-muted-foreground")}>
          <MarkdownLine text={eyebrow} />
        </p>
      ) : null}
      {body ? <Markdown text={body} className="mt-2.5 max-w-md ps-7 text-sm leading-relaxed text-pretty text-muted-foreground" /> : null}
    </li>
  );
}
