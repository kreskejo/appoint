import { isCrossOriginBrowserRequest } from "@calcom/lib/server/requestOrigin";

const DEFAULT_MAX_BATCH_SIZE = 25;

const fromEnv = Number(process.env.TRPC_MAX_BATCH_SIZE);

/**
 * Upper bound for the number of procedure calls in one batched request. The web client batches per endpoint
 * and splits above 20 calls (`maxItems` of its batch link), so no legitimate request exceeds it.
 */
export const MAX_BATCH_SIZE: number =
  Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_MAX_BATCH_SIZE;

type GuardedRequest = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  query?: Partial<Record<string, string | string[]>>;
};

export type RequestRejection = {
  httpStatus: number;
  code: "FORBIDDEN" | "UNSUPPORTED_MEDIA_TYPE" | "PAYLOAD_TOO_LARGE";
  message: string;
};

function getProcedurePath(req: GuardedRequest): string {
  const fromQuery = req.query?.trpc;
  if (fromQuery) return Array.isArray(fromQuery) ? fromQuery.join("/") : fromQuery;
  const pathname = (req.url ?? "").split("?")[0];
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/**
 * Checks that run before a request reaches tRPC. Returns the reason to refuse it, or null.
 *
 * - Calls that change state arrive as POST. tRPC also reads `multipart/form-data` and
 *   `application/octet-stream` bodies; an HTML form on any site can send the former together with the session
 *   cookie and without a CORS preflight. The web client only ever sends JSON, so nothing else is accepted,
 *   and a POST a browser sends from another origin is refused whatever its content type.
 * - One request may not carry more than MAX_BATCH_SIZE calls.
 */
export function getRequestRejection(req: GuardedRequest): RequestRejection | null {
  const method = (req.method ?? "GET").toUpperCase();

  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    if (isCrossOriginBrowserRequest(req.headers)) {
      return { httpStatus: 403, code: "FORBIDDEN", message: "Cross-origin request rejected" };
    }

    const contentType = req.headers["content-type"];
    const mediaType = (Array.isArray(contentType) ? contentType[0] : contentType)
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    if (mediaType !== "application/json") {
      return {
        httpStatus: 415,
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Only application/json request bodies are accepted",
      };
    }
  }

  if (getProcedurePath(req).split(",").length > MAX_BATCH_SIZE) {
    return {
      httpStatus: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: `A batch may hold at most ${MAX_BATCH_SIZE} calls`,
    };
  }

  return null;
}
