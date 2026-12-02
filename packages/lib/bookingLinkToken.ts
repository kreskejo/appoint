import { InvalidCiphertextError, symmetricDecryptAuthenticated, symmetricEncrypt } from "./crypto";

/**
 * Token of the "Confirm" / "Reject" links in the organizer's request e-mail (`/api/link`).
 *
 * It is authenticated (AES-256-GCM), bound to one action and one booking, and it expires. It names the
 * platform OAuth client at most by id: the URLs that end up in the confirmation mails are read from
 * that client's record when the link is used, never from the token.
 */
export type BookingLinkAction = "accept" | "reject";

type BookingLinkPayload = {
  bookingUid: string;
  userId: number;
  /** Expiry, epoch seconds */
  exp: number;
  platformClientId?: string;
};

/** A request waits for its organizer; a link older than this is refused even if the event is far away. */
const MIN_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

const contextFor = (action: BookingLinkAction) => `booking-link:${action}`;

/**
 * The link works as long as the request can sensibly be answered: until the event ends, and at least a
 * week.
 */
export function getBookingLinkExpiry(eventEnd?: string | Date | null, now = Date.now()): Date {
  const end = eventEnd ? new Date(eventEnd).getTime() : Number.NaN;
  const minimum = now + MIN_VALIDITY_MS;
  return new Date(Number.isFinite(end) ? Math.max(end, minimum) : minimum);
}

export function createBookingLinkToken({
  action,
  bookingUid,
  userId,
  expiresAt,
  platformClientId,
  key,
}: {
  action: BookingLinkAction;
  bookingUid: string;
  userId: number;
  expiresAt: Date;
  platformClientId?: string | null;
  key: string;
}): string {
  const payload: BookingLinkPayload = {
    bookingUid,
    userId,
    exp: Math.floor(expiresAt.getTime() / 1000),
    ...(platformClientId ? { platformClientId } : {}),
  };
  return symmetricEncrypt(JSON.stringify(payload), key, contextFor(action));
}

/**
 * Reads a token from a request. Throws `InvalidCiphertextError`, always with the same message, for a
 * token that is malformed, forged, made for the other action, in the old unauthenticated format or
 * expired.
 */
export function readBookingLinkToken({
  token,
  action,
  key,
  now = Date.now(),
}: {
  token: string;
  action: BookingLinkAction;
  key: string;
  now?: number;
}): { bookingUid: string; userId: number; platformClientId?: string } {
  const plaintext = symmetricDecryptAuthenticated(token, key, contextFor(action));

  let payload: Partial<BookingLinkPayload>;
  try {
    payload = JSON.parse(plaintext);
  } catch {
    throw new InvalidCiphertextError();
  }

  if (
    !payload ||
    typeof payload.bookingUid !== "string" ||
    typeof payload.userId !== "number" ||
    !Number.isInteger(payload.userId) ||
    typeof payload.exp !== "number" ||
    payload.exp * 1000 <= now ||
    (payload.platformClientId !== undefined && typeof payload.platformClientId !== "string")
  ) {
    throw new InvalidCiphertextError();
  }

  return {
    bookingUid: payload.bookingUid,
    userId: payload.userId,
    ...(payload.platformClientId ? { platformClientId: payload.platformClientId } : {}),
  };
}
