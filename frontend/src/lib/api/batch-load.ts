import { type Batch, batchReplySchema } from "./batch";
import { apiGet } from "./client";

const SLUG = /^[a-z0-9-]{1,120}$/;

/** The live batch of a product, never cached, or null when it has none. Server only. Throws ApiError on failure. */
export async function getBatch(slug: string, headers?: Record<string, string>): Promise<Batch | null> {
  if (!SLUG.test(slug)) return null;
  return (await apiGet(`/v1/products/${slug}/batch`, batchReplySchema, headers)).batch;
}
