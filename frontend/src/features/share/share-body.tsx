import Link from "next/link";
import { connection } from "next/server";
import { type ComponentType, Suspense } from "react";

import { LoadFailed } from "@/components/layout/load-failed";
import { TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { type CollectionDress, CollectionView } from "@/features/collections/collection-view";
import { Lookbook } from "@/features/products/lookbook";
import { ShareGate } from "@/features/share/share-gate";
import { SharePresence } from "@/features/share/share-presence";
import { queryString, readQuery } from "@/lib/api/collection-query";
import { loadCollection } from "@/lib/api/collections-load";
import { getLooks, type Look } from "@/lib/api/looks";
import { loadSite } from "@/lib/api/site";
import { loadShare } from "@/lib/share-server";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The route's own props, plus how the new store draws what is shared: today's look when left out. */
type Props = {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  collection?: CollectionDress;
  lookbook?: ComponentType<{ looks: Look[] }>;
};

/** The quiet column the gate and the ended link sit in, under the store's own header. */
function Note({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="container-page flex flex-1 flex-col items-center justify-center py-20">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
        {/* Balanced in the new look, so a long collection name never leaves one word alone on the last line. */}
        <h1 className="font-luxe text-3xl leading-tight text-ink sm:text-4xl v2:text-balance">{title}</h1>
        {children}
      </div>
    </section>
  );
}

/**
 * A share link (Phase 17b): the lookbook or a collection a buyer, stockist or the press was sent. A link that asks for
 * an email shows the email and code steps first; an ended or switched off link says so calmly with nothing behind it.
 * Plan: norave-workspace/08-strategy/tech/PHASE-17-SHARE-TOOLS-PLAN.md.
 */
export function ShareRoute(props: Props) {
  return (
    <Suspense
      fallback={
        <section className="container-page flex flex-1 flex-col items-center justify-center py-20">
          <div className="flex w-full max-w-sm flex-col items-center gap-6">
            <Skeleton className="h-9 w-64 max-w-full rounded-sm" />
            <Skeleton className="h-4 w-56 max-w-full rounded-sm" />
            {/* The gate's email field: a pill in the new store's look. */}
            <Skeleton className="h-12 w-full rounded-sm v2:rounded-full" />
          </div>
        </section>
      }
    >
      <ShareBody {...props} />
    </Suspense>
  );
}

async function ShareBody({ params, searchParams, collection: collectionDress, lookbook: Whole }: Props) {
  // Read for every visit (this browser's opening), never built ahead, as the tracking page.
  await connection();
  const [{ key }, picks] = await Promise.all([params, searchParams]);
  const result = await loadShare(key);
  if (result.state === "gone") {
    return (
      <Note title="This link has ended">
        <p className="text-sm text-pretty text-muted-foreground">Ask the person who sent it for a new one.</p>
        <Link href="/" className={TEXT_BUTTON}>
          <ButtonIcon label="Go to the store" />
          Go to the store
        </Link>
      </Note>
    );
  }
  if (result.state === "unavailable") return <LoadFailed title="This link could not open just now." />;
  const { share } = result;
  if (!share.open) {
    return (
      <Note title={share.kind === "lookbook" ? "The lookbook, shared with you" : `${share.collection_name}, shared with you`}>
        <ShareGate shareKey={key} gate={share.gate} />
      </Note>
    );
  }
  const presence = <SharePresence shareKey={key} email={share.email} look={share.kind === "lookbook" ? "lookbook" : share.collection_slug} />;
  if (share.kind === "lookbook") {
    const [looks, site] = await Promise.all([getLooks(Whole ? "men" : undefined), loadSite()]);
    return (
      <>
        {looks.length === 0 ? (
          <Note title="The lookbook is being made">
            <p className="text-sm text-muted-foreground">New looks are on their way. Please look again soon.</p>
          </Note>
        ) : Whole ? (
          <Whole looks={looks} />
        ) : (
          <Lookbook looks={looks} name={site.state === "ready" ? site.site.brand.name : ""} lead />
        )}
        {presence}
      </>
    );
  }
  const query = readQuery(picks);
  const [collection, site] = await Promise.all([loadCollection(share.collection_slug, queryString(query)), loadSite()]);
  if (collection.state !== "ready") return <LoadFailed title="This link could not open just now." />;
  return (
    <>
      <CollectionView page={collection.page} query={query} trail={[]} notify={site.state === "ready" ? site.site.notify : undefined} dress={collectionDress} />
      {presence}
    </>
  );
}
