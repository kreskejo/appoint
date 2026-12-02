import type { NextRequest } from "next/server";

import { HttpError } from "@calcom/lib/http-error";
import logger from "@calcom/lib/logger";

const log = logger.getSubLogger({ prefix: ["[parseRequestData]"] });

const DEFAULT_MAX_REQUEST_BODY_BYTES = 1024 * 1024;

const maxBodyBytesFromEnv = Number(process.env.API_MAX_REQUEST_BODY_BYTES);

/**
 * Upper bound for the body of a request to an app-router API route. The pages router refuses bodies above
 * 1 MB by itself; the app router reads whatever arrives, so the routes read their body through the functions
 * below. No route of this kind takes a body anywhere near this size.
 */
export const MAX_REQUEST_BODY_BYTES: number =
  Number.isInteger(maxBodyBytesFromEnv) && maxBodyBytesFromEnv > 0
    ? maxBodyBytesFromEnv
    : DEFAULT_MAX_REQUEST_BODY_BYTES;

function bodyTooLarge(maxBytes: number): HttpError {
  return new HttpError({ statusCode: 413, message: `Request body exceeds the limit of ${maxBytes} bytes` });
}

/**
 * Reads the request body, giving up as soon as more than `maxBytes` have arrived.
 */
export async function readRequestBodyBytes(
  req: Request,
  maxBytes: number = MAX_REQUEST_BODY_BYTES
): Promise<Uint8Array<ArrayBuffer>> {
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw bodyTooLarge(maxBytes);
  }
  if (!req.body) return new Uint8Array(0);

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw bodyTooLarge(maxBytes);
    }
    chunks.push(value);
  }

  const body = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readRequestBodyText(req: Request, maxBytes?: number): Promise<string> {
  return new TextDecoder().decode(await readRequestBodyBytes(req, maxBytes));
}

/**
 * Bounded replacement for `req.json()`. Throws HttpError 413 for an oversized body and a SyntaxError for
 * invalid JSON, as `req.json()` does.
 */
// biome-ignore lint/suspicious/noExplicitAny: same contract as Request.json()
export async function readRequestJson(req: Request, maxBytes?: number): Promise<any> {
  return JSON.parse(await readRequestBodyText(req, maxBytes));
}

export async function parseUrlFormData(req: NextRequest): Promise<Record<string, any>> {
  try {
    // Read raw text body (because Next.js does NOT parse x-www-form-urlencoded automatically)
    const rawBody = await readRequestBodyText(req);
    const params = new URLSearchParams(rawBody);
    return Object.fromEntries(params);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    log.error(`Invalid Url Form Data: ${e} from path ${req.nextUrl}`);
    throw new HttpError({ statusCode: 400, message: "Bad Request (Invalid Url Form Data)" });
  }
}

export async function parseMultiFormData(req: NextRequest): Promise<Record<string, any>> {
  try {
    const body = await readRequestBodyBytes(req);
    const formData = await new Response(body, {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
    return Object.fromEntries(formData.entries());
  } catch (e) {
    if (e instanceof HttpError) throw e;
    log.error(`Invalid Multi Form Data: ${e} from path ${req.nextUrl}`);
    throw new HttpError({ statusCode: 400, message: "Bad Request (Invalid Multi Form Data)" });
  }
}

export async function parseRequestData(req: NextRequest): Promise<Record<string, any>> {
  const contentType = req.headers.get("content-type") ?? "application/json";
  if (contentType.includes("application/json")) {
    try {
      return await readRequestJson(req);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      log.error(`Invalid JSON: ${e} from path ${req.nextUrl}`);
      throw new HttpError({ statusCode: 400, message: "Bad Request (Invalid JSON)" });
    }
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    return await parseUrlFormData(req);
  }

  if (contentType.includes("multipart/form-data")) {
    return await parseMultiFormData(req);
  }

  log.error(`Unsupported content type: ${contentType} from path ${req.nextUrl}`);
  throw new HttpError({ statusCode: 415, message: `Unsupported Content-Type. Expected ${contentType}` });
}
