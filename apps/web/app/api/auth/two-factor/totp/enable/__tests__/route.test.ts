import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  endOtherUserSessions: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  totpCheck: vi.fn(),
  body: {} as Record<string, unknown>,
}));

vi.mock("app/api/defaultResponderForAppDir", () => ({
  defaultResponderForAppDir: (handler: (req: NextRequest) => Promise<Response>) => (req: NextRequest) =>
    handler(req),
}));
vi.mock("app/api/parseRequestData", () => ({ parseRequestData: vi.fn(async () => mocks.body) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({ getAll: () => [] }),
  headers: vi.fn().mockResolvedValue(new Headers()),
}));
vi.mock("@lib/buildLegacyCtx", () => ({ buildLegacyRequest: vi.fn(() => ({ cookies: {}, headers: {} })) }));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({ getServerSession: mocks.getServerSession }));
vi.mock("@calcom/features/auth/lib/endOtherUserSessions", () => ({
  endOtherUserSessions: mocks.endOtherUserSessions,
}));
vi.mock("@calcom/lib/checkRateLimitAndThrowError", () => ({ checkRateLimitAndThrowError: vi.fn() }));
vi.mock("@calcom/lib/crypto", () => ({ symmetricDecrypt: vi.fn(() => "S".repeat(32)) }));
vi.mock("@calcom/lib/totp", () => ({ totpAuthenticatorCheck: mocks.totpCheck }));
vi.mock("@calcom/prisma", () => {
  const prisma = { user: { findUnique: mocks.findUnique, update: mocks.update } };
  return { default: prisma, prisma };
});

import { POST } from "../route";

const post = (code: string) => {
  mocks.body = { code };
  return (POST as unknown as (req: NextRequest) => Promise<Response>)({} as NextRequest);
};

describe("POST /api/auth/two-factor/totp/enable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "k".repeat(32));
    mocks.getServerSession.mockResolvedValue({ user: { id: 7 } });
    mocks.findUnique.mockResolvedValue({ id: 7, twoFactorEnabled: false, twoFactorSecret: "stored" });
    mocks.update.mockResolvedValue({});
    mocks.totpCheck.mockReturnValue(true);
    mocks.endOtherUserSessions.mockResolvedValue({
      name: "next-auth.session-token",
      value: "renewed-token",
      options: { httpOnly: true, path: "/", sameSite: "lax", secure: false, maxAge: 600 },
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("ends the other sessions and hands this one a new cookie", async () => {
    const response = await post("123456");

    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { twoFactorEnabled: true } });
    expect(mocks.endOtherUserSessions).toHaveBeenCalledTimes(1);
    expect(mocks.endOtherUserSessions.mock.calls[0][0].userId).toBe(7);
    // only after the second factor is switched on
    expect(mocks.update.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.endOtherUserSessions.mock.invocationCallOrder[0]
    );

    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("next-auth.session-token=renewed-token");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Max-Age=600");
  });

  it("answers without a cookie when this session cannot be renewed", async () => {
    mocks.endOtherUserSessions.mockResolvedValue(null);

    const response = await post("123456");

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("leaves the sessions alone when the code is wrong", async () => {
    mocks.totpCheck.mockReturnValue(false);

    const response = await post("000000");

    expect(response.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.endOtherUserSessions).not.toHaveBeenCalled();
  });

  it("leaves the sessions alone without a session", async () => {
    mocks.getServerSession.mockResolvedValue(null);

    const response = await post("123456");

    expect(response.status).toBe(401);
    expect(mocks.endOtherUserSessions).not.toHaveBeenCalled();
  });
});
