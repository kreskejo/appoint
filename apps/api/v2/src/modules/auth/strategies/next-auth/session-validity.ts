/**
 * The rules the web app applies to a session on every request, for the places where API v2 reads the
 * session token itself. They mirror packages/features/auth/lib/getServerSession.ts (isSessionRevoked) and
 * packages/features/auth/lib/adminSecurity.ts (resolveAdminRole); API v2 cannot import those files.
 */

type SessionToken = { signedInAt?: unknown; role?: unknown } | null | undefined;

/**
 * A session token is refused when it was issued before the user's sessions were invalidated (password
 * reset or change). Tokens from before `signedInAt` existed count as issued at time zero.
 */
export function isSessionRevoked(
  token: SessionToken,
  user: { sessionsInvalidatedAt?: Date | null }
): boolean {
  if (!user.sessionsInvalidatedAt) return false;
  const signedInAt = typeof token?.signedInAt === "number" ? token.signedInAt : 0;
  return signedInAt < new Date(user.sessionsInvalidatedAt).getTime();
}

type AdminCandidate = {
  role?: string | null;
  identityProvider?: string | null;
  twoFactorEnabled?: boolean | null;
};

/**
 * Whether a request acts as instance administrator.
 *
 * An administrator who signs in with a password only acts as one with a strong password and two-factor
 * authentication. The login records the outcome in the session token (`role` is ADMIN or INACTIVE_ADMIN);
 * the database row alone says ADMIN in both cases.
 *
 * @param sessionToken the web session token for cookie authentication; `undefined` for API keys and
 * access tokens, which no login vouched for: there the part that can be checked, two-factor
 * authentication, is required.
 */
export function isActiveSystemAdmin(
  user: AdminCandidate,
  sessionToken?: SessionToken,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (user.role !== "ADMIN") return false;
  if (user.identityProvider && user.identityProvider !== "CAL") return true;
  // the same two exceptions resolveAdminRole makes
  if (env.NEXT_PUBLIC_IS_E2E) return true;
  if (env.NODE_ENV === "development") return true;

  if (!user.twoFactorEnabled) return false;
  return sessionToken === undefined ? true : sessionToken?.role === "ADMIN";
}
