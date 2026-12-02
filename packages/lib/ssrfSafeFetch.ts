import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { Duplex } from "node:stream";
import zlib from "node:zlib";

import {
  isAddressAllowedForOutboundRequest,
  logBlockedSSRFAttempt,
  validateUrlForSSRFSync,
} from "./ssrfProtection";

/**
 * The one way the server sends a request to a URL that a user (or a server a user pointed us at)
 * chose: webhooks, calendar feeds, CalDAV, Exchange, payment servers, images.
 *
 * Checking a URL and then handing it to `fetch` is not enough: `fetch` resolves the host name a
 * second time (DNS rebinding) and follows redirects on its own. Here the check sits where the
 * connection is opened. The name is resolved once, every resolved address is checked, and the
 * socket connects to exactly those addresses. That holds for every hop of a redirect chain and
 * for every connection of a client library that is given the guarded agents.
 */

export class SsrfBlockedError extends Error {
  readonly code = "ERR_SSRF_BLOCKED";
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

export class SsrfResponseTooLargeError extends Error {
  readonly code = "ERR_SSRF_RESPONSE_TOO_LARGE";
  constructor(limit: number) {
    super(`Response is larger than the allowed ${limit} bytes`);
    this.name = "SsrfResponseTooLargeError";
  }
}

export const SAFE_FETCH_DEFAULT_TIMEOUT_MS = 15_000;
export const SAFE_FETCH_DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
export const SAFE_FETCH_DEFAULT_MAX_REDIRECTS = 5;

type LookupAddress = { address: string; family: number };
type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;
type BaseLookup = (
  hostname: string,
  options: dns.LookupAllOptions,
  callback: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void
) => void;

/**
 * A `lookup` for net/tls/http(s) sockets. It resolves the name once and refuses the connection
 * unless every resolved address is allowed. The socket then connects to the addresses returned
 * here, so there is no second resolution an attacker could answer differently.
 */
export function createSsrfGuardedLookup(
  baseLookup: BaseLookup = dns.lookup as unknown as BaseLookup
): net.LookupFunction {
  const guardedLookup = (
    hostname: string,
    optionsOrCallback: dns.LookupOptions | LookupCallback,
    maybeCallback?: LookupCallback
  ): void => {
    const callback = (
      typeof optionsOrCallback === "function" ? optionsOrCallback : maybeCallback
    ) as LookupCallback;
    const options: dns.LookupOptions = typeof optionsOrCallback === "function" ? {} : optionsOrCallback || {};

    baseLookup(hostname, { ...options, all: true }, (err, result) => {
      if (err) {
        callback(err, []);
        return;
      }
      const addresses: LookupAddress[] = Array.isArray(result) ? result : [];
      if (addresses.length === 0) {
        callback(new SsrfBlockedError(`Host ${hostname} did not resolve to an address`), []);
        return;
      }
      const blocked = addresses.find(({ address }) => !isAddressAllowedForOutboundRequest(address, hostname));
      if (blocked) {
        logBlockedSSRFAttempt(`host:${hostname}`, "Hostname resolves to a blocked address", {
          context: "connect",
        });
        callback(new SsrfBlockedError(`Host ${hostname} resolves to an address that is not allowed`), []);
        return;
      }
      if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    });
  };
  return guardedLookup as unknown as net.LookupFunction;
}

export const ssrfGuardedLookup: net.LookupFunction = createSsrfGuardedLookup();

/**
 * Throws when `host` is an IP literal the server must not connect to. Sockets do not call `lookup`
 * for literals, so this is the connect-time check for them.
 */
export function assertHostLiteralAllowed(host: string): void {
  const literal = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (net.isIP(literal) === 0) return;
  if (!isAddressAllowedForOutboundRequest(literal, literal)) {
    logBlockedSSRFAttempt(`host:${literal}`, "Blocked address", { context: "connect" });
    throw new SsrfBlockedError(`Address ${literal} is not allowed`);
  }
}

type CreateConnectionCallback = (err: Error | null, socket?: Duplex) => void;
type ConnectionOptions = { host?: string | null; hostname?: string | null; lookup?: net.LookupFunction };

function guardConnection<T extends ConnectionOptions>(
  options: T,
  lookup: net.LookupFunction,
  callback: CreateConnectionCallback | undefined
): T | null {
  try {
    assertHostLiteralAllowed(String(options.host ?? options.hostname ?? ""));
  } catch (error) {
    if (!callback) throw error;
    process.nextTick(callback, error as Error);
    return null;
  }
  return { ...options, lookup };
}

/** http.Agent whose every connection goes through the guarded lookup and the literal check. */
export class SsrfGuardedHttpAgent extends http.Agent {
  private readonly guardedLookup: net.LookupFunction;
  constructor(options: http.AgentOptions = {}, lookup: net.LookupFunction = ssrfGuardedLookup) {
    super(options);
    this.guardedLookup = lookup;
  }
  // biome-ignore lint/suspicious/noExplicitAny: signature of the method that Node's Agent calls
  createConnection(options: any, callback?: any): any {
    const guarded = guardConnection(options, this.guardedLookup, callback);
    if (!guarded) return undefined;
    // biome-ignore lint/suspicious/noExplicitAny: see above
    return (http.Agent.prototype as any).createConnection.call(this, guarded, callback);
  }
}

/** https.Agent whose every connection goes through the guarded lookup and the literal check. */
export class SsrfGuardedHttpsAgent extends https.Agent {
  private readonly guardedLookup: net.LookupFunction;
  constructor(options: https.AgentOptions = {}, lookup: net.LookupFunction = ssrfGuardedLookup) {
    super(options);
    this.guardedLookup = lookup;
  }
  // biome-ignore lint/suspicious/noExplicitAny: signature of the method that Node's Agent calls
  createConnection(options: any, callback?: any): any {
    const guarded = guardConnection(options, this.guardedLookup, callback);
    if (!guarded) return undefined;
    // biome-ignore lint/suspicious/noExplicitAny: see above
    return (https.Agent.prototype as any).createConnection.call(this, guarded, callback);
  }
}

let sharedHttpAgent: SsrfGuardedHttpAgent | undefined;
let sharedHttpsAgent: SsrfGuardedHttpsAgent | undefined;

/** Agents for client libraries that take `httpAgent` / `httpsAgent` (axios and others). */
export function getSsrfGuardedAgents(): {
  httpAgent: SsrfGuardedHttpAgent;
  httpsAgent: SsrfGuardedHttpsAgent;
} {
  sharedHttpAgent ??= new SsrfGuardedHttpAgent({ keepAlive: false });
  sharedHttpsAgent ??= new SsrfGuardedHttpsAgent({ keepAlive: false });
  return { httpAgent: sharedHttpAgent, httpsAgent: sharedHttpsAgent };
}

export type SafeFetchBody = string | Uint8Array | URLSearchParams | null | undefined;

export interface SafeFetchInit {
  method?: string;
  headers?: Record<string, string> | Headers | [string, string][];
  body?: SafeFetchBody;
  /** "follow" (default) follows a bounded number of redirects and checks every hop. */
  redirect?: "follow" | "manual" | "error";
  signal?: AbortSignal | null;
}

export interface SafeFetchOptions {
  /** Whole request including the body. Default 15 s. */
  timeoutMs?: number;
  /** Cap on the (decompressed) response body. Default 10 MB. */
  maxResponseBytes?: number;
  maxRedirects?: number;
  /** For the log line of a refused request. */
  context?: string;
  /** Tests only: agents with a fake lookup. */
  agents?: { httpAgent: http.Agent; httpsAgent: https.Agent };
}

type Transport = (url: string, init: SafeFetchInit, options: SafeFetchOptions) => Promise<Response>;

/**
 * Unit tests of the callers observe outbound requests through the mocked global `fetch`. The test
 * setup registers a transport under this key (packages/testing/src/setupVitest.ts). Nothing sets it
 * outside of tests; the URL checks of `safeFetch` run either way.
 */
export const SAFE_FETCH_TEST_TRANSPORT_KEY: unique symbol = Symbol.for("calcom.ssrfSafeFetch.testTransport");

function getTransport(): Transport {
  const override = (globalThis as unknown as Record<symbol, unknown>)[SAFE_FETCH_TEST_TRANSPORT_KEY];
  return typeof override === "function" ? (override as Transport) : nodeTransport;
}

const NULL_BODY_STATUS = new Set([101, 204, 205, 304]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function toHeaderRecord(headers: SafeFetchInit["headers"]): Record<string, string> {
  const record: Record<string, string> = {};
  if (!headers) return record;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      record[key] = value;
    });
    return record;
  }
  const entries = Array.isArray(headers) ? headers : Object.entries(headers);
  for (const [key, value] of entries) {
    if (value !== undefined && value !== null) record[key] = String(value);
  }
  return record;
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.keys(headers).some((key) => key.toLowerCase() === name);
}

