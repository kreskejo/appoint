import superjson from "superjson";

import { initTRPC, TRPCError } from "@trpc/server";

import type { createContextInner } from "./createContext";
import { errorFormatter } from "./errorFormatter";
import { exceedsArrayItemLimit, MAX_INPUT_ARRAY_ITEMS } from "./inputSize";

export const tRPCContext = initTRPC.context<typeof createContextInner>().create({
  transformer: superjson,
  errorFormatter,
});

export const router = tRPCContext.router;
export const mergeRouters = tRPCContext.mergeRouters;
export const middleware = tRPCContext.middleware;
/**
 * Every procedure is built on this one, so the bound on input size holds before any schema runs.
 */
export const procedure = tRPCContext.procedure.use(async ({ getRawInput, next }) => {
  if (exceedsArrayItemLimit(await getRawInput())) {
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: `The input holds more than ${MAX_INPUT_ARRAY_ITEMS} list elements`,
    });
  }
  return next();
});
export const createCallerFactory = tRPCContext.createCallerFactory;
