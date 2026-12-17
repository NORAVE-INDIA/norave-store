"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";

import { OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton } from "@/components/ui/skeleton";
import { useSignedIn } from "@/features/account/use-signed-in";
import { OwnReview } from "@/features/orders/line-review";
import { type OpenReview, openReviewSchema } from "@/lib/api/checkout";
import { cn } from "@/lib/utils";
import { ButtonIcon } from "@/components/shared/button-icon";

/** A session that ended while the page was open: shown as signed out, so Write a review leads to sign in. */
const SIGNED_OUT = "signed_out" as const;

/**
 * The shopper's own review on a piece's page (anyone may review, owner 11 Dec 2026). Signed out: Write a review asks
 * them to sign in and brings them back here. Signed in: Write a review, or their review with where it stands. Someone
 * who kept the piece is sent to that order, where the review shows as a verified buyer's and takes the place of one
 * written here before. Read in the browser, so the piece's page itself stays the same for everyone.
 */
export function MyReview({ slug, name }: { slug: string; name: string }) {
  const signedIn = useSignedIn();
  const client = useQueryClient();
  const endpoint = `/api/products/${slug}/my-review`;
  const key = ["account", "my-review", slug] as const;
  const query = useQuery({
    queryKey: key,
    enabled: signedIn,
    queryFn: async (): Promise<OpenReview | typeof SIGNED_OUT> => {
      const res = await fetch(endpoint, { credentials: "same-origin", cache: "no-store" });
      if (res.status === 401) return SIGNED_OUT;
      if (!res.ok) throw new Error("Your review could not load just now.");
      return openReviewSchema.parse(await res.json());
    },
  });

  if (!signedIn || query.data === SIGNED_OUT) {
    return (
      <div className="flex flex-col gap-2">
        <Link href={`/sign-in?next=${encodeURIComponent(`/products/${slug}#reviews`)}`} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
          <ButtonIcon label="Write a review" />
          Write a review
        </Link>
        <p className="text-sm text-muted-foreground">Sign in to share how it wears.</p>
      </div>
    );
  }
  if (query.isPending) return <Skeleton className="h-12 w-44 rounded-sm v2:rounded-full" />;
  if (query.isError) {
    return (
      <p className="text-sm text-muted-foreground">
        Your review could not load just now.{" "}
        <button type="button" onClick={() => void query.refetch()} className={cn(TEXT_BUTTON, "min-h-0 align-baseline")}>
          <ButtonIcon label="Try again" />
          Try again
        </button>
      </p>
    );
  }
  const { review, kept_order: kept } = query.data;
  return (
    <div className="flex flex-col gap-3">
      {kept ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-pretty text-muted-foreground">
            {review
              ? "You have this piece now. Review it from your order to show as a verified buyer, and that review takes the place of this one."
              : "You have this piece. Review it from your order, so it shows as a verified buyer."}
          </p>
          <Link href={`/orders/${kept}`} className={cn(OUTLINE_BUTTON, "sm:w-auto sm:self-start")}>
            <ButtonIcon label="Review it from your order" />
            Review it from your order
          </Link>
        </div>
      ) : null}
      <OwnReview
        review={review}
        canWrite={!kept}
        piece={{ name, size: "", slug }}
        endpoint={endpoint}
        onChanged={(answer) => {
          const page = openReviewSchema.safeParse(answer);
          if (page.success) client.setQueryData(key, page.data);
          else void query.refetch();
        }}
      />
    </div>
  );
}
