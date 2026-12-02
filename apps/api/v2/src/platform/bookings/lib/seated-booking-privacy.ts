type SeatSettings =
  | { seatsPerTimeSlot?: number | null; seatsShowAttendees?: boolean | null }
  | null
  | undefined;

/**
 * What an anonymous caller who knows the uid of a seated booking gets to see.
 *
 * Every participant of a seated event (a class, a webinar) knows the booking uid, it is the same for all
 * seats. The seat uids are what cancelling or moving a single seat asks for, so the seats of the other
 * participants are never returned. The participants themselves are returned only when the organizer
 * switched "show attendees" on; `responses` holds the answers of the first participant and follows the
 * same rule.
 */
export function hideSeatedBookingDetails<
  T extends { attendees?: unknown[]; seatsReferences?: unknown[]; responses?: unknown },
>(booking: T, seatSettings: SeatSettings): T {
  const isSeated = !!seatSettings?.seatsPerTimeSlot || (booking.seatsReferences?.length ?? 0) > 0;
  if (!isSeated) return booking;

  if (seatSettings?.seatsShowAttendees) {
    return { ...booking, seatsReferences: [] };
  }
  return { ...booking, seatsReferences: [], attendees: [], responses: {} };
}
