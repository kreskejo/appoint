/**
 * Decides whether a reschedule request acts as a registered user (in practice: the host).
 *
 * `rescheduledBy` is an e-mail address from the request body. Acting as the user who owns that
 * address changes what the booking flow allows: the rescheduled booking is confirmed without the
 * host's approval and the minimum reschedule notice is not applied. The address alone therefore
 * proves nothing. The request acts as that user only when it is authenticated as that same user.
 */
export function resolveReschedulingUserId(args: {
  rescheduledBy?: string | null;
  attendeeEmail?: string | null;
  /** Id of the user registered under `rescheduledBy`, if any. */
  claimedUserId?: number | null;
  /** Id of the user the request's API key or access token belongs to, if any. */
  authenticatedUserId?: number | null;
}): number | undefined {
  const { rescheduledBy, attendeeEmail, claimedUserId, authenticatedUserId } = args;

  if (!rescheduledBy || rescheduledBy === attendeeEmail) return undefined;
  if (!claimedUserId || !authenticatedUserId) return undefined;

  return claimedUserId === authenticatedUserId ? claimedUserId : undefined;
}

/**
 * `expiresAt` is stored with its time of day and is exact. Both sides used to be cut to midnight, which
 * kept an expired key working until the end of the day it expired on.
 */
export function isApiKeyExpired(expiresAt?: Date | null, now: Date = new Date()): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= now.getTime();
}
