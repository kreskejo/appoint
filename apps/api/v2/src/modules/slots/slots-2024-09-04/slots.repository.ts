import { PrismaReadService } from "@/modules/prisma/prisma-read.service";
import { PrismaWriteService } from "@/modules/prisma/prisma-write.service";
import { Injectable } from "@nestjs/common";
import { DateTime } from "luxon";
import { randomUUID as uuid } from "node:crypto";

@Injectable()
export class SlotsRepository_2024_09_04 {
  constructor(private readonly dbRead: PrismaReadService, private readonly dbWrite: PrismaWriteService) {}

  async getByUid(uid: string) {
    return this.dbRead.prisma.selectedSlots.findFirst({ where: { uid } });
  }

  async findActiveOverlappingBooking(eventTypeId: number, slotStartTime: Date, slotEndTime: Date) {
    return this.dbRead.prisma.booking.findFirst({
      where: {
        eventTypeId,
        startTime: {
          // note(Lauris): booking starts before the potential slot reservation ends.
          lt: slotEndTime,
        },
        endTime: {
          // note(Lauris): booking ends after the potential slot reservation begins.
          gt: slotStartTime,
        },
        status: {
          in: ["ACCEPTED", "PENDING", "AWAITING_HOST"],
        },
      },
      select: { attendees: true, status: true },
    });
  }

  /** Ids of the users (hosts) who have an active booking of this event type that overlaps the slot. */
  async findActiveOverlappingBookingHostIds(eventTypeId: number, slotStartTime: Date, slotEndTime: Date) {
    const bookings = await this.dbRead.prisma.booking.findMany({
      where: {
        eventTypeId,
        startTime: { lt: slotEndTime },
        endTime: { gt: slotStartTime },
        status: { in: ["ACCEPTED", "PENDING", "AWAITING_HOST"] },
      },
      select: { userId: true },
    });
    return bookings.map((booking) => booking.userId).filter((id): id is number => typeof id === "number");
  }

  /** Number of reservations of this event type that are still held and overlap the slot. */
  async countOverlappingSlotReservations(
    eventTypeId: number,
    startDate: string,
    endDate: string,
    excludeUid?: string
  ) {
    return this.dbRead.prisma.selectedSlots.count({
      where: {
        eventTypeId,
        slotUtcStartDate: { lt: endDate },
        slotUtcEndDate: { gt: startDate },
        releaseAt: { gt: DateTime.utc().toJSDate() },
        ...(excludeUid ? { uid: { not: excludeUid } } : {}),
      },
    });
  }

  async getOverlappingSlotReservation(
    eventTypeId: number,
    startDate: string,
    endDate: string,
    excludeUid?: string
  ) {
    return this.dbRead.prisma.selectedSlots.findFirst({
      where: {
        eventTypeId,
        ...(excludeUid ? { uid: { not: excludeUid } } : {}),
        AND: [
          {
            OR: [
              // Case 1: New slot starts during an existing slot
              { slotUtcStartDate: { lte: startDate }, slotUtcEndDate: { gt: startDate } },
              // Case 2: New slot ends during an existing slot
              { slotUtcStartDate: { lt: endDate }, slotUtcEndDate: { gte: endDate } },
              // Case 3: New slot is completely inside an existing slot
              { slotUtcStartDate: { lte: startDate }, slotUtcEndDate: { gte: endDate } },
              // Case 4: New slot completely overlaps an existing slot
              { slotUtcStartDate: { gte: startDate }, slotUtcEndDate: { lte: endDate } },
            ],
          },
          // Only consider non-expired reservations
          { releaseAt: { gt: DateTime.utc().toJSDate() } },
        ],
      },
    });
  }

  async createSlot(
    userId: number,
    eventTypeId: number,
    slotUtcStartDate: string,
    slotUtcEndDate: string,
    isSeat: boolean,
    duration: number
  ) {
    const uid = uuid();
    const reservationUntil = DateTime.utc().plus({ minutes: duration }).toISO();

    return this.dbWrite.prisma.selectedSlots.create({
      data: {
        uid,
        userId,
        eventTypeId,
        slotUtcStartDate,
        slotUtcEndDate,
        releaseAt: reservationUntil,
        isSeat,
      },
    });
  }

  async updateSlot(
    eventTypeId: number,
    slotUtcStartDate: string,
    slotUtcEndDate: string,
    id: number,
    duration: number
  ) {
    const reservationUntil = DateTime.utc().plus({ minutes: duration }).toISO();

    return this.dbWrite.prisma.selectedSlots.update({
      where: {
        id,
      },
      data: {
        slotUtcEndDate,
        slotUtcStartDate,
        releaseAt: reservationUntil,
        eventTypeId,
      },
    });
  }

  async deleteSlot(uid: string) {
    // note(Lauris): we have deleteMany because for some reason uid is not unique in the prisma schema
    return this.dbWrite.prisma.selectedSlots.deleteMany({
      where: { uid: { equals: uid } },
    });
  }
}
