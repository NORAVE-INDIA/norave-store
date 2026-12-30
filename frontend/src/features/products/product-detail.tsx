import type { ComponentProps, ComponentType, ReactNode } from "react";

import { Breadcrumb } from "@/components/shared/breadcrumb";
import { Markdown } from "@/components/shared/markdown";
import { Ornament } from "@/components/shared/ornament";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { NotifyBlock, sizeWait } from "@/features/notify/notify-block";
import type { Arrival } from "@/lib/api/delivery-load";
import type { CollectionLink, Look, Product, ProductCard, ProductImage } from "@/lib/api/products";
import type { PageSummary } from "@/lib/api/sections";
import type { FrameWords } from "@/lib/frame-words";
import { NOTIFY_DEFAULTS, type NotifyWords } from "@/lib/notify-defaults";
import { HERS, type Side, withSide } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { Lookbook, type LookbookDress } from "./lookbook";
import { ProductGallery } from "./product-gallery";
import { ProductLegal } from "./product-legal";
import { ProductQuestions } from "./product-questions";
import { type ProductChoice, ProductPurchase } from "./product-purchase";

const LAYOUT = "container-page grid gap-8 py-8 lg:grid-cols-2 lg:gap-16 lg:py-12";

/**
 * The product page's dress: the new store passes its own layout, name, photos and purchase block (client components
 * from its own client files) and the promise row under the purchase. What the page holds stays one.
 */
export type ProductDress = {
  layout: string;
  title: string;
  ornament: boolean;
  Gallery: ComponentType<{ images: ProductImage[]; name: string; slug: string; start?: number }>;
  Purchase: ComponentType<ComponentProps<typeof ProductPurchase>>;
  Promise?: ComponentType<{ words: FrameWords; sizes: boolean }>;
  /** Under the purchase: when the piece arrives and the shopper's pin code; when set, the page loads the days. */
  Delivery?: ComponentType<{ product: Product; arrival: Arrival | null }>;
  /** Above the description: the first details, large. */
  Facts?: ComponentType<{ details: Product["details"] }>;
  /** Below the description: the details and the questions (the new store makes them tabs with delivery and returns). */
  Extras: ComponentType<{ product: Product; pages: PageSummary[]; words?: FrameWords }>;
  /** The runway of the looks the piece is worn in. */
  lookbook?: LookbookDress;
  /** The looks it is worn in that are told as in a Lookbook: every women's look and the men's whole photos. */
  Worn?: ComponentType<{ looks: Look[]; side: Side | null }>;
  /** The pieces the team picked to wear with this one (U4), under the looks and above More from. */
  Pairs?: ComponentType<{ cards: ProductCard[]; side: Side | null }>;
  /** More pieces from the piece's first collection, under the looks; when set, the page loads them. */
  More?: ComponentType<{ collection: CollectionLink; cards: ProductCard[]; side: Side | null }>;
  /** The pieces looked at lately on this device (U3), under More from; it remembers this piece. */
  Recent?: ComponentType<{ current: string }>;
};
export const TODAY_PRODUCT: ProductDress = {
  layout: LAYOUT,
  title: "font-luxe text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.02] font-light text-balance text-ink",
  ornament: true,
  Gallery: ProductGallery,
  Purchase: ProductPurchase,
  Extras: TodayExtras,
};

/** Today's details and questions, each a block of its own. */
function TodayExtras({ product }: { product: Product }) {
  return (
    <>
      <ProductLegal legal={product.legal ?? null} details={product.details} />
      <ProductQuestions questions={product.questions} />
    </>
  );
}

type Props = {
  product: Product;
  /** The size and colour named in the page address, if any. */
  choice?: ProductChoice;
  /** The photo to open on (from 0), named in the page address by the home page's photo grid. */
  start?: number;
  /** A page called size-guide is published, so the size picker can point to it. */
  sizeGuide?: boolean;
  /** A page called pre-orders is published, so a Pre-order product can point to it. */
  preorderGuide?: boolean;
  /** The Notify me words from Mission Control; the store's own plain words when none are given. */
  notify?: NotifyWords;
  /** The new store's frame words, for the promise row. */
  frame?: FrameWords;
  /** The published reading pages, for the links to delivery and returns. */
  pages?: PageSummary[];
  /** Other pieces of the first collection, for the dress's More. */
  more?: ProductCard[];
  /** When a piece bought now arrives, for the dress's Delivery. */
  arrival?: Arrival | null;
  /** The piece's reviews, under the details. */
  reviews?: ReactNode;
  /** What buyers say about the fit, from the reviews (U5), "" until enough said it. */
  buyersFit?: string;
  /** The side a piece made for men or for women belongs to, once the store has two; its ways onwards stay there. */
  side?: Side | null;
  dress?: ProductDress;
};

