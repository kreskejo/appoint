import type { NextApiRequest } from "next";
import { createMocks } from "node-mocks-http";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  prismaMock,
  resetPrismaMock,
  createLoggerMock,
  createPrismaMock,
  createUserRepositoryMock,
  createAvatarUrlMock,
  createSafeStringifyMock,
  createGetTokenMock,
  createMockUser,
  createMockToken,
}: typeof import("../__mocks__/getServerSession.mocks") = await vi.hoisted(
  async () => await import("../__mocks__/getServerSession.mocks")
);

vi.mock("@calcom/lib/logger", createLoggerMock);
vi.mock("@calcom/prisma", createPrismaMock);
vi.mock("@calcom/features/users/repositories/UserRepository", createUserRepositoryMock);
vi.mock("@calcom/lib/getAvatarUrl", createAvatarUrlMock);
vi.mock("@calcom/lib/safeStringify", createSafeStringifyMock);
vi.mock("next-auth/jwt", createGetTokenMock);
vi.mock("@calcom/lib/env", () => ({ isENVDev: false }));

import { getToken } from "next-auth/jwt";
import { clearSessionCache, getServerSession, isSessionRevoked } from "./getServerSession";

type User = ReturnType<typeof createMockUser>;

const request = () => createMocks<NextApiRequest>({ method: "GET" }).req;

function sessionFor(token: Record<string, unknown>, user: Record<string, unknown>) {
  vi.mocked(getToken).mockResolvedValue({ ...createMockToken(), ...token } as never);
  prismaMock.user.findUnique.mockResolvedValue(createMockUser(user as Partial<User>));
  return getServerSession({ req: request() });
}

describe("getServerSession: sessions end when the account's sessions are invalidated", () => {
  const login = Date.UTC(2026, 10, 1, 12, 0, 0);

  beforeEach(() => {
    vi.clearAllMocks();
    resetPrismaMock();
    clearSessionCache();
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "");
  });

  it("refuses a session that started before the password was reset or changed", async () => {
    expect(
      await sessionFor({ signedInAt: login }, { sessionsInvalidatedAt: new Date(login + 60_000) })
    ).toBeNull();
  });

  it("accepts a session that started afterwards", async () => {
    const session = await sessionFor(
      { signedInAt: login + 120_000 },
      { sessionsInvalidatedAt: new Date(login + 60_000) }
    );
    expect(session?.user.id).toBe(5);
  });

  it("keeps sessions of accounts that never invalidated theirs, also tokens from before the stamp existed", async () => {
    expect((await sessionFor({ signedInAt: login }, { sessionsInvalidatedAt: null }))?.user.id).toBe(5);
    clearSessionCache();
    expect((await sessionFor({}, {}))?.user.id).toBe(5);
  });

  it("refuses a token without a sign-in time once the account invalidated its sessions", async () => {
    expect(await sessionFor({}, { sessionsInvalidatedAt: new Date(login) })).toBeNull();
    expect(
      isSessionRevoked({ signedInAt: "9999999999999" }, { sessionsInvalidatedAt: new Date(login) })
    ).toBe(true);
  });

  it("does not serve a session from memory beyond the cache lifetime", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(login + 1000);
      const token = { signedInAt: login, exp: Math.floor(login / 1000) + 3600 };
      expect((await sessionFor(token, { sessionsInvalidatedAt: null }))?.user.id).toBe(5);

      // Another process resets the password: only the database knows.
      prismaMock.user.findUnique.mockResolvedValue(
        createMockUser({ sessionsInvalidatedAt: new Date(login + 2000) } as Partial<User>)
      );
      vi.advanceTimersByTime(30_001);

      expect(await getServerSession({ req: request() })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("getServerSession: the admin role needs strong password and 2FA on the server too", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPrismaMock();
    clearSessionCache();
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "");
  });

  const admin = { role: "ADMIN", identityProvider: "CAL", twoFactorEnabled: true };

  it("reports INACTIVE_ADMIN when the login did not meet the requirements, whatever the stored role says", async () => {
    const session = await sessionFor({ role: "INACTIVE_ADMIN" }, admin);
    expect(session?.user.role).toBe("INACTIVE_ADMIN");
  });

  it("reports INACTIVE_ADMIN when 2FA is no longer enabled", async () => {
    const session = await sessionFor({ role: "ADMIN" }, { ...admin, twoFactorEnabled: false });
    expect(session?.user.role).toBe("INACTIVE_ADMIN");
  });

  it("reports INACTIVE_ADMIN for a session that began before the account became admin", async () => {
    const session = await sessionFor({ role: "USER" }, admin);
    expect(session?.user.role).toBe("INACTIVE_ADMIN");
  });

  it("reports ADMIN when the login met the requirements and 2FA is enabled", async () => {
    const session = await sessionFor({ role: "ADMIN" }, admin);
    expect(session?.user.role).toBe("ADMIN");
  });

  it("leaves admins of another identity provider and regular users alone", async () => {
    expect(
      (await sessionFor({ role: "ADMIN" }, { ...admin, identityProvider: "GOOGLE", twoFactorEnabled: false }))
        ?.user.role
    ).toBe("ADMIN");
    clearSessionCache();
    expect((await sessionFor({ role: "USER" }, { role: "USER", identityProvider: "CAL" }))?.user.role).toBe(
      "USER"
    );
  });

  it("keeps the exception for browser-test builds exactly as at login", async () => {
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "1");
    const session = await sessionFor({ role: "INACTIVE_ADMIN" }, { ...admin, twoFactorEnabled: false });
    expect(session?.user.role).toBe("ADMIN");
  });
});
