import process from "node:process";
import { isENVDev } from "@calcom/lib/env";
import { IdentityProvider, UserPermissionRole } from "@calcom/prisma/enums";

export type RoleOrInactiveAdmin = UserPermissionRole | "INACTIVE_ADMIN";

let warnedAboutE2E = false;

/**
 * The one rule for instance administrators: an admin who signs in with a password (identity provider
 * CAL) only acts as admin with a strong password AND two-factor authentication. Otherwise the role is
 * `INACTIVE_ADMIN`, which every server-side admin check treats as "not an admin".
 *
 * Used when the session is created (the password is known then) and again on every request, so the
 * restriction is enforced by the server and not only shown in the browser.
 *
 * `meetsAdminRequirements`:
 *  - at login: the entered password is strong and 2FA is enabled;
 *  - on a request: the login said so (role in the session token is ADMIN) and 2FA is still enabled.
 */
export function resolveAdminRole({
  role,
  identityProvider,
  meetsAdminRequirements,
}: {
  role: UserPermissionRole;
  identityProvider: IdentityProvider;
  meetsAdminRequirements: boolean;
}): RoleOrInactiveAdmin {
  // User's role is not "ADMIN"
  if (role !== UserPermissionRole.ADMIN) return role;
  // User's identity provider is not "CAL"
  if (identityProvider !== IdentityProvider.CAL) return role;

  if (process.env.NEXT_PUBLIC_IS_E2E) {
    if (!warnedAboutE2E) {
      console.warn("E2E testing is enabled, skipping password and 2FA requirements for Admin");
      warnedAboutE2E = true;
    }
    return role;
  }

  // User's password is valid and two-factor authentication is enabled
  if (meetsAdminRequirements) return role;
  // Code is running in a development environment
  if (isENVDev) return role;
  // By this point it is an ADMIN without valid security conditions
  return "INACTIVE_ADMIN";
}

/** Role a request may act with, given the database row and the role its session token was issued with. */
export function getEffectiveSessionRole({
  user,
  tokenRole,
}: {
  user: { role: UserPermissionRole; identityProvider: IdentityProvider; twoFactorEnabled: boolean };
  tokenRole: RoleOrInactiveAdmin | null | undefined;
}): RoleOrInactiveAdmin {
  return resolveAdminRole({
    role: user.role,
    identityProvider: user.identityProvider,
    meetsAdminRequirements: tokenRole === UserPermissionRole.ADMIN && user.twoFactorEnabled,
  });
}
