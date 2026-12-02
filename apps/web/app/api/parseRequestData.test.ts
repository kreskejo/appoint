import type { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { MAX_REQUEST_BODY_BYTES, parseRequestData, readRequestJson } from "./parseRequestData";

const post = (body: BodyInit, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers }) as unknown as NextRequest;

/** A body that arrives in chunks and declares no length, as with `Transfer-Encoding: chunked`. */
const chunked = (chunks: number, chunkBytes: number) => {
  let sent = 0;
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled++;
      if (sent++ >= chunks) return controller.close();
      controller.enqueue(new Uint8Array(chunkBytes).fill(0x20));
    },
  });
  const req = new Request("http://localhost/api/x", {
    method: "POST",
    body: stream,
    headers: { "content-type": "application/json" },
    duplex: "half",
  } as RequestInit) as unknown as NextRequest;
  return { req, pulled: () => pulled };
};

describe("bounded request body", () => {
  it("parses JSON, urlencoded and multipart bodies as before", async () => {
    expect(await parseRequestData(post(JSON.stringify({ email: "a@b.co" })))).toEqual({ email: "a@b.co" });
    expect(
      await parseRequestData(post("a=1&b=two", { "content-type": "application/x-www-form-urlencoded" }))
    ).toEqual({ a: "1", b: "two" });
    const form = new FormData();
    form.set("code", "abc");
    expect(
      await parseRequestData(new Request("http://localhost/x", { method: "POST", body: form }) as never)
    ).toEqual({ code: "abc" });
  });

  it("answers invalid JSON with 400", async () => {
    await expect(parseRequestData(post("{nope"))).rejects.toMatchObject({ statusCode: 400 });
  });

  it("refuses a body above the limit by its declared length", async () => {
    const body = JSON.stringify({ email: "a@b.co", x: "a".repeat(MAX_REQUEST_BODY_BYTES) });
    await expect(parseRequestData(post(body))).rejects.toMatchObject({ statusCode: 413 });
    await expect(readRequestJson(post(body))).rejects.toMatchObject({ statusCode: 413 });
  });

  it("stops reading a body without declared length once the limit is passed", async () => {
    const { req, pulled } = chunked(10_000, 64 * 1024);
    await expect(parseRequestData(req)).rejects.toMatchObject({ statusCode: 413 });
    // 1 MB / 64 KiB = 16 chunks, plus the one that crosses the limit and stream read-ahead
    expect(pulled()).toBeLessThan(40);
  });
});
