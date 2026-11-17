import { z } from "zod";

import { env } from "@/lib/env";
import { originHeaders } from "@/lib/origin-lock";

/** The error envelope every store API endpoint returns. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
    request_id: z.string().optional(),
  }),
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const TIMEOUT_MS = 8000;

/**
 * Server side GET to the store API, parsed with the given schema. Network
 * failures and timeouts become ApiError with code "UNREACHABLE". extraHeaders is for the few calls that carry
 * their own credential (the preview link).
 */
export async function apiGet<T>(path: string, schema: z.ZodType<T>, extraHeaders?: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(new URL(path, env.API_URL_INTERNAL), {
      headers: { Accept: "application/json", ...originHeaders(env.ORIGIN_SECRET), ...extraHeaders },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(503, "UNREACHABLE", "The store service could not be reached.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) {
      const e = parsed.data.error;
      throw new ApiError(res.status, e.code, e.message, e.request_id);
    }
    throw new ApiError(res.status, "UNKNOWN", "The store service sent an unexpected answer.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(502, "BAD_SHAPE", "The store service sent data in an unexpected shape.");
  }
  return parsed.data;
}