function bodyToBuffer(body: SafeFetchBody): Buffer | null {
  if (body === null || body === undefined) return null;
  if (typeof body === "string") return Buffer.from(body, "utf8");
  if (body instanceof URLSearchParams) return Buffer.from(body.toString(), "utf8");
  if (body instanceof Uint8Array) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  throw new TypeError("safeFetch: unsupported body type");
}

function decompressor(
  encoding: string | undefined
): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    default:
      return null;
  }
}

const nodeTransport: Transport = (urlString, init, options) =>
  new Promise<Response>((resolve, reject) => {
    const url = new URL(urlString);
    const isHttps = url.protocol === "https:";
    const agents = options.agents ?? getSsrfGuardedAgents();
    const maxBytes = options.maxResponseBytes ?? SAFE_FETCH_DEFAULT_MAX_RESPONSE_BYTES;
    const timeoutMs = options.timeoutMs ?? SAFE_FETCH_DEFAULT_TIMEOUT_MS;

    const headers = toHeaderRecord(init.headers);
    const method = (init.method ?? "GET").toUpperCase();
    let body: Buffer | null;
    try {
      body = bodyToBuffer(init.body);
    } catch (error) {
      reject(error);
      return;
    }
    if (body && !hasHeader(headers, "content-length")) headers["content-length"] = String(body.byteLength);
    if (body && typeof init.body === "string" && !hasHeader(headers, "content-type")) {
      headers["content-type"] = "text/plain;charset=UTF-8";
    }
    if (!hasHeader(headers, "accept")) headers.accept = "*/*";
    if (!hasHeader(headers, "accept-encoding")) headers["accept-encoding"] = "gzip, deflate, br";
    if (!hasHeader(headers, "user-agent")) headers["user-agent"] = "node";

    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.destroy();
      reject(error);
    };

    let request: http.ClientRequest;
    try {
      request = (isHttps ? https : http).request(url, {
        method,
        headers,
        agent: isHttps ? agents.httpsAgent : agents.httpAgent,
        signal: init.signal ?? undefined,
      });
    } catch (error) {
      reject(error);
      return;
    }

    const timer = setTimeout(() => {
      const error = new Error(`Request timed out after ${timeoutMs} ms`);
      error.name = "TimeoutError";
      fail(error);
    }, timeoutMs);

    request.on("error", fail);
    request.on("response", (incoming) => {
      const status = incoming.statusCode ?? 0;
      const responseHeaders = new Headers();
      for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
        try {
          responseHeaders.append(incoming.rawHeaders[i], incoming.rawHeaders[i + 1]);
        } catch {
          // a header the Headers class refuses is dropped
        }
      }

      const decoder = method === "HEAD" ? null : decompressor(incoming.headers["content-encoding"]);
      const stream = decoder ? incoming.pipe(decoder) : incoming;
      if (decoder) {
        incoming.on("error", fail);
        responseHeaders.delete("content-encoding");
        responseHeaders.delete("content-length");
      }

      const chunks: Buffer[] = [];
      let received = 0;
      stream.on("data", (chunk: Buffer) => {
        received += chunk.byteLength;
        if (received > maxBytes) {
          fail(new SsrfResponseTooLargeError(maxBytes));
          return;
        }
        chunks.push(chunk);
      });
      stream.on("error", fail);
      stream.on("end", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const hasBody = !NULL_BODY_STATUS.has(status) && method !== "HEAD";
          const response = new Response(hasBody ? Buffer.concat(chunks) : null, {
            status,
            statusText: incoming.statusMessage ?? "",
            headers: responseHeaders,
          });
          Object.defineProperty(response, "url", { value: url.href });
          resolve(response);
        } catch (error) {
          reject(error);
        }
      });
    });

    if (body) request.write(body);
    request.end();
  });

