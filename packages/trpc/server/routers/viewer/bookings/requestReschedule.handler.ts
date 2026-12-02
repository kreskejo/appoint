import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import { runRescheduleRequest } from "@calcom/features/tasker/tasks/requestReschedule";
import type { RescheduleRequest } from "@calcom/features/bookings/lib/deliverRescheduleRequest";
import { TRPCError } from "@trpc/server";
import type { TRequestRescheduleInputSchema } from "./requestReschedule.schema";

type RequestRescheduleOptions = {
  ctx: { user: RescheduleRequest["user"] };
  input: TRequestRescheduleInputSchema;
  source: string;
};

export async function requestRescheduleHandler({ ctx: { user }, input }: RequestRescheduleOptions) {
  const { bookingUid, rescheduleReason: cancellationReason } = input;
  const task = await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { uid: bookingUid },
      select: { id: true, userId: true, eventTypeId: true, dynamicEventSlugRef: true },
    });
    if (!booking.userId || booking.userId !== user.id) {
      throw new TRPCError({ code: "FORBIDDEN", message: "User isn't owner of the current booking" });
    }
    if (!booking.eventTypeId && !booking.dynamicEventSlugRef) {
      throw new TRPCError({ code: "FORBIDDEN", message: "EventType not found for current booking." });
    }

    // The conditional update serializes concurrent requests. A cancellation and its delivery task commit together.
    const cancelled = await tx.booking.updateMany({
      where: {
        id: booking.id,
        userId: user.id,
        status: { notIn: [BookingStatus.CANCELLED, BookingStatus.REJECTED] },
      },
      data: {
        status: BookingStatus.CANCELLED,
        rescheduled: true,
        cancellationReason,
        cancelledBy: user.email,
      },
    });
    const type = "requestReschedule";
    if (!cancelled.count) {
      const pending = await tx.task.findUnique({
        where: { referenceUid_type: { referenceUid: bookingUid, type } },
        select: { id: true },
      });
      if (pending) return pending;
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Cannot request reschedule for cancelled or rejected booking",
      });
    }

    const { id, name, email, username, locale, timeZone } = user;
    const payload: RescheduleRequest = {
      bookingUid,
      user: { id, name, email, username, locale, timeZone },
      cancellationReason,
      completed: [],
    };
    return tx.task.create({
      data: { type, referenceUid: bookingUid, scheduledAt: new Date(0), payload: JSON.stringify(payload) },
      select: { id: true },
    });
  });

  const state = await runRescheduleRequest(task.id, true);
  if (state === "busy")
    throw new TRPCError({ code: "CONFLICT", message: "reschedule_request_delivery_pending" });
  if (state === "failed" || state === "retry")
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "reschedule_request_delivery_pending",
    });
}
