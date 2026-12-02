/**
 * Fields of the booking body that only the server sets: RecurringBookingService fills the recurring ones,
 * API v2 decides about `noEmail`, and `appsStatus`/`luckyUsers` are passed between the bookings of a series.
 * From a browser they would switch off mails or the availability check, or pick the round-robin host.
 */
export const INTERNAL_BOOKING_FIELDS = [
  "noEmail",
  "luckyUsers",
  "appsStatus",
  "allRecurringDates",
  "isFirstRecurringSlot",
  "numSlotsToCheckForAvailability",
  "currentRecurringIndex",
  "thirdPartyRecurringEventId",
  "creationSource",
] as const;

/** Returns a copy of a public booking request body without the fields that are reserved for the server. */
export function stripInternalBookingFields<T>(body: T): T {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const copy = { ...(body as Record<string, unknown>) };
  for (const field of INTERNAL_BOOKING_FIELDS) {
    delete copy[field];
  }
  return copy as T;
}
