import { cloneDeep } from "lodash";
import { v4 as uuid } from "uuid";

import { sendRescheduledEmailsAndSMS } from "@calcom/emails/email-manager";
import type EventManager from "@calcom/features/bookings/lib/EventManager";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { HttpError } from "@calcom/lib/http-error";
import prisma from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { CalendarEventBuilder } from "@calcom/features/CalendarEventBuilder";
import { findBookingQuery } from "../../../handleNewBooking/findBookingQuery";
import type { createLoggerWithEventDetails } from "../../../handleNewBooking/logger";
import type { SeatedBooking, RescheduleSeatedBookingObject, NewTimeSlotBooking } from "../../types";

export async function mergeBookingSeats(sourceId: number, targetId: number) {
  return prisma.$transaction(async (tx) => {
    // Seat creation and attendee reschedules also lock the booking before counting seats.
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id IN (${sourceId}, ${targetId}) ORDER BY id FOR UPDATE`;
    const bookings = await tx.booking.findMany({
      where: { id: { in: [sourceId, targetId] } },
      select: {
        id: true,
        status: true,
        eventTypeId: true,
        eventType: { select: { seatsPerTimeSlot: true } },
        attendees: { select: { id: true, email: true, bookingSeat: { select: { id: true } } } },
      },
    });
    const source = bookings.find(({ id }) => id === sourceId);
    const target = bookings.find(({ id }) => id === targetId);
    if (!source || !target) throw new HttpError({ statusCode: 404, message: ErrorCode.BookingNotFound });
    if (
      sourceId === targetId ||
      source.eventTypeId !== target.eventTypeId ||
      source.status !== BookingStatus.ACCEPTED ||
      target.status !== BookingStatus.ACCEPTED
    ) {
      throw new HttpError({ statusCode: 409, message: "Booking can no longer be merged" });
    }

    const targetEmails = new Set(target.attendees.map(({ email }) => email));
    const toMove = source.attendees.filter(({ email }) => !targetEmails.has(email));
    // A guest already listed at the destination can still hold their own seat at the source.
    const occupied = target.attendees.filter(({ bookingSeat }) => bookingSeat);
    const seatedEmails = new Set(occupied.map(({ email }) => email));
    const unseated = new Map(
      target.attendees.filter(({ email }) => !seatedEmails.has(email)).map(({ email, id }) => [email, id])
    );
    const transfers = [];
    for (const attendee of source.attendees) {
      const guestId = unseated.get(attendee.email);
      if (guestId && attendee.bookingSeat) {
        transfers.push({ seatId: attendee.bookingSeat.id, guestId });
        unseated.delete(attendee.email);
      }
    }
    const capacity = target.eventType?.seatsPerTimeSlot;
    if (!capacity || occupied.length + toMove.length + transfers.length > capacity) {
      throw new HttpError({ statusCode: 409, message: ErrorCode.NotEnoughAvailableSeats });
    }
    const movedIds = toMove.map(({ id }) => id);
    if (movedIds.length) {
      await tx.attendee.updateMany({
        where: { bookingId: sourceId, id: { in: movedIds } },
        data: { bookingId: targetId },
      });
      await tx.bookingSeat.updateMany({
        where: { bookingId: sourceId, attendeeId: { in: movedIds } },
        data: { bookingId: targetId },
      });
      const newSeats = toMove
        .filter(({ bookingSeat }) => !bookingSeat)
        .map(({ id }) => ({
          referenceUid: uuid(),
          bookingId: targetId,
          attendeeId: id,
        }));
      if (newSeats.length) await tx.bookingSeat.createMany({ data: newSeats });
    }
    for (const { seatId, guestId } of transfers) {
      await tx.bookingSeat.update({
        where: { id: seatId, bookingId: sourceId },
        data: { bookingId: targetId, attendeeId: guestId },
      });
    }
    await tx.attendee.deleteMany({ where: { bookingId: sourceId } });
    await tx.booking.update({ where: { id: sourceId }, data: { status: BookingStatus.CANCELLED } });
    return tx.booking.findUniqueOrThrow({
      where: { id: targetId },
      include: { attendees: true, references: true },
    });
  });
}

const combineTwoSeatedBookings = async (
  rescheduleSeatedBookingObject: RescheduleSeatedBookingObject,
  seatedBooking: SeatedBooking,
  newTimeSlotBooking: NewTimeSlotBooking,
  eventManager: EventManager,
  loggerWithEventDetails: ReturnType<typeof createLoggerWithEventDetails>
) => {
  const {
    eventType,
    tAttendees,
    attendeeLanguage,
    rescheduleUid,
    noEmail,
    isConfirmedByDefault,
    additionalNotes,
    rescheduleReason,
  } = rescheduleSeatedBookingObject;
  let { evt } = rescheduleSeatedBookingObject;
  if (seatedBooking.id === newTimeSlotBooking.id) {
    return { ...(await findBookingQuery(seatedBooking.id)) };
  }
  const updatedNewBooking = await mergeBookingSeats(seatedBooking.id, newTimeSlotBooking.id);

  // Update the evt object with the new attendees
  const updatedBookingAttendees = updatedNewBooking.attendees.map((attendee) => {
    const evtAttendee = {
      ...attendee,
      language: { translate: tAttendees, locale: attendeeLanguage ?? "en" },
    };
    return evtAttendee;
  });

  evt.attendees = updatedBookingAttendees;

  evt = CalendarEventBuilder.fromEvent(evt)
    .withVideoCallDataFromReferences(updatedNewBooking.references)
    .build();

  const copyEvent = cloneDeep(evt);

  const updateManager = await eventManager.reschedule(copyEvent, rescheduleUid, newTimeSlotBooking.id);

  const results = updateManager.results;

  const calendarResult = results.find((result) => result.type.includes("_calendar"));

  evt.iCalUID = Array.isArray(calendarResult?.updatedEvent)
    ? calendarResult?.updatedEvent[0]?.iCalUID
    : calendarResult?.updatedEvent?.iCalUID || undefined;

  if (noEmail !== true && isConfirmedByDefault) {
    // TODO send reschedule emails to attendees of the old booking
    loggerWithEventDetails.debug("Emails: Sending reschedule emails - handleSeats");
    await sendRescheduledEmailsAndSMS(
      {
        ...copyEvent,
        additionalNotes, // Resets back to the additionalNote input and not the override value
        cancellationReason: `$RCH$${rescheduleReason ? rescheduleReason : ""}`, // Removable code prefix to differentiate cancellation from rescheduling for email
      },
      eventType.metadata
    );
  }

  const foundBooking = await findBookingQuery(newTimeSlotBooking.id);

  return { ...foundBooking };
};

export default combineTwoSeatedBookings;
