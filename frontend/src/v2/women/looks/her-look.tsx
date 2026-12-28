import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { HeadingRise } from "@/components/shared/heading-rise";
import { Markdown } from "@/components/shared/markdown";
import { ProductImage } from "@/components/shared/product-image";
import type { Look, LookPiece } from "@/lib/api/products";
import { formatPrice } from "@/lib/format/price";
import { FULL_WIDTH } from "@/lib/photo-sizes";
import { cn } from "@/lib/utils";

import { HER_ARROW, HER_ZOOM } from "../kit";
import { closeOnLeft, isWide, pinOnPhone } from "./pins";

type Level = "h2" | "h3";
type Props = { look: Look; level?: Level; /** The words on the left and the photo on the right, for every second tall look. */ flip?: boolean; /** The first photo of its page. */ priority?: boolean };
type Shot = Look["shots"][number];

const pieceHref = (p: LookPiece) => `/products/${p.slug}`;
const place = (n: number) => `${(n * 100).toFixed(2)}%`;

/**
 * A pearl on each piece worn, leading to it. The rows beside the photo name the same pieces with their prices, so the
 * pearls are left out of the reading and Tab order. A pearl and its row light up together (`data-look` in women.css).
 */
function Pins({ look }: { look: Look }) {
  const wide = isWide(look);
  return look.pieces.map((p, i) => {
    const phone = wide ? pinOnPhone(p.x, look.image, look.focus) : p.x;
    return (
      <Link
        key={p.slug}
        href={pieceHref(p)}
        tabIndex={-1}
        aria-hidden
        data-piece={i}
        // Where Mission Control put the pin, on the whole photo and on the slice a phone shows.
        style={{ "--x": place(p.x), "--y": place(p.y), "--phone": place(phone ?? 0) } as React.CSSProperties}
        className={cn("absolute top-(--y) left-(--phone) z-10 grid size-11 -translate-1/2 place-items-center rounded-full outline-none md:left-(--x)", phone === null && "max-md:hidden")}
      >
        <span className="pearl size-4.5 rounded-full" />
      </Link>
    );
  });
}

