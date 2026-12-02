import process from "node:process";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { defaultCookies } from "@calcom/lib/default-cookies";
import prisma from "@calcom/prisma";
import type { GetServerSidePropsContext, NextApiRequest } from "next";
import { encode, getToken } from "next-auth/jwt";
import { clearSessionCache } from "./getServerSession";

/** next-auth splits a session cookie that is longer than this into several; such a token is not renewed here. */
const MAX_COOKIE_VALUE_LENGTH = 3900;

export type RenewedSessionCookie = {
  name: string;
  value: string;
  options: {
    domain?: string;
    httpOnly?: boolean;
    path?: string;
    sameSite?: boolean | "lax" | "strict" | "none";
    secure?: boolean;
    maxAge: number;
  };
};

/**
 * Ends every session of the user except the one that sent this request: all sessions are invalidated and
 * the caller gets a new session cookie for its own, dated at that same moment and valid as long as the old
 * one was. Used when the account gets stronger protection (two-factor authentication), so that a session
 * someone else opened with the password alone does not outlive it.
 *
 * Returns the cookie to set, or `null` when the caller's session cannot be renewed (no token, a token of
 * another user, a cookie in several parts). In that case this session ends as well and the user signs in
 * again.
 */
export async function endOtherUserSessions({
  userId,
  req,
}: {
  userId: number;
  req: NextApiRequest | GetServerSidePropsContext["req"];
}): Promise<RenewedSessionCookie | null> {
  const secret = process.env.NEXTAUTH_SECRET;
  const token = await getToken({ req, secret });

  const invalidatedAt = new Date();
  await prisma.user.update({ where: { id: userId }, data: { sessionsInvalidatedAt: invalidatedAt } });
  clearSessionCache();

  if (!secret || !token || Number(token.sub) !== userId) return null;

  const { name, options } = defaultCookies(WEBAPP_URL?.startsWith("https://")).sessionToken;
  if (!req.cookies?.[name]) return null;

  const nowInSeconds = Math.floor(Date.now() / 1000);
  const maxAge = typeof token.exp === "number" ? token.exp - nowInSeconds : 0;
  if (maxAge <= 0) return null;

  // A token dated exactly at the invalidation is the oldest one that still counts (see isSessionRevoked).
  const value = await encode({ secret, token: { ...token, signedInAt: invalidatedAt.getTime() }, maxAge });
  if (value.length > MAX_COOKIE_VALUE_LENGTH) return null;

  return { name, value, options: { ...options, maxAge } };
}
