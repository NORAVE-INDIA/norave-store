import type { NextRequest } from "next/server";

import { NOT_FOUND, passReviewImage } from "@/lib/review-image";

/**
 * A buyer's photo on a piece's page, passed through from the store API, which gives it only while its review is shown
 * with its photos. Anything else is not found.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  if (!/^[1-5]$/.test(n)) return NOT_FOUND();
  return passReviewImage(request, id, `photos/${n}`, ["image/jpeg"]);
}
