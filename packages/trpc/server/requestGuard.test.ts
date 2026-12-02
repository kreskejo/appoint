import type { NextApiRequest, NextApiResponse } from "next";
import { describe, expect, it, vi } from "vitest";

import type { AnyRouter } from "@trpc/server";

vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.example.com" }));

const trpcHandler = vi.fn();
vi.mock("@trpc/server/adapters/next", () => ({
  createNextApiHandler: () => trpcHandler,
}));
vi.mock("./createContext", () => ({ createContext: vi.fn() }));
vi.mock("./onErrorHandler", () => ({ onErrorHandler: vi.fn() }));

import { createNextApiHandler } from "./createNextApiHandler";
import { getRequestRejection, MAX_BATCH_SIZE } from "./requestGuard";

const json = { "content-type": "application/json", host: "app.example.com" };

describe("getRequestRejection", () => {
  it("lets the web client through: same-origin JSON POST, GET queries, server-side callers", () => {
    expect(
      getRequestRejection({
        method: "POST",
        headers: { ...json, origin: "https://app.example.com", "sec-fetch-site": "same-origin" },
        query: { trpc: "me.updateProfile", batch: "1" },
      })
    ).toBeNull();
    expect(
      getRequestRejection({ method: "POST", headers: { "content-type": "application/json; charset=utf-8" } })
    ).toBeNull();
    expect(getRequestRejection({ method: "GET", headers: {}, query: { trpc: "me.get,me.get" } })).toBeNull();
  });

  it("lets a POST from an organization subdomain to itself through", () => {
    expect(
      getRequestRejection({
        method: "POST",
        headers: { ...json, host: "acme.example.com", origin: "https://acme.example.com" },
        query: { trpc: "slots.reserveSlot" },
      })
    ).toBeNull();
  });

  it("refuses a multipart form POST (CSRF without preflight)", () => {
    expect(
      getRequestRejection({
        method: "POST",
        headers: { host: "app.example.com", "content-type": "multipart/form-data; boundary=----WebKit" },
        query: { trpc: "me.deleteMeWithoutPassword" },
      })
    ).toMatchObject({ httpStatus: 415 });
    for (const contentType of ["application/octet-stream", "text/plain", undefined]) {
      expect(
        getRequestRejection({
          method: "POST",
          headers: { "content-type": contentType },
          query: { trpc: "x" },
        })
      ).toMatchObject({ httpStatus: 415 });
    }
  });

  it("refuses a POST a browser sends from another origin, also with a JSON content type", () => {
    expect(
      getRequestRejection({
        method: "POST",
        headers: { ...json, origin: "https://evil.test" },
        query: { trpc: "apiKeys.create" },
      })
    ).toMatchObject({ httpStatus: 403, code: "FORBIDDEN" });
    expect(
      getRequestRejection({
        method: "POST",
        headers: { ...json, "sec-fetch-site": "cross-site" },
        query: { trpc: "apiKeys.create" },
      })
    ).toMatchObject({ httpStatus: 403 });
  });

  it("caps the number of calls in one batch", () => {
    const paths = (n: number) => Array.from({ length: n }, () => "slots.getSchedule").join(",");
    expect(
      getRequestRejection({ method: "GET", headers: {}, query: { trpc: paths(MAX_BATCH_SIZE), batch: "1" } })
    ).toBeNull();
    expect(
      getRequestRejection({
        method: "GET",
        headers: {},
        query: { trpc: paths(MAX_BATCH_SIZE + 1), batch: "1" },
      })
    ).toMatchObject({ httpStatus: 413 });
    expect(
      getRequestRejection({ method: "GET", headers: {}, url: `/${paths(MAX_BATCH_SIZE + 1)}?batch=1` })
    ).toMatchObject({ httpStatus: 413 });
  });
});

describe("createNextApiHandler request guard", () => {
  const makeRes = () => {
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    return res;
  };

  it("answers a refused request itself and never hands it to tRPC", async () => {
    trpcHandler.mockClear();
    const handler = createNextApiHandler({} as AnyRouter);
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x", origin: "https://evil.test" },
        query: { trpc: "me.deleteMeWithoutPassword" },
      } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(trpcHandler).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("hands an accepted request to tRPC", async () => {
    trpcHandler.mockClear();
    const handler = createNextApiHandler({} as AnyRouter);
    const res = makeRes();
    await handler(
      {
        method: "POST",
        headers: { ...json, origin: "https://app.example.com" },
        query: { trpc: "me.updateProfile", batch: "1" },
      } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(trpcHandler).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});
