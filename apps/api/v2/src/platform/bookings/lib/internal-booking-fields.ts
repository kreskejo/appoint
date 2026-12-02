/**
 * Fields of a booking body that only the server sets. From a client they would switch off mails or the
 * availability check of a series, or pick the round-robin host. The list is the one of
 * packages/features/bookings/lib/handleNewBooking/stripInternalBookingFields.ts, which API v2 cannot
 * import; `noEmail` and `creationSource` are set by API v2 itself after stripping.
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

export function stripInternalBookingFields<T>(body: T): T {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const copy = { ...(body as Record<string, unknown>) };
  for (const field of INTERNAL_BOOKING_FIELDS) {
    delete copy[field];
  }
  return copy as T;
}

/**
 * The fields a caller of the cancel route may set. `skipCancellationReasonValidation`,
 * `skipCalendarSyncTaskCancellation`, `internalNote` and the integer `id` are for internal callers of the
 * cancel handler; the booking is always looked up by the uid of the route.
 */
export type PublicCancelBookingFields = {
  uid: string;
  cancellationReason?: string;
  seatReferenceUid?: string;
  allRemainingBookings?: boolean;
  cancelSubsequentBookings?: boolean;
  cancelledBy?: string;
};

// The values are passed on as they came; the cancel handler parses them with its schema.
export function pickCancelBookingFields(body: unknown, uid: string): PublicCancelBookingFields {
  const source = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Omit<
    PublicCancelBookingFields,
    "uid"
  >;
  return {
    uid,
    cancellationReason: source.cancellationReason,
    seatReferenceUid: source.seatReferenceUid,
    allRemainingBookings: source.allRemainingBookings,
    cancelSubsequentBookings: source.cancelSubsequentBookings,
    cancelledBy: source.cancelledBy,
  };
}