function assertUrlAllowed(url: URL, context: string | undefined): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfBlockedError("Only HTTP and HTTPS URLs can be requested");
  }
  if (url.username || url.password) {
    throw new SsrfBlockedError("URLs with embedded credentials are not allowed");
  }
  const validation = validateUrlForSSRFSync(url.href);
  if (!validation.isValid) {
    logBlockedSSRFAttempt(url.href, validation.error ?? "blocked", { context: context ?? "safeFetch" });
    throw new SsrfBlockedError(`URL is not allowed: ${validation.error ?? "blocked"}`);
  }
}

const CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization"];

function nextHopInit(status: number, init: SafeFetchInit, sameOrigin: boolean): SafeFetchInit {
  const next: SafeFetchInit = { ...init };
  const method = (init.method ?? "GET").toUpperCase();
  if ((status === 303 && method !== "HEAD") || ((status === 301 || status === 302) && method === "POST")) {
    next.method = "GET";
    next.body = undefined;
    const headers = toHeaderRecord(init.headers);
    for (const key of Object.keys(headers)) {
      if (["content-type", "content-length", "content-encoding"].includes(key.toLowerCase()))
        delete headers[key];
    }
    next.headers = headers;
  }
  if (!sameOrigin) {
    // Credentials were meant for the first host only
    const headers = toHeaderRecord(next.headers);
    for (const key of Object.keys(headers)) {
      if (CREDENTIAL_HEADERS.includes(key.toLowerCase())) delete headers[key];
    }
    next.headers = headers;
  }
  return next;
}

