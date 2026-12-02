// @vitest-environment node
// jose compares against the Uint8Array of Node, which jsdom replaces.
import type { NextApiRequest } from "next";
import { decode, encode } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ userUpdate: vi.fn(), clearSessionCache: vi.fn() }));

vi.mock("@calcom/prisma", () => {
  const prisma = { user: { update: mocks.userUpdate } };
  return { default: prisma, prisma };
});
vi.mock("./getServerSession", async () => {
  // the real rule, without the module's database and licence imports
  return {
    clearSessionCache: mocks.clearSessionCache,
    isSessionRevoked: (token: { signedInAt?: unknown }, user: { sessionsInvalidatedAt?: Date | null }) => {
      if (!user.sessionsInvalidatedAt) return false;
      const signedInAt = typeof token.signedInAt === "number" ? token.signedInAt : 0;
      return signedInAt < user.sessionsInvalidatedAt.getTime();
    },
  };
});
vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "http://localhost:3000" }));

import { endOtherUserSessions } from "./endOtherUserSessions";
import { isSessionRevoked } from "./getServerSession";

const SECRET = "test-secret-that-is-long-enough-for-this";
const COOKIE = "next-auth.session-token";
const HOUR = 60 * 60;

async function requestWith(token: Record<string, unknown> | null, cookieName = COOKIE, maxAge = HOUR) {
  const cookies: Record<string, string> = {};
  if (token) cookies[cookieName] = await encode({ secret: SECRET, token, maxAge });
  return { cookies, headers: {} } as unknown as NextApiRequest;
}

const invalidatedAt = () => mocks.userUpdate.mock.calls[0][0].data.sessionsInvalidatedAt as Date;

describe("endOtherUserSessions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXTAUTH_SECRET", SECRET);
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    mocks.userUpdate.mockResolvedValue({});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("invalidates the user's sessions and renews the caller's own", async () => {
    const before = Date.now() - 5 * 60 * 1000;
    const req = await requestWith({ sub: "7", email: "a@example.com", role: "USER", signedInAt: before });

    const cookie = await endOtherUserSessions({ userId: 7, req });

    expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.userUpdate.mock.calls[0][0].where).toEqual({ id: 7 });
    expect(mocks.clearSessionCache).toHaveBeenCalledTimes(1);

    expect(cookie?.name).toBe(COOKIE);
    expect(cookie?.options.httpOnly).toBe(true);
    expect(cookie?.options.path).toBe("/");
    const renewed = await decode({ secret: SECRET, token: cookie?.value });
    expect(renewed?.sub).toBe("7");
    expect(renewed?.email).toBe("a@example.com");
    expect(renewed?.role).toBe("USER");

    const user = { sessionsInvalidatedAt: invalidatedAt() };
    // the caller's renewed session counts, every session from before does not
    expect(isSessionRevoked({ signedInAt: renewed?.signedInAt }, user)).toBe(false);
    expect(isSessionRevoked({ signedInAt: before }, user)).toBe(true);
    expect(isSessionRevoked({ signedInAt: invalidatedAt().getTime() - 1 }, user)).toBe(true);
    expect(isSessionRevoked({}, user)).toBe(true);
  });

  it("does not make the session last longer than it would have", async () => {
    const req = await requestWith({ sub: "7", email: "a@example.com", signedInAt: 1 }, COOKIE, 10 * 60);

    const cookie = await endOtherUserSessions({ userId: 7, req });

    expect(cookie?.options.maxAge).toBeGreaterThan(9 * 60);
    expect(cookie?.options.maxAge).toBeLessThanOrEqual(10 * 60);
    const renewed = await decode({ secret: SECRET, token: cookie?.value });
    expect(Number(renewed?.exp)).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 10 * 60);
  });

  it("still invalidates when the request carries no session token, and returns no cookie", async () => {
    const cookie = await endOtherUserSessions({ userId: 7, req: await requestWith(null) });

    expect(cookie).toBeNull();
    expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
  });

  it("does not renew a token that belongs to another user", async () => {
    const req = await requestWith({ sub: "8", email: "b@example.com", signedInAt: 1 });

    expect(await endOtherUserSessions({ userId: 7, req })).toBeNull();
    expect(mocks.userUpdate.mock.calls[0][0].where).toEqual({ id: 7 });
  });

  it("does not renew a token too long for one cookie", async () => {
    const req = await requestWith({ sub: "7", email: "a@example.com", signedInAt: 1, filler: "x".repeat(5000) });

    expect(await endOtherUserSessions({ userId: 7, req })).toBeNull();
    expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
  });
});
