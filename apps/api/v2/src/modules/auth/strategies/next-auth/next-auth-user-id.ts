import { UnauthorizedException } from "@nestjs/common";

/**
 * The user a web session token stands for.
 *
 * The token's `sub` is the user id and is set by the server at sign-in. Its `email` is a display
 * value that the browser can influence through a session update, so it must not be used to look
 * the user up: a token saying "email: someone-else" would then act as that other user.
 */
export function getUserIdFromNextAuthToken(token: { sub?: string | null } | null | undefined): number {
  const userId = token?.sub ? Number(token.sub) : Number.NaN;
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new UnauthorizedException("NextAuth - User id not found in the authentication token.");
  }
  return userId;
}
