import { getEffectiveSessionRole } from "@calcom/features/auth/lib/adminSecurity";
import { UserRepository } from "@calcom/features/users/repositories/UserRepository";
import { getUserAvatarUrl } from "@calcom/lib/getAvatarUrl";
import logger from "@calcom/lib/logger";
import { safeStringify } from "@calcom/lib/safeStringify";
import prisma from "@calcom/prisma";
import { LRUCache } from "lru-cache";
import type { GetServerSidePropsContext, NextApiRequest } from "next";
import type { AuthOptions, Session } from "next-auth";
import { getToken } from "next-auth/jwt";

class LicenseKeySingleton {
  static async getInstance(..._args: unknown[]) { return new LicenseKeySingleton(); }
  async checkLicense() { return true; }
  async validateLicenseKey() { return true; }
}
class DeploymentRepository {
  constructor(_prisma?: unknown) {}
  async findFirst(..._args: unknown[]) { return null; }
}

const log = logger.getSubLogger({ prefix: ["getServerSession"] });

/**
 * How long a session may be served from memory without looking at the user row again. It bounds how
 * long a revoked session, a lost admin requirement or a changed role keeps working.
 */
const SESSION_CACHE_TTL_MS = 30_000;
/**
 * Stores the session in memory using the stringified token as the key.
 *
 */
const CACHE = new LRUCache<string, { session: Session; cachedAt: number }>({ max: 1000 });

/**
 * A session token is refused when it was issued before the user's sessions were invalidated (password
 * reset or change). Tokens from before `signedInAt` existed count as issued at time zero: they stay
 * valid until the first invalidation and are refused after it.
 */
export function isSessionRevoked(
  token: { signedInAt?: unknown },
  user: { sessionsInvalidatedAt?: Date | null }
): boolean {
  if (!user.sessionsInvalidatedAt) return false;
  const signedInAt = typeof token.signedInAt === "number" ? token.signedInAt : 0;
  return signedInAt < user.sessionsInvalidatedAt.getTime();
}

/**
 * Signs the user out everywhere: every session token issued up to now is refused from here on. Other
 * server processes follow within `SESSION_CACHE_TTL_MS`.
 */
export async function invalidateUserSessions(userId: number) {
  await prisma.user.update({ where: { id: userId }, data: { sessionsInvalidatedAt: new Date() } });
  clearSessionCache();
}

/** Drops the sessions kept in this process, so a change to a user row takes effect at once here. */
export function clearSessionCache() {
  CACHE.clear();
}

/**
 * This is a slimmed down version of the `getServerSession` function from
 * `next-auth`.
 *
 * Instead of requiring the entire options object for NextAuth, we create
 * a compatible session using information from the incoming token.
 *
 * The downside to this is that we won't refresh sessions if the users
 * token has expired (30 days). This should be fine as we call `/auth/session`
 * frequently enough on the client-side to keep the session alive.
 */
export async function getServerSession(options: {
  req: NextApiRequest | GetServerSidePropsContext["req"];
  authOptions?: AuthOptions;
}) {
  const { req, authOptions: { secret } = {} } = options;

  const token = await getToken({
    req,
    secret,
  });

  log.debug("Getting server session", safeStringify({ token }));

  if (!token || !token.email || !token.sub) {
    log.debug("Couldn't get token");
    return null;
  }

  const cached = CACHE.get(JSON.stringify(token));

  if (cached && Date.now() - cached.cachedAt < SESSION_CACHE_TTL_MS) {
    log.debug("Returning cached session", safeStringify(cached.session));
    return cached.session;
  }

  const userId = token.sub ? Number(token.sub) : null;

  if (!userId || userId <= 0) {
    log.warn("Invalid or missing user ID in token", { sub: token.sub });
    return null;
  }

  const userFromDb = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!userFromDb) {
    log.warn("No user found for valid token", { userId });
    return null;
  }

  if (isSessionRevoked(token, userFromDb)) {
    log.debug("Session was issued before the user's sessions were invalidated", { userId });
    return null;
  }

  const deploymentRepo = new DeploymentRepository(prisma);
  const licenseKeyService = await LicenseKeySingleton.getInstance(deploymentRepo);
  const hasValidLicense = await licenseKeyService.checkLicense();

  let upId = token.upId;

  if (!upId) {
    upId = `usr-${userFromDb.id}`;
  }

  if (!upId) {
    log.error("No upId found for session", { userId: userFromDb.id });
    return null;
  }

  const userRepository = new UserRepository(prisma);
  const user = await userRepository.enrichUserWithTheProfile({
    user: userFromDb,
    upId,
  });

  const session: Session = {
    hasValidLicense,
    expires: new Date(typeof token.exp === "number" ? token.exp * 1000 : Date.now()).toISOString(),
    user: {
      id: user.id,
      uuid: user.uuid,
      name: user.name,
      username: user.username,
      email: user.email,
      emailVerified: user.emailVerified,
      email_verified: user.emailVerified !== null,
      completedOnboarding: user.completedOnboarding,
      // Not the stored role: an admin without strong password and 2FA is INACTIVE_ADMIN for the server
      // too, not only in what the browser shows.
      role: getEffectiveSessionRole({ user: userFromDb, tokenRole: token.role }),
      image: getUserAvatarUrl({
        avatarUrl: user.avatarUrl,
      }),
      belongsToActiveTeam: token.belongsToActiveTeam,
      org: token.org,
      orgAwareUsername: token.orgAwareUsername,
      locale: user.locale ?? undefined,
      profile: user.profile,
    },
    profileId: token.profileId,
    upId,
  };

  if (token?.impersonatedBy?.id) {
    const impersonatedByUser = await prisma.user.findUnique({
      where: {
        id: token.impersonatedBy.id,
      },
      select: {
        id: true,
        uuid: true,
        role: true,
      },
    });
    if (impersonatedByUser) {
      session.user.impersonatedBy = {
        id: impersonatedByUser?.id,
        uuid: impersonatedByUser.uuid,
        role: impersonatedByUser.role,
      };
    }
  }

  CACHE.set(JSON.stringify(token), { session, cachedAt: Date.now() });

  log.debug("Returned session", safeStringify(session));
  return session;
}
