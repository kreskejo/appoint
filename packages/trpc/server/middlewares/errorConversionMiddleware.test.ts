import { describe, expect, it } from "vitest";

import { ErrorWithCode } from "@calcom/lib/errors";
import { HttpError } from "@calcom/lib/http-error";

import { TRPCError } from "@trpc/server";

import { createCallerFactory, procedure, router } from "../trpc";
import { errorConversionMiddleware } from "./errorConversionMiddleware";

const guarded = procedure.use(errorConversionMiddleware);

const testRouter = router({
  forbidden: guarded.query(() => {
    throw ErrorWithCode.Factory.Forbidden("You do not have permission to view this booking");
  }),
  httpUnauthorized: guarded.query(() => {
    throw new HttpError({ statusCode: 401, message: "Unauthorized" });
  }),
  plainUnauthorized: guarded.query(() => {
    throw new Error("UNAUTHORIZED");
  }),
  recordNotFound: guarded.query(() => {
    const error = new Error(
      "\nInvalid `prisma.outOfOfficeEntry.delete()` invocation:\n\nAn operation failed because it depends on one or more records that were required but not found."
    ) as Error & { code: string };
    error.name = "PrismaClientKnownRequestError";
    error.code = "P2025";
    throw error;
  }),
  alreadyTrpc: guarded.query(() => {
    throw new TRPCError({ code: "CONFLICT", message: "taken" });
  }),
  ownMessageWithCause: guarded.query(() => {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "OAuth client is not approved",
      cause: ErrorWithCode.Factory.Forbidden("client_not_approved"),
    });
  }),
  unknown: guarded.query(() => {
    throw new Error("something broke");
  }),
  fine: guarded.query(() => "ok"),
});

const caller = createCallerFactory(testRouter)({} as never);

const codeOf = async (call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (error) {
    return error instanceof TRPCError
      ? { code: error.code, message: error.message }
      : { code: "not a TRPCError" };
  }
  return { code: "no error" };
};

describe("errorConversionMiddleware", () => {
  it("reports a refusal from the domain layer as FORBIDDEN, not as a server error", async () => {
    expect((await codeOf(() => caller.forbidden())).code).toBe("FORBIDDEN");
  });

  it("maps an HttpError by its status", async () => {
    expect((await codeOf(() => caller.httpUnauthorized())).code).toBe("UNAUTHORIZED");
  });

  it("maps a plain UNAUTHORIZED error", async () => {
    expect((await codeOf(() => caller.plainUnauthorized())).code).toBe("UNAUTHORIZED");
  });

  it("reports a missing record as NOT_FOUND without the database's wording", async () => {
    const result = await codeOf(() => caller.recordNotFound());
    expect(result.code).toBe("NOT_FOUND");
    expect(result.message).not.toContain("prisma");
  });

  it("leaves a TRPCError as it is", async () => {
    expect(await codeOf(() => caller.alreadyTrpc())).toEqual({ code: "CONFLICT", message: "taken" });
  });

  it("keeps the message of a TRPCError that carries the underlying error as cause", async () => {
    expect(await codeOf(() => caller.ownMessageWithCause())).toEqual({
      code: "FORBIDDEN",
      message: "OAuth client is not approved",
    });
  });

  it("leaves an unknown error a server error", async () => {
    expect((await codeOf(() => caller.unknown())).code).toBe("INTERNAL_SERVER_ERROR");
  });

  it("passes a result through", async () => {
    await expect(caller.fine()).resolves.toBe("ok");
  });
});
