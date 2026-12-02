import { isActiveSystemAdmin, isSessionRevoked } from "@/modules/auth/strategies/next-auth/session-validity";

describe("isSessionRevoked", () => {
  const invalidatedAt = new Date("2026-11-27T12:00:00Z");

  it("keeps sessions of users whose sessions were never invalidated", () => {
    expect(isSessionRevoked({ signedInAt: 1 }, {})).toBe(false);
    expect(isSessionRevoked({}, { sessionsInvalidatedAt: null })).toBe(false);
  });

  it("refuses a session that began before the invalidation", () => {
    expect(
      isSessionRevoked({ signedInAt: invalidatedAt.getTime() - 1 }, { sessionsInvalidatedAt: invalidatedAt })
    ).toBe(true);
    // tokens from before signedInAt existed
    expect(isSessionRevoked({}, { sessionsInvalidatedAt: invalidatedAt })).toBe(true);
  });

  it("keeps a session that began after the invalidation", () => {
    expect(
      isSessionRevoked({ signedInAt: invalidatedAt.getTime() + 1 }, { sessionsInvalidatedAt: invalidatedAt })
    ).toBe(false);
  });
});

describe("isActiveSystemAdmin", () => {
  const env = { NODE_ENV: "production" };
  const admin = { role: "ADMIN", identityProvider: "CAL", twoFactorEnabled: true };

  it("is false for anyone who is not an administrator", () => {
    expect(isActiveSystemAdmin({ ...admin, role: "USER" }, { role: "ADMIN" }, env)).toBe(false);
  });

  it("follows the role the login put into the session token", () => {
    expect(isActiveSystemAdmin(admin, { role: "ADMIN" }, env)).toBe(true);
    expect(isActiveSystemAdmin(admin, { role: "INACTIVE_ADMIN" }, env)).toBe(false);
    expect(isActiveSystemAdmin(admin, {}, env)).toBe(false);
  });

  it("requires two-factor authentication, with a session and without one", () => {
    const withoutTwoFactor = { ...admin, twoFactorEnabled: false };
    expect(isActiveSystemAdmin(withoutTwoFactor, { role: "ADMIN" }, env)).toBe(false);
    expect(isActiveSystemAdmin(withoutTwoFactor, undefined, env)).toBe(false);
    expect(isActiveSystemAdmin(admin, undefined, env)).toBe(true);
  });

  it("leaves administrators alone who sign in through an identity provider", () => {
    expect(
      isActiveSystemAdmin({ ...admin, identityProvider: "GOOGLE", twoFactorEnabled: false }, {}, env)
    ).toBe(true);
  });

  it("makes the exceptions the web app makes", () => {
    const withoutTwoFactor = { ...admin, twoFactorEnabled: false };
    expect(isActiveSystemAdmin(withoutTwoFactor, {}, { NODE_ENV: "development" })).toBe(true);
    expect(
      isActiveSystemAdmin(withoutTwoFactor, {}, { NODE_ENV: "production", NEXT_PUBLIC_IS_E2E: "1" })
    ).toBe(true);
  });
});
