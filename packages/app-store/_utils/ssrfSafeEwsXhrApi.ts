import {
  assertHostLiteralAllowed,
  safeFetch,
  SsrfBlockedError,
  ssrfGuardedLookup,
} from "@calcom/lib/ssrfSafeFetch";
import { validateUrlForSSRFSync } from "@calcom/lib/ssrfProtection";

/**
 * The Exchange apps connect to a server URL the user typed in. ews-javascript-api sends its SOAP
 * requests through an "XHR API" object; its default one uses axios without a timeout and without
 * any check of the target. These replacements keep the user-supplied URL away from internal
 * addresses and give every request a deadline.
 */

export const EWS_REQUEST_TIMEOUT_MS = 30_000;
const EWS_MAX_RESPONSE_BYTES = 20 * 1024 * 1024;

type EwsXhrOptions = {
  url: string;
  type?: string;
  data?: string;
  headers?: Record<string, string>;
};

type EwsXhrResponse = {
  responseText: string;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  getAllResponseHeaders: () => string;
  getResponseHeader: (header: string) => string | null;
};

/** Throws when the Exchange URL may not be contacted. Called when a service is built. */
export function assertExchangeUrlAllowed(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SsrfBlockedError("Exchange URL is not valid");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError("Exchange URL must be an HTTP(S) URL");
  }
  const validation = validateUrlForSSRFSync(parsed.href);
  if (!validation.isValid) {
    throw new SsrfBlockedError(`Exchange URL is not allowed: ${validation.error ?? "blocked"}`);
  }
}

/** XHR API for ews-javascript-api (Basic authentication) on top of safeFetch. */
export class SsrfSafeEwsXhrApi {
  get apiName(): string {
    return "safeFetch";
  }

  async xhr(xhroptions: EwsXhrOptions): Promise<EwsXhrResponse> {
    let result: EwsXhrResponse;
    try {
      const response = await safeFetch(
        xhroptions.url,
        {
          method: xhroptions.type ?? "POST",
          headers: xhroptions.headers ?? {},
          body: xhroptions.data,
          // EWS has no redirects; one that appears is handed to the library as the failed answer it is
          redirect: "manual",
        },
        { timeoutMs: EWS_REQUEST_TIMEOUT_MS, maxResponseBytes: EWS_MAX_RESPONSE_BYTES, context: "exchange" }
      );
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      result = {
        responseText: await response.text(),
        status: response.status,
        statusText: response.statusText,
        headers,
        getAllResponseHeaders: () =>
          Object.entries(headers)
            .map(([key, value]) => `${key} : ${value}\r\n`)
            .join(""),
        getResponseHeader: (header: string) => (header ? (headers[header.toLowerCase()] ?? null) : null),
      };
    } catch (error) {
      // The shape ews-javascript-api expects of a failed request. No detail of the network error is
      // passed on: it would tell the caller which internal ports answer.
      const blocked = error instanceof SsrfBlockedError;
      throw {
        responseText: "",
        status: 0,
        statusText: blocked ? "Exchange URL is not allowed" : "Could not reach the Exchange server",
        message: blocked ? "Exchange URL is not allowed" : "Could not reach the Exchange server",
        headers: {},
        getAllResponseHeaders: () => "",
        getResponseHeader: () => null,
      };
    }
    if (result.status === 200) return result;
    throw result;
  }

  xhrStream(): Promise<never> {
    return Promise.reject(new Error("Streaming requests are not supported"));
  }

  disconnect(): void {
    // nothing to close: safeFetch reads the whole response
  }
}

/**
 * Options for @ewsjs/xhr's XhrApi (used for NTLM, which needs its own keep-alive connection handling).
 * They end up in every axios request of that client: the guarded lookup refuses host names that resolve
 * to internal addresses at connect time, redirects are checked hop by hop, and requests time out.
 */
export function getGuardedEwsRequestOptions(): Record<string, unknown> {
  return {
    lookup: ssrfGuardedLookup,
    timeout: EWS_REQUEST_TIMEOUT_MS,
    maxContentLength: EWS_MAX_RESPONSE_BYTES,
    beforeRedirect: (options: { hostname?: string; host?: string }) => {
      assertHostLiteralAllowed(String(options.hostname ?? options.host ?? ""));
    },
  };
}