function PieceRows({ pieces }: { pieces: LookPiece[] }) {
  if (pieces.length === 0) return null;
  return (
    <ul className="mt-6 list-none rounded-[1.4rem] bg-(--plate) px-4 py-1.5">
      {pieces.map((p, i) => (
        <li key={p.slug} className="border-b border-border last:border-0">
          <Link href={pieceHref(p)} data-piece={i} className="group flex min-h-14 w-full items-center gap-3 rounded-lg py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden className="pearl size-3 flex-none rounded-full" />
            <span className="min-w-0 flex-1 font-luxe text-xl leading-tight font-medium text-foreground">{p.name}</span>
            <span className="text-sm font-semibold text-foreground tabular-nums">{formatPrice(p.price_paise)}</span>
            <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function LookWords({ look, level }: { look: Look; level: Level }) {
  return (
    <>
      {look.title ? <HeadingRise as={level} id={`look-${look.id}`} text={look.title} className="font-luxe text-[clamp(2.4rem,4.6vw,4.25rem)] leading-[0.94] font-light text-balance text-foreground italic" /> : null}
      {look.line ? <Markdown text={look.line} className="mt-3 text-base leading-relaxed text-pretty text-foreground" /> : null}
      <PieceRows pieces={look.pieces} />
    </>
  );
}

/** A closer photo, held on its focus point. */
function Close({ shot, sizes, className }: { shot: Shot; sizes: string; className: string }) {
  return (
    <span className="contents" style={{ "--focus": shot.focus } as React.CSSProperties} /* the point Mission Control keeps in view */>
      <ProductImage image={shot.image} sizes={sizes} className={cn("w-full object-cover object-(--focus)", className)} />
    </span>
  );
}

/** The rest of the closer photos, each leading to the piece it shows. */
function ShotTiles({ shots, pieces }: { shots: Shot[]; pieces: LookPiece[] }) {
  if (shots.length === 0) return null;
  const sizes = "(min-width: 768px) 18vw, 33vw";
  const tile = "block overflow-hidden [clip-path:url(#her-curve)]";
  return (
    <ul className="grid list-none grid-cols-3 gap-2.5 md:gap-4">
      {shots.map((s, i) => {
        const at = pieces.findIndex((p) => p.slug === s.piece?.slug);
        return (
          <li key={i} className="drop-shadow-(--her-shadow) has-focus-visible:[filter:var(--her-focus)]">
            {s.piece ? (
              <Link href={pieceHref(s.piece)} aria-label={`See ${s.piece.name}`} data-piece={at < 0 ? undefined : at} className={cn(tile, "group outline-none")}>
                <Close shot={s} sizes={sizes} className={cn("aspect-[3/4] [@media(hover:hover)]:group-hover:scale-[1.04]", HER_ZOOM)} />
              </Link>
            ) : (
              <span className={tile}>
                <Close shot={s} sizes={sizes} className="aspect-[3/4]" />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The close photo on a phone: a small framed picture laid over the big one's lower corner. */
const LAID = "relative z-20 -mt-24 w-[46%] drop-shadow-(--her-shadow)";

const named = (look: Look) => (look.title ? { "aria-labelledby": `look-${look.id}` } : { "aria-label": "A look" });

/** A tall photo with a pearl on every piece, a close one laid over its edge, the words and the pieces beside it. */
function TallLook({ look, level = "h2", flip = false, priority }: Props) {
  const [close, ...more] = look.shots;
  const cut = look.kind === "cut_out";
  return (
    <article {...named(look)} data-look className="grid gap-y-8 md:grid-cols-12 md:items-center md:gap-x-6">
      <div className={cn("relative md:col-span-6 md:row-start-1", flip ? "md:col-start-7" : "md:col-start-1")}>
        <div className="drop-shadow-(--her-shadow)">
          <div className={cn("[clip-path:url(#her-curve-tall)]", cut && "bg-(--plate) pt-[8%]")}>
            {/* At its own shape, so each pearl stands where it was put. */}
            <ProductImage image={{ ...look.image, alt: look.image.alt || look.title }} sizes={`(min-width: 768px) 50vw, ${FULL_WIDTH}`} priority={priority} className="h-auto w-full" />
          </div>
        </div>
        <Pins look={look} />
      </div>
      <div className={cn("relative flex flex-col gap-7 md:col-span-6 md:row-start-1", flip ? "md:col-start-1 md:items-end" : "md:col-start-7")}>
        {close ? (
          <div className={cn(LAID, "md:mt-0 md:w-[58%]", closeOnLeft(look.pieces) ? "mr-auto" : "ml-auto", flip ? "md:-mr-16 md:ml-0" : "md:mr-auto md:-ml-16")}>
            <div className="bg-(--plate-solid) p-1.5 [clip-path:url(#her-curve)] md:p-2">
              <Close shot={close} sizes="(min-width: 768px) 28vw, 46vw" className="aspect-[3/4] [clip-path:url(#her-curve)]" />
            </div>
          </div>
        ) : null}
        <div className={cn("w-full md:max-w-md", flip ? "md:pr-6" : "md:pl-6")}>
          <LookWords look={look} level={level} />
          {more.length > 0 ? <div className="mt-7"><ShotTiles shots={more} pieces={look.pieces} /></div> : null}
        </div>
      </div>
    </article>
  );
}

/** A look told in several photos, like one afternoon: wide across the page, then closer, then what was on the table. */
function WideLook({ look, level = "h2", priority }: Props) {
  const [close, ...more] = look.shots;
  const shape = { "--shape": look.image.width / look.image.height, "--focus": look.focus } as React.CSSProperties;
  return (
    <article {...named(look)} data-look className="grid gap-y-8 md:grid-cols-12 md:gap-x-6 md:gap-y-10">
      <div className="relative md:col-span-12">
        {/* The photo's own shape and the point Mission Control keeps in view on a phone. */}
        <div style={shape} className="drop-shadow-(--her-shadow)">
          <ProductImage
            image={{ ...look.image, alt: look.image.alt || look.title }}
            sizes="(min-width: 768px) 92vw, 180vw"
            priority={priority}
            className="aspect-[4/5] w-full object-cover object-(--focus) [clip-path:url(#her-curve-tall)] md:aspect-(--shape) md:[clip-path:url(#her-curve-wide)]"
          />
        </div>
        <Pins look={look} />
      </div>
      {close ? (
        <div className={cn(LAID, closeOnLeft(look.pieces) ? "mr-auto" : "ml-auto", "md:col-span-5 md:col-start-1 md:row-start-2 md:mt-0 md:w-full")}>
          <div className="max-md:bg-(--plate-solid) max-md:p-1.5 max-md:[clip-path:url(#her-curve)] md:h-full">
            <Close shot={close} sizes="(min-width: 768px) 38vw, 46vw" className="aspect-[3/4] [clip-path:url(#her-curve)] md:h-full" />
          </div>
        </div>
      ) : null}
      <div className={cn("flex flex-col justify-between gap-8", close ? "md:col-span-7 md:col-start-6 md:row-start-2 md:pl-6" : "md:col-span-8 md:col-start-3")}>
        <div className={close ? "md:max-w-lg" : undefined}>
          <LookWords look={look} level={level} />
        </div>
        <ShotTiles shots={more} pieces={look.pieces} />
      </div>
    </article>
  );
}

/** One look of her Lookbook, laid out by the shape of its photo. His see-through pictures stand on a frosted plate. */
export function HerLook(props: Props) {
  return isWide(props.look) ? <WideLook {...props} /> : <TallLook {...props} />;
}
