import Link from "next/link";

import { Ornament } from "@/components/shared/ornament";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import type { Product } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { Lookbook } from "./lookbook";
import { ProductGallery } from "./product-gallery";
import { ProductPurchase } from "./product-purchase";

const LAYOUT = "container-page grid gap-8 py-8 lg:grid-cols-2 lg:gap-16 lg:py-12";

/** The product page body: gallery on one side, the details on the other. */
export function ProductDetail({ product }: { product: Product }) {
  const paragraphs = product.description.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <>
      <ProductBody product={product} paragraphs={paragraphs} />
      <Lookbook looks={product.lookbook} name={product.name} />
    </>
  );
}

function ProductBody({ product, paragraphs }: { product: Product; paragraphs: string[] }) {
  return (
    <article className={LAYOUT}>
      <ProductGallery images={product.images} name={product.name} />
      <div className="flex flex-col gap-8 lg:sticky lg:top-24 lg:self-start">
        <Link href="/" className="tracking-label inline-flex min-h-11 items-center text-[0.7rem] uppercase text-muted-foreground transition-colors hover:text-foreground">
          Back to the home page
        </Link>
        <h1 className="font-luxe text-[clamp(2.25rem,5vw,3.75rem)] leading-[1.02] font-light text-balance text-ink">{product.name}</h1>
        <Ornament className="justify-start" />
        <ProductPurchase product={product} />
        {paragraphs.length > 0 ? (
          <section aria-labelledby="description-heading" className="flex max-w-prose flex-col gap-4 text-base leading-relaxed text-pretty text-muted-foreground">
            <h2 id="description-heading" className="sr-only">Description</h2>
            {paragraphs.map((p, i) => (
              <p key={i} className="whitespace-pre-line">{p}</p>
            ))}
          </section>
        ) : null}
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
