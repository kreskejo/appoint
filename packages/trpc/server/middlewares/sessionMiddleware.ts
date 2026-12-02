import { getUserSession } from "@calcom/features/auth/lib/userFromSessionUtils";
import logger from "@calcom/lib/logger";
import { prisma } from "@calcom/prisma";
import { UserPermissionRole } from "@calcom/prisma/enums";
import { setUser as SentrySetUser } from "@sentry/nextjs";
import { TRPCError } from "@trpc/server";
import { middleware } from "../trpc";

export const isAuthed = middleware(async ({ ctx, next }) => {
  const middlewareStart = performance.now();

  const { user, session } = await getUserSession(ctx);

  const middlewareEnd = performance.now();
  logger.debug("Perf:t.isAuthed", middlewareEnd - middlewareStart);

  if (!user || !session) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  SentrySetUser({ id: user.id });

  return next({
    ctx: { user, session },
  });
});

/**
 * The setup wizard creates the first administrator and then lets that account enable apps. The account
 * cannot have 2FA yet, so it is INACTIVE_ADMIN. While it is the only account of the instance it may
 * act as admin; as soon as a second account exists the normal rule applies.
 */
async function isFirstRunSetup() {
  return (await prisma.user.count({ take: 2 })) === 1;
}

export const isAdminMiddleware = isAuthed.unstable_pipe(async ({ ctx, next }) => {
  const { user, session } = ctx;
  // `session.user.role` is the role the session may act with: INACTIVE_ADMIN for an admin without a
  // strong password and 2FA. The stored role alone says nothing about that.
  if (session?.user?.role === "INACTIVE_ADMIN") {
    if (!(await isFirstRunSetup())) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({ ctx: { user: { ...user, role: UserPermissionRole.ADMIN } } });
  }
  if (user?.role !== "ADMIN") {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { user: user } });
});

