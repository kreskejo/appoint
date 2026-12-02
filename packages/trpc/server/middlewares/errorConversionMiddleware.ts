import { TRPCError } from "@trpc/server";

import { convertErrorWithCodeToTRPCError } from "../lib/toTRPCError";
import { middleware } from "../trpc";

/**
 * Converts errors thrown by other layers to TRPCError.
 *
 * `next()` does not throw when a procedure fails. It returns a result with `ok: false`, and an error
 * that was not a TRPCError arrives wrapped as INTERNAL_SERVER_ERROR with the original as its cause.
 * A try/catch around `next()` therefore never sees a handler's error; the result has to be inspected.
 */
export const errorConversionMiddleware = middleware(async ({ next }) => {
  const result = await next();

  // Only an error that tRPC had to wrap is converted. A handler that throws a TRPCError of its own has
  // already chosen code and message, even when it attaches the underlying error as cause.
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR" && result.error.cause) {
    const converted = convertErrorWithCodeToTRPCError(result.error.cause);
    if (converted instanceof TRPCError && converted !== result.error) {
      throw converted;
    }
  }

  return result;
});