/** The product page body: gallery on one side, the details on the other. */
export function ProductDetail({ product, choice, start = 0, sizeGuide = false, preorderGuide = false, notify = NOTIFY_DEFAULTS, frame, pages = [], more = [], arrival = null, reviews = null, buyersFit = "", side = null, dress = TODAY_PRODUCT }: Props) {
  const home = product.collections[0];
  // The runway takes the men's cut-outs only. A women's look or a whole photo is told as in its Lookbook.
  const runway = product.lookbook.filter((l) => l.side !== "women" && l.kind !== "scene");
  const worn = product.lookbook.filter((l) => !runway.includes(l));
  return (
    <>
      <ProductBody
        product={product}
        choice={choice}
        start={start}
        sizeGuide={sizeGuide}
        preorderGuide={preorderGuide}
        notify={notify}
        frame={frame}
        pages={pages}
        arrival={arrival}
        buyersFit={buyersFit}
        side={side}
        dress={dress}
      />
      {reviews}
      <Lookbook looks={runway} name={product.name} dress={dress.lookbook} />
      {dress.Worn && worn.length > 0 ? <dress.Worn looks={worn} side={side} /> : null}
      {dress.Pairs && product.pairs.length > 0 ? <dress.Pairs cards={product.pairs} side={side} /> : null}
      {dress.More && home && more.length > 0 ? <dress.More collection={home} cards={more} side={side} /> : null}
      {dress.Recent ? <dress.Recent current={product.slug} /> : null}
    </>
  );
}

function ProductBody({ product, choice, start = 0, sizeGuide, preorderGuide, notify = NOTIFY_DEFAULTS, frame, pages = [], arrival = null, buyersFit = "", side = null, dress = TODAY_PRODUCT }: Props) {
  // The breadcrumb goes back through the product's first collection when it is in one.
  const home = product.collections?.[0];
  const trail = [{ label: "Home", href: side === "women" ? HERS.home : "/" }, ...(home ? [{ label: home.name, href: withSide(`/collections/${home.slug}`, side) }] : [])];
  return (
    <article className={dress.layout}>
      {/* Keyed by the photo, so a new ?photo= on the same page opens on it. */}
      <dress.Gallery key={start} images={product.images} name={product.name} slug={product.slug} start={start} />
      <div className="group/buy flex flex-col gap-8 under-header lg:sticky lg:self-start">
        <Breadcrumb trail={trail} />
        <h1 className={dress.title}>{product.name}</h1>
        {dress.ornament ? <Ornament className="justify-start" /> : null}
        <dress.Purchase
          product={product}
          choice={choice}
          sizeGuide={sizeGuide}
          preorderGuide={preorderGuide}
          buyersFit={buyersFit}
          notifySlot={<NotifyBlock list={{ kind: "product", slug: product.slug }} words={notify} />}
          sizeWait={sizeWait(notify)}
        />
        {dress.Delivery ? <dress.Delivery product={product} arrival={arrival} /> : null}
        {dress.Promise && frame ? <dress.Promise words={frame} sizes={new Set(product.variants.map((v) => v.size).filter(Boolean)).size > 1} /> : null}
        {dress.Facts ? <dress.Facts details={product.details} /> : null}
        {product.description.trim() ? (
          <section aria-labelledby="description-heading">
            <h2 id="description-heading" className="sr-only">Description</h2>
            {/* A single line break typed in Mission Control stays one: Markdown keeps it only after two spaces. */}
            <Markdown
              text={product.description.replace(/([^\n])\n(?!\n)/g, "$1  \n")}
              className="max-w-prose text-base leading-relaxed text-pretty text-muted-foreground [&_strong]:text-foreground"
            />
          </section>
        ) : null}
        <dress.Extras product={product} pages={pages} words={frame} />
      </div>
    </article>
  );
}

/** Loading placeholder with the shape of the product page, in either store's layout (the new one rounds its shapes). */
export function ProductDetailSkeleton({ layout = LAYOUT }: { layout?: string }) {
  return (
    <div aria-busy aria-label="Loading product" className={layout}>
      <div className="v2:lg:flex v2:lg:gap-3 v2:lg:self-start">
        <div className="hidden w-16 shrink-0 flex-col gap-2 pt-1 v2:lg:flex">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="size-16 rounded-inner" />
          ))}
        </div>
        <Skeleton className="aspect-[4/5] w-full v2:rounded-card v2:lg:max-w-(--stage)" />
      </div>
      <div className="flex flex-col gap-6">
        <Skeleton className="h-3 w-40" />
        <Skeleton className={cn("h-12", skeletonWidth(1))} />
        <Skeleton className={cn("h-6", skeletonWidth(2))} />
        <div className="flex gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="size-11 v2:w-14 v2:rounded-full" />
          ))}
        </div>
        <Skeleton className={cn("h-4", skeletonWidth(3))} />
        <Skeleton className={cn("h-4", skeletonWidth(5))} />
        <Skeleton className={cn("h-4", skeletonWidth(4))} />
      </div>
    </div>
  );
}
