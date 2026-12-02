import { stringifySetCookie } from "cookie";
import type { NextApiRequest, NextApiResponse } from "next";
import { v4 as uuid } from "uuid";

import dayjs from "@calcom/dayjs";
import { PrismaSelectedSlotRepository } from "@calcom/features/selectedSlots/repositories/PrismaSelectedSlotRepository";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { MINUTES_TO_BOOK } from "@calcom/lib/constants";
import type { PrismaClient } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { TRPCError } from "@trpc/server";

import { getAllowedDuration } from "./limits";
import type { TReserveSlotInputSchema } from "./reserveSlot.schema";

const MAX_RESERVATION_DAYS_AHEAD = 5 * 366;

interface ReserveSlotOptions {
  ctx: {
    prisma: PrismaClient;
    req?: NextApiRequest | undefined;
    res?: NextApiResponse | undefined;
  };
  input: TReserveSlotInputSchema;
}
export function assertIsSingleSlotOfEventType({
  slotUtcStartDate,
  slotUtcEndDate,
  eventLength,
  multipleDuration,
}: {
  slotUtcStartDate: string;
  slotUtcEndDate: string;
  eventLength: number;
  multipleDuration?: number[] | null;
}) {
  const start = new Date(slotUtcStartDate).getTime();
  const end = new Date(slotUtcEndDate).getTime();
  const invalid = (message: string) => new TRPCError({ code: "BAD_REQUEST", message });

  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    throw invalid("slotUtcStartDate and slotUtcEndDate must be valid dates, the end after the start");
  }
  const durationInMinutes = (end - start) / 60000;
  const allowedDuration = getAllowedDuration({
    requestedDuration: durationInMinutes,
    eventLength,
    multipleDuration,
  });
  if (allowedDuration === undefined) {
    throw invalid("The reserved slot must have a length the event type offers");
  }
  // A slot that is over cannot be booked; one further away than this cannot be shown by any booking page.
  const now = Date.now();
  if (end < now || start > now + MAX_RESERVATION_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    throw invalid("The reserved slot is outside the bookable time");
  }
}

export const reserveSlotHandler = async ({ ctx, input }: ReserveSlotOptions) => {
  const { prisma, req, res } = ctx;
  const uid = req?.cookies?.uid || uuid();

  const { slotUtcStartDate, slotUtcEndDate, eventTypeId, _isDryRun } = input;
  const releaseAt = dayjs.utc().add(parseInt(MINUTES_TO_BOOK), "minutes").format();
  const eventType = await prisma.eventType.findUnique({
    where: { id: eventTypeId },
    select: { users: { select: { id: true } }, seatsPerTimeSlot: true, length: true, metadata: true },
  });

  if (!eventType) {
    throw new TRPCError({
      message: "Event type not found",
      code: "NOT_FOUND",
    });
  }

  // A reservation is busy time for every host of the event type on all of their event types. It therefore has
  // to be one concrete slot of this event type - not an arbitrary range that hides a host's whole calendar.
  assertIsSingleSlotOfEventType({
    slotUtcStartDate,
    slotUtcEndDate,
    eventLength: eventType.length,
    multipleDuration: (eventType.metadata as { multipleDuration?: number[] } | null)?.multipleDuration,
  });

  let shouldReserveSlot = true;

  // If this is a seated event then don't reserve a slot
  if (eventType.seatsPerTimeSlot) {
    // Check to see if this is the last attendee
    const bookingWithAttendees = await prisma.booking.findFirst({
      where: {
        eventTypeId,
        startTime: slotUtcStartDate,
        endTime: slotUtcEndDate,
        status: BookingStatus.ACCEPTED,
      },
      select: { attendees: true },
    });
    const bookingAttendeesLength = bookingWithAttendees?.attendees?.length;
    if (bookingAttendeesLength) {
      const seatsLeft = eventType.seatsPerTimeSlot - bookingAttendeesLength;
      if (seatsLeft < 1) shouldReserveSlot = false;
    } else {
      // If there is no booking yet then don't reserve the slot
      shouldReserveSlot = false;
    }
  }

  // Check for existing reservations for the same slot
  const slotsRepo = new PrismaSelectedSlotRepository(prisma);
  const reservedBySomeoneElse = await slotsRepo.findReservedByOthers({
    slot: {
      utcStartIso: slotUtcStartDate,
      utcEndIso: slotUtcEndDate,
    },
    eventTypeId,
    uid,
  });

  if (eventType && shouldReserveSlot && !reservedBySomeoneElse && !_isDryRun) {
    try {
      await Promise.all(
        // FIXME: In case of team event, users doesn't have assignees, those are in hosts. users just have the creator of the event which is wrong.
        // Also, we must not block all the users' slots, we must use routedTeamMemberIds if set like we do in getSchedule.
        // We could even improve it by identifying the next person being booked now that we have a queue of assignees.
        eventType.users.map((user) =>
          prisma.selectedSlots.upsert({
            where: { selectedSlotUnique: { userId: user.id, slotUtcStartDate, slotUtcEndDate, uid } },
            update: {
              slotUtcStartDate,
              slotUtcEndDate,
              releaseAt,
              eventTypeId,
            },
            create: {
              userId: user.id,
              eventTypeId,
              slotUtcStartDate,
              slotUtcEndDate,
              uid,
              releaseAt,
              isSeat: eventType.seatsPerTimeSlot !== null,
            },
          })
        )
      );
    } catch {
      throw new TRPCError({
        message: "Event type not found",
        code: "NOT_FOUND",
      });
    }
  }
  // We need this cookie to be accessible from embeds where the booking flow is displayed within an iframe on a different origin.
  // For third‑party iframe contexts (embeds on other sites), browsers require SameSite=None and Secure to make the cookie available.
  // For local development on http://localhost we fall back to SameSite=Lax to avoid requiring https during development.
  const useSecureCookies = WEBAPP_URL.startsWith("https://");
  res?.setHeader(
    "Set-Cookie",
    stringifySetCookie({
      name: "uid",
      value: uid,
      path: "/",
      sameSite: useSecureCookies ? "none" : "lax",
      secure: useSecureCookies,
    })
  );
  return {
    uid: uid,
  };
};
