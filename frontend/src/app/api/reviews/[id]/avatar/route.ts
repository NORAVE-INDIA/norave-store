import type { NextRequest } from "next/server";

import { passReviewImage } from "@/lib/review-image";

/**
 * The photo of who wrote a shown review, from the store's own address so the shopper's browser never asks Google for
 * it. No photo: not found, and the page shows the writer's first letter instead.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return passReviewImage(request, id, "avatar", ["image/jpeg", "image/png", "image/webp"]);
}
