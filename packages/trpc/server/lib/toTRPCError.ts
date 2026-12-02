import { ErrorWithCode } from "@calcom/lib/errors";
import { HttpError } from "@calcom/lib/http-error";
import { getHttpStatusCode } from "@calcom/lib/server/getServerErrorFromUnknown";

import { TRPCError } from "@trpc/server";

// Copied from `TRPC_ERROR_CODE_KEY` from `@trpc/server/unstable-core-do-not-import`
type TRPCErrorCode =
  | "PARSE_ERROR"
  | "BAD_REQUEST"
  | "INTERNAL_SERVER_ERROR"
  | "NOT_IMPLEMENTED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "METHOD_NOT_SUPPORTED"
  | "TIMEOUT"
  | "CONFLICT"
  | "PRECONDITION_FAILED"
  | "PAYLOAD_TOO_LARGE"
  | "UNPROCESSABLE_CONTENT"
  | "TOO_MANY_REQUESTS"
  | "CLIENT_CLOSED_REQUEST";

export function httpStatusToTrpcCode(status: number): TRPCErrorCode {
  switch (status) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 405:
      return "METHOD_NOT_SUPPORTED";
    case 408:
      return "TIMEOUT";
    case 409:
      return "CONFLICT";
    case 412:
      return "PRECONDITION_FAILED";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 422:
      return "UNPROCESSABLE_CONTENT";
    case 429:
      return "TOO_MANY_REQUESTS";
    case 499:
      return "CLIENT_CLOSED_REQUEST";
    case 501:
      return "NOT_IMPLEMENTED";
    default:
      return "INTERNAL_SERVER_ERROR";
  }
}

/** Some places throw a bare `new Error("UNAUTHORIZED")`. The word alone says what is meant. */
const PLAIN_MESSAGE_STATUS: Record<string, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  "not found": 404,
};

/** Prisma reports "the record this operation needs does not exist" with these codes. */
const PRISMA_RECORD_NOT_FOUND = new Set(["P2025", "P2017"]);

function isPrismaRecordNotFound(cause: unknown): boolean {
  if (!(cause instanceof Error)) return false;
  const code = (cause as Error & { code?: unknown }).code;
  return (
    cause.name === "PrismaClientKnownRequestError" &&
    typeof code === "string" &&
    PRISMA_RECORD_NOT_FOUND.has(code)
  );
}

/**
 * Converts the errors other layers use for "you may not" and "there is no such thing" to TRPC
 * errors with the matching code, so the client gets 401/403/404 and not a server error.
 *
 * - ErrorWithCode and HttpError carry their status.
 * - A plain `Error("UNAUTHORIZED")` and the like is mapped by its message.
 * - A write that fails because the record does not exist, which is what an ownership filter in the
 *   `where` clause produces for a foreign id, becomes NOT_FOUND. The database's own wording is not
 *   passed on, since it names internal models and relations.
 *
 * Anything else is returned unchanged.
 */
export function convertErrorWithCodeToTRPCError(cause: unknown) {
  if (cause instanceof TRPCError) {
    return cause;
  }

  if (cause instanceof ErrorWithCode) {
    const statusCode = getHttpStatusCode(cause);
    return new TRPCError({
      code: httpStatusToTrpcCode(statusCode),
      message: cause.message ?? "",
      cause: cause,
    });
  }

  if (cause instanceof HttpError) {
    return new TRPCError({
      code: httpStatusToTrpcCode(cause.statusCode),
      message: cause.message ?? "",
      cause: cause,
    });
  }

  if (isPrismaRecordNotFound(cause)) {
    return new TRPCError({ code: "NOT_FOUND", message: "Not found" });
  }

  if (cause instanceof Error) {
    const statusCode = PLAIN_MESSAGE_STATUS[cause.message.trim().toLowerCase()] ?? getHttpStatusCode(cause);
    if ([401, 403, 404].includes(statusCode)) {
      return new TRPCError({
        code: httpStatusToTrpcCode(statusCode),
        message: cause.message,
        cause: cause,
      });
    }
  }

  return cause;
}
