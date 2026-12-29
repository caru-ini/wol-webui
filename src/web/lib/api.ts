import { DetailedError, hc } from "hono/client";
import { z } from "zod";

import type { AppType } from "@/server/app.ts";

/** Typed client for `/api`, such as `api.devices.$get()`. Read replies with `parseResponse`. */
export const { api } = hc<AppType>("/");

const errorSchema = z.object({ data: z.object({ error: z.string() }) });

/** The server's own words when it sent any. */
export const errorMessage = (error: unknown) => {
  const detail = error instanceof DetailedError ? errorSchema.safeParse(error.detail) : undefined;
  return detail?.success ? detail.data.data.error : "Can't reach wol. Try again.";
};

export const isSignedOut = (error: unknown) =>
  error instanceof DetailedError && error.statusCode === 401;
