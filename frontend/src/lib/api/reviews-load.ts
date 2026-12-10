import { cacheLife, cacheTag } from "next/cache";

import { getReviews, type ReviewsPage } from "./reviews";

/**
 * The first page of a piece's reviews for its page, kept a minute like the API, so a review the team shows or hides
 * is seen within it. A failure is never kept: the page then shows no reviews rather than failing.
 */
export async function loadReviews(slug: string): Promise<ReviewsPage | null> {
  "use cache";
  cacheTag("products", "reviews");
  try {
    const page = await getReviews(slug);
    cacheLife({ stale: 60, revalidate: 60, expire: 600 });
    return page;
  } catch {
    cacheLife({ stale: 0, revalidate: 0, expire: 0 });
    return null;
  }
}
