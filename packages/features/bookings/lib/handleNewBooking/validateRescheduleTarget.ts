import { HttpError } from "@calcom/lib/http-error";
import type { PrismaClient } from "@calcom/prisma";

type OriginalBookingForRescheduleCheck = {
  uid: string;
  userId: number | null;
  eventTypeId: number | null;
  dynamicEventSlugRef: string | null;
  dynamicGroupSlugRef: string | null;
  attendees: { email: string }[];
  eventType: { disableRescheduling: boolean | null } | null;
};

const normalizeUsernames = (usernames: string[]) =>
  usernames
    .map((username) => username.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("+");

/**
 * A `rescheduleUid` is only a pointer supplied by the client. Before anything of the original booking
 * (organizer, payment, calendar references, the right to skip checks) is carried over, make sure the request
 * really is a reschedule of that booking: same event type, rescheduling allowed, and not already consumed.
 */
export async function assertValidRescheduleTarget({
  originalBooking,
  eventType,
  eventTypeSlug,
  dynamicUserList,
  prismaClient,
}: {
  originalBooking: OriginalBookingForRescheduleCheck;
  eventType: { id: number; seatsPerTimeSlot: number | null };
  eventTypeSlug: string | undefined;
  dynamicUserList: string[];
  prismaClient: Pick<PrismaClient, "booking">;
}) {
  const mismatch = new HttpError({
    statusCode: 400,
    message: "The booking to reschedule does not belong to this event type",
  });

  if (eventType.id) {
    if (originalBooking.eventTypeId !== eventType.id) throw mismatch;
  } else {
    // Dynamic group events have no event type row; they are identified by slug + the group of users.
    if (
      originalBooking.eventTypeId ||
      !originalBooking.dynamicEventSlugRef ||
      originalBooking.dynamicEventSlugRef !== eventTypeSlug ||
      normalizeUsernames((originalBooking.dynamicGroupSlugRef ?? "").split("+")) !==
        normalizeUsernames(dynamicUserList)
    ) {
      throw mismatch;
    }
  }

  if (originalBooking.eventType?.disableRescheduling) {
    throw new HttpError({ statusCode: 403, message: "This event type does not allow rescheduling" });
  }

  // A rescheduled booking is left CANCELLED + rescheduled and hands its paid state to its successor. Using it
  // again would hand the same payment to a second booking. Seated bookings stay in place when one attendee
  // moves, so they legitimately get "rescheduled" more than once.
  if (!eventType.seatsPerTimeSlot) {
    const successor = await prismaClient.booking.findFirst({
      where: { fromReschedule: originalBooking.uid },
      select: { id: true },
    });
    if (successor) {
      throw new HttpError({ statusCode: 400, message: "This booking has already been rescheduled" });
    }
  }
}

/**
 * Checks that exist to protect the booker's identity (e-mail verification, blocked addresses, per-booker
 * limits) may only be skipped on a reschedule when the booking keeps its booker, or when the organizer of the
 * original booking moves it.
 */
export function isRescheduleByOriginalParty({
  originalBooking,
  bookerEmail,
  seatAttendeeEmail,
  userId,
}: {
  originalBooking: Pick<OriginalBookingForRescheduleCheck, "userId" | "attendees"> | null;
  bookerEmail: string;
  seatAttendeeEmail?: string | null;
  userId: number | null | undefined;
}) {
  if (!originalBooking) return false;
  if (userId && userId > 0 && originalBooking.userId === userId) return true;

  const normalizedBookerEmail = bookerEmail.trim().toLowerCase();
  if (!normalizedBookerEmail) return false;

  // With a seat reference only that seat's attendee is "the same booker".
  if (seatAttendeeEmail !== undefined && seatAttendeeEmail !== null) {
    return seatAttendeeEmail.trim().toLowerCase() === normalizedBookerEmail;
  }
  return originalBooking.attendees.some(
    (attendee) => attendee.email.trim().toLowerCase() === normalizedBookerEmail
  );
}
