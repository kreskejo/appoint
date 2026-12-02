import { cloneDeep } from "lodash";

import { sendRescheduledSeatEmailAndSMS } from "@calcom/emails/email-manager";
import { CalendarEventBuilder } from "@calcom/features/CalendarEventBuilder";
import type EventManager from "@calcom/features/bookings/lib/EventManager";
import { getTranslation } from "@calcom/i18n/server";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { HttpError } from "@calcom/lib/http-error";
import prisma from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import type { PrismaClient } from "@calcom/prisma/client";
import type { Person, CalendarEvent } from "@calcom/types/Calendar";

import { findBookingQuery } from "../../../handleNewBooking/findBookingQuery";
import lastAttendeeDeleteBooking from "../../lib/lastAttendeeDeleteBooking";
import type { RescheduleSeatedBookingObject, SeatAttendee, NewTimeSlotBooking } from "../../types";

/**
 * Moves a seat (attendee + seat reference) into another booking of the same event type. Like addSeatToBooking
 * it locks the target booking and counts its seats inside the transaction, so that a seat holder cannot
 * move into a slot that is already full, nor can several movers overfill it at the same time.
 */
export async function moveSeatToBooking(
  input: {
    attendeeId: number;
    bookingSeatId: number;
    sourceBookingId: number;
    targetBookingId: number;
    seatsPerTimeSlot: number;
  },
  prismaClient: PrismaClient = prisma
) {
  return prismaClient.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id IN (${input.sourceBookingId}, ${input.targetBookingId}) ORDER BY id FOR UPDATE`;

    const targetBooking = await tx.booking.findUnique({
      where: { id: input.targetBookingId },
      select: { status: true, attendees: { select: { id: true, bookingSeat: { select: { id: true } } } } },
    });
    if (!targetBooking) {
      throw new HttpError({ statusCode: 404, message: ErrorCode.BookingNotFound });
    }

    if (targetBooking.status !== BookingStatus.ACCEPTED) {
      throw new HttpError({ statusCode: 409, message: "Target booking is no longer active" });
    }

    const takenSeats = targetBooking.attendees.filter(
      (attendee) => !!attendee.bookingSeat && attendee.id !== input.attendeeId
    ).length;
    if (input.seatsPerTimeSlot > 0 && takenSeats >= input.seatsPerTimeSlot) {
      throw new HttpError({ statusCode: 409, message: ErrorCode.BookingSeatsFull });
    }

    await tx.attendee.update({
      where: { id: input.attendeeId, bookingId: input.sourceBookingId },
      data: { bookingId: input.targetBookingId },
    });
    await tx.bookingSeat.update({
      where: { id: input.bookingSeatId, bookingId: input.sourceBookingId, attendeeId: input.attendeeId },
      data: { bookingId: input.targetBookingId },
    });
  });
}

const attendeeRescheduleSeatedBooking = async (
  rescheduleSeatedBookingObject: RescheduleSeatedBookingObject,
  seatAttendee: SeatAttendee,
  newTimeSlotBooking: NewTimeSlotBooking | null,
  originalBookingEvt: CalendarEvent,
  eventManager: EventManager
) => {
  const { tAttendees, bookingSeat, bookerEmail, evt, eventType } = rescheduleSeatedBookingObject;
  let { originalRescheduledBooking } = rescheduleSeatedBookingObject;

  seatAttendee["language"] = { translate: tAttendees, locale: bookingSeat?.attendee.locale ?? "en" };

  // Set attendeeSeatId so that reschedule/cancel links in emails use seatUid instead of bookingUid
  evt.attendeeSeatId = bookingSeat?.referenceUid;

  // The slot the attendee moves to may already be full. Check before anything of the original booking is
  // touched; the move itself re-checks under a row lock (see moveSeatToBooking).
  if (newTimeSlotBooking && eventType.seatsPerTimeSlot) {
    const takenSeats = newTimeSlotBooking.attendees.filter((attendee) => !!attendee.bookingSeat).length;
    if (takenSeats >= eventType.seatsPerTimeSlot) {
      throw new HttpError({ statusCode: 409, message: ErrorCode.BookingSeatsFull });
    }
  }

  let originalBookingDeleted = false;

  // Update the original calendar event by removing the attendee that is rescheduling
  if (originalBookingEvt && originalRescheduledBooking) {
    // Event would probably be deleted so we first check than instead of updating references
    const filteredAttendees = originalRescheduledBooking?.attendees.filter((attendee) => {
      return attendee.email !== bookerEmail;
    });
    originalBookingDeleted = await lastAttendeeDeleteBooking(
      originalRescheduledBooking,
      filteredAttendees,
      originalBookingEvt
    );

    if (!originalBookingDeleted) {
      await eventManager.updateCalendarAttendees(originalBookingEvt, originalRescheduledBooking);
    }
  }

  // If there is no booking then remove the attendee from the old booking and create a new one
  if (!newTimeSlotBooking) {
    await prisma.attendee.delete({
      where: {
        id: seatAttendee?.id,
      },
    });

    const originalBookingReferences = originalRescheduledBooking?.references;

    // We don't want to trigger rescheduling logic of the original booking
    originalRescheduledBooking = null;

    const evtWithVideoCallData = originalBookingReferences
      ? CalendarEventBuilder.fromEvent(evt).withVideoCallDataFromReferences(originalBookingReferences).build()
      : evt;

    await sendRescheduledSeatEmailAndSMS(evtWithVideoCallData, seatAttendee as Person, eventType.metadata);

    return null;
  }

  // Need to change the new seat reference and attendee record to remove it from the old booking and add it to the new booking
  // https://stackoverflow.com/questions/4980963/database-insert-new-rows-or-update-existing-ones
  if (seatAttendee?.id && bookingSeat?.id) {
    await moveSeatToBooking({
      attendeeId: seatAttendee.id,
      bookingSeatId: bookingSeat.id,
      sourceBookingId: bookingSeat.bookingId,
      targetBookingId: newTimeSlotBooking.id,
      seatsPerTimeSlot: eventType.seatsPerTimeSlot ?? 0,
    });
  }
  // Add the new attendees to the new time slot booking attendees
  for (const attendee of newTimeSlotBooking.attendees) {
    const translate = await getTranslation(attendee.locale ?? "en", "common");
    evt.attendees.push({
      email: attendee.email,
      name: attendee.name,
      timeZone: attendee.timeZone,
      language: { translate, locale: attendee.locale ?? "en" },
    });
  }

  const copyEvent = cloneDeep({ ...evt, iCalUID: newTimeSlotBooking.iCalUID });

  await eventManager.updateCalendarAttendees(copyEvent, newTimeSlotBooking);

  const copyEventWithVideoCallData = newTimeSlotBooking.references
    ? CalendarEventBuilder.fromEvent(copyEvent).withVideoCallDataFromReferences(newTimeSlotBooking.references).build()
    : copyEvent;

  await sendRescheduledSeatEmailAndSMS(
    copyEventWithVideoCallData,
    seatAttendee as Person,
    eventType.metadata
  );
  // Skip if the original booking was already cleaned up above, otherwise its calendar events and
  // video meetings would be deleted a second time.
  if (!originalBookingDeleted) {
    const filteredAttendees = originalRescheduledBooking?.attendees.filter((attendee) => {
      return attendee.email !== bookerEmail;
    });
    await lastAttendeeDeleteBooking(originalRescheduledBooking, filteredAttendees, originalBookingEvt);
  }

  const foundBooking = await findBookingQuery(newTimeSlotBooking.id);

  return { ...foundBooking, seatReferenceUid: bookingSeat?.referenceUid };
};

export default attendeeRescheduleSeatedBooking;
