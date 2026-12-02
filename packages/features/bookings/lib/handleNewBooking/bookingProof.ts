import { createHmac, timingSafeEqual } from "node:crypto";
import process from "node:process";

/**
 * A booking request for a slot the same e-mail address already holds a pending booking for is answered
 * with that booking, so that a booker who submits the form twice, or comes back to pay, lands on the
 * original request. E-mail address and start time are things anybody can type in, and the uid of a
 * booking is what lets its holder view, cancel and reschedule it. The browser that created a booking
 * therefore gets a cookie that proves it did, and only that browser (or the signed-in owner of the
 * booking) is handed the existing booking again.
 *
 * The cookie is a list of `<uid>.<HMAC of the uid>` entries. Nothing is stored on the server.
 */
export const BOOKING_PROOF_COOKIE = "booking-proof";
export const BOOKING_PROOF_MAX_AGE_SECONDS = 60 * 60 * 24;

const MAX_PROOFS = 10;
const ENTRY_SEPARATOR = "~";
const UID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function getKey(): Buffer | null {
  const secret = process.env.CALENDSO_ENCRYPTION_KEY;
  if (!secret) return null;
  return createHmac("sha256", secret).update("booking-proof:v1").digest();
}

function sign(uid: string, key: Buffer): string {
  return createHmac("sha256", key).update(uid).digest("hex");
}

function isValidEntry(entry: string, key: Buffer): string | null {
  const separator = entry.lastIndexOf(".");
  if (separator <= 0) return null;
  const uid = entry.slice(0, separator);
  const mac = entry.slice(separator + 1);
  if (!UID_PATTERN.test(uid)) return null;
  const expected = Buffer.from(sign(uid, key), "utf8");
  const actual = Buffer.from(mac, "utf8");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return uid;
}

/** The uids of the bookings this browser created, as far as its cookie proves them. */
export function readProvenBookingUids(cookieValue: string | undefined | null): string[] {
  const key = getKey();
  if (!key || typeof cookieValue !== "string" || !cookieValue || cookieValue.length > 4096) return [];
  const uids: string[] = [];
  for (const entry of cookieValue.split(ENTRY_SEPARATOR).slice(0, MAX_PROOFS)) {
    const uid = isValidEntry(entry, key);
    if (uid) uids.push(uid);
  }
  return uids;
}

/** The cookie value after `uid` was added to what the browser already proves; null when unavailable. */
export function addBookingProof(cookieValue: string | undefined | null, uid: string): string | null {
  const key = getKey();
  if (!key || !UID_PATTERN.test(uid)) return null;
  const uids = [uid, ...readProvenBookingUids(cookieValue).filter((known) => known !== uid)].slice(
    0,
    MAX_PROOFS
  );
  return uids.map((known) => `${known}.${sign(known, key)}`).join(ENTRY_SEPARATOR);
}
