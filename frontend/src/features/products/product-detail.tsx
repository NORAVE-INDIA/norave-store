import { Breadcrumb } from "@/components/shared/breadcrumb";
import { Ornament } from "@/components/shared/ornament";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { NotifyBlock } from "@/features/notify/notify-block";
import type { Product } from "@/lib/api/products";
import { NOTIFY_DEFAULTS, type NotifyWords } from "@/lib/notify-defaults";
import { cn } from "@/lib/utils";

import { Lookbook } from "./lookbook";
import { ProductGallery } from "./product-gallery";
import { ProductLegal } from "./product-legal";
import { ProductQuestions } from "./product-questions";
import { type ProductChoice, ProductPurchase } from "./product-purchase";

const LAYOUT = "container-page grid gap-8 py-8 lg:grid-cols-2 lg:gap-16 lg:py-12";

type Props = {
  product: Product;
  /** The size and colour named in the page address, if any. */
  choice?: ProductChoice;
  /** A page called size-guide is published, so the size picker can point to it. */
  sizeGuide?: boolean;
  /** A page called pre-orders is published, so a Pre-order product can point to it. */
  preorderGuide?: boolean;
  /** The Notify me words from Mission Control; the store's own plain words when none are given. */
  notify?: NotifyWords;
};

/** The product page body: gallery on one side, the details on the other. */
export function ProductDetail({ product, choice, sizeGuide = false, preorderGuide = false, notify = NOTIFY_DEFAULTS }: Props) {
  const paragraphs = product.description.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <>
      <ProductBody product={product} paragraphs={paragraphs} choice={choice} sizeGuide={sizeGuide} preorderGuide={preorderGuide} notify={notify} />
      <Lookbook looks={product.lookbook} name={product.name} />
    </>
  );
}

function ProductBody({ product, paragraphs, choice, sizeGuide, preorderGuide, notify = NOTIFY_DEFAULTS }: Props & { paragraphs: string[] }) {
  // The breadcrumb goes back through the product's first collection when it is in one.
  const home = product.collections?.[0];
  const trail = [{ label: "Home", href: "/" }, ...(home ? [{ label: home.name, href: `/collections/${home.slug}` }] : [])];
  return (
    <article className={LAYOUT}>
      <ProductGallery images={product.images} name={product.name} />
      <div className="flex flex-col gap-8 lg:sticky lg:top-24 lg:self-start">
        <Breadcrumb trail={trail} />
        <h1 className="font-luxe text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.02] font-light text-balance text-ink">{product.name}</h1>
        <Ornament className="justify-start" />
        <ProductPurchase
          product={product}
          choice={choice}
          sizeGuide={sizeGuide}
          preorderGuide={preorderGuide}
          notifySlot={<NotifyBlock list={{ kind: "product", slug: product.slug }} words={notify} />}
        />
        {paragraphs.length > 0 ? (
          <section aria-labelledby="description-heading" className="flex max-w-prose flex-col gap-4 text-base leading-relaxed text-pretty text-muted-foreground">
            <h2 id="description-heading" className="sr-only">Description</h2>
            {paragraphs.map((p, i) => (
              <p key={i} className="whitespace-pre-line">{p}</p>
            ))}
          </section>
        ) : null}
        <ProductLegal legal={product.legal ?? null} details={product.details} />
        <ProductQuestions questions={product.questions} />
      </div>
    </article>
  );
}

/** Loading placeholder with the shape of the product page. */
export function ProductDetailSkeleton() {
  return (
    <div aria-busy aria-label="Loading product" className={LAYOUT}>
      <Skeleton className="aspect-[4/5] w-full" />
      <div className="flex flex-col gap-6">
        <Skeleton className="h-3 w-40" />
        <Skeleton className={cn("h-12", skeletonWidth(1))} />
        <Skeleton className={cn("h-6", skeletonWidth(2))} />
        <div className="flex gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="size-11" />
          ))}
        </div>
        <Skeleton className={cn("h-4", skeletonWidth(3))} />
        <Skeleton className={cn("h-4", skeletonWidth(5))} />
        <Skeleton className={cn("h-4", skeletonWidth(4))} />
      </div>
    </div>
  );
}
