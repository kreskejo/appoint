import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../_utils/oauth/decodeOAuthState", () => ({ decodeOAuthState: () => ({ returnTo: "/apps" }) }));
vi.mock("../../_utils/getAppKeysFromSlug", () => ({
  default: async () => ({ client_id: "zoho-client", client_secret: "ZOHO-INSTANCE-SECRET" }),
}));
vi.mock("@calcom/prisma", () => ({
  default: { credential: { create: vi.fn() }, selectedCalendar: { create: vi.fn() } },
  prisma: {},
}));
vi.mock("@calcom/lib/server/defaultHandler", () => ({ defaultHandler: (handlers: unknown) => handlers }));
vi.mock("@calcom/lib/server/defaultResponder", () => ({ defaultResponder: (fn: unknown) => fn }));

import { assertZohoDomainSuffix, getZohoDomainSuffix } from "../lib/serverLocation";

const run = async (location: unknown) => {
  const mod = (await import("./callback")) as unknown as { default: { GET: Promise<{ default: Function }> } };
  const handler = (await mod.default.GET).default;
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    redirect: vi.fn(),
  };
  await handler(
    {
      query: { code: "abc", location, state: "s" },
      session: { user: { id: 1 } },
    } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );
  return res;
};

describe("Zoho calendar callback: host of the token request (AS-06)", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "invalid_code" }), { status: 400 }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it.each([
    "localhost:8443",
    "attacker.example",
    "com.attacker.example/x?",
    "com@evil.example",
    "eu/../x",
    "cn.evil",
  ])("does not send the client secret to a host built from location=%s", async (location) => {
    const res = await run(location);
    expect(res.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["us", "https://accounts.zoho.com/"],
    ["eu", "https://accounts.zoho.eu/"],
    ["in", "https://accounts.zoho.in/"],
    ["au", "https://accounts.zoho.com.au/"],
    ["jp", "https://accounts.zoho.jp/"],
    [undefined, "https://accounts.zoho.com/"],
  ])("sends the token request for location=%s to %s", async (location, origin) => {
    await run(location);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0]).startsWith(`${origin}oauth/v2/token?`)).toBe(true);
  });

  it("maps locations through a fixed list, also for stored credentials", () => {
    expect(getZohoDomainSuffix("EU")).toBe("eu");
    expect(getZohoDomainSuffix("evil.example")).toBeNull();
    expect(assertZohoDomainSuffix("com.au")).toBe("com.au");
    expect(() => assertZohoDomainSuffix("localhost:8443")).toThrow();
  });
});
