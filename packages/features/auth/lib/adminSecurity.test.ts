import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IdentityProvider, UserPermissionRole } from "@calcom/prisma/enums";

const env = vi.hoisted(() => ({ isENVDev: false }));
vi.mock("@calcom/lib/env", () => ({
  get isENVDev() {
    return env.isENVDev;
  },
}));

import { getEffectiveSessionRole, resolveAdminRole } from "./adminSecurity";

const admin = { role: UserPermissionRole.ADMIN, identityProvider: IdentityProvider.CAL };

describe("resolveAdminRole", () => {
  beforeEach(() => {
    env.isENVDev = false;
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("deactivates a password admin who does not meet the requirements", () => {
    expect(resolveAdminRole({ ...admin, meetsAdminRequirements: false })).toBe("INACTIVE_ADMIN");
    expect(resolveAdminRole({ ...admin, meetsAdminRequirements: true })).toBe("ADMIN");
  });

  it("never changes other roles or admins of another identity provider", () => {
    expect(resolveAdminRole({ ...admin, role: UserPermissionRole.USER, meetsAdminRequirements: false })).toBe(
      "USER"
    );
    expect(
      resolveAdminRole({ ...admin, identityProvider: IdentityProvider.GOOGLE, meetsAdminRequirements: false })
    ).toBe("ADMIN");
  });

  it("keeps the exceptions for browser tests and development", () => {
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "1");
    expect(resolveAdminRole({ ...admin, meetsAdminRequirements: false })).toBe("ADMIN");

    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "");
    env.isENVDev = true;
    expect(resolveAdminRole({ ...admin, meetsAdminRequirements: false })).toBe("ADMIN");
  });

  it("applies the same rule to a request: token role ADMIN and 2FA still enabled", () => {
    const user = { ...admin, twoFactorEnabled: true };

    expect(getEffectiveSessionRole({ user, tokenRole: "ADMIN" })).toBe("ADMIN");
    expect(getEffectiveSessionRole({ user, tokenRole: "INACTIVE_ADMIN" })).toBe("INACTIVE_ADMIN");
    expect(getEffectiveSessionRole({ user, tokenRole: undefined })).toBe("INACTIVE_ADMIN");
    expect(getEffectiveSessionRole({ user: { ...user, twoFactorEnabled: false }, tokenRole: "ADMIN" })).toBe(
      "INACTIVE_ADMIN"
    );
  });
});