/**
 * `fetch` for URLs that users control. Differences to the global `fetch`:
 * - refuses URLs the SSRF rules do not allow, on every redirect hop;
 * - the connection is refused when the host resolves to (or is) a private, loopback, link-local,
 *   CGNAT, multicast, unspecified or metadata address (unless the operator set
 *   SSRF_ALLOW_PRIVATE_NETWORKS on a self-hosted instance; metadata stays blocked);
 * - bounded redirects, a timeout for the whole exchange and a cap on the response size.
 * The response body is read completely before the promise resolves.
 */
export async function safeFetch(
  input: string | URL,
  init: SafeFetchInit = {},
  options: SafeFetchOptions = {}
): Promise<Response> {
  const redirectMode = init.redirect ?? "follow";
  const maxRedirects = options.maxRedirects ?? SAFE_FETCH_DEFAULT_MAX_REDIRECTS;
  const transport = getTransport();

  // The first hop is requested with the URL exactly as the caller wrote it
  let urlString = String(input);
  let url = new URL(urlString);
  let hopInit: SafeFetchInit = { ...init, redirect: "manual" };

  for (let hop = 0; ; hop++) {
    assertUrlAllowed(url, options.context);
    const response = await transport(urlString, hopInit, options);

    const location = REDIRECT_STATUS.has(response.status) ? response.headers?.get("location") : null;
    if (redirectMode === "manual" || !location) return response;
    if (redirectMode === "error") throw new TypeError("safeFetch: unexpected redirect");
    if (hop >= maxRedirects) throw new TypeError("safeFetch: too many redirects");

    const nextUrl = new URL(location, url);
    hopInit = nextHopInit(response.status, hopInit, nextUrl.origin === url.origin);
    url = nextUrl;
    urlString = nextUrl.href;
  }
}
