import { getAvailabilityFromSchedule } from "@calcom/lib/availability";
import { timeZoneSchema } from "@calcom/lib/dayjs/timeZone.schema";
import { hasEditPermissionForUserID } from "@calcom/lib/hasEditPermissionForUser";
import { HttpError } from "@calcom/lib/http-error";
import { transformScheduleToAvailabilityForAtom } from "@calcom/lib/schedules/transformers/for-atom";
import type { PrismaClient } from "@calcom/prisma";
import { z } from "zod";
import type { UserFromSession } from "@calcom/features/auth/lib/userFromSessionUtils";

export const ZUpdateInputSchema = z.object({
  scheduleId: z.number(),
  timeZone: timeZoneSchema.optional(),
  name: z.string().trim().min(1, "Schedule name cannot be empty").optional(),
  isDefault: z.boolean().optional(),
  schedule: z
    .array(
      z.array(
        z.object({
          start: z.date(),
          end: z.date(),
        })
      )
    )
    .optional(),
  dateOverrides: z
    .array(
      z.object({
        start: z.date(),
        end: z.date(),
      })
    )
    .optional(),
});

export type TUpdateInputSchema = z.infer<typeof ZUpdateInputSchema>;

interface IUpdateScheduleOptions {
  input: TUpdateInputSchema;
  user: Pick<NonNullable<UserFromSession>, "id" | "defaultScheduleId" | "timeZone">;
}

export type UpdateScheduleResponse = Awaited<ReturnType<ScheduleService["update"]>>;

export class ScheduleService {
  constructor(private prisma: PrismaClient) {}

  async update({ input, user }: IUpdateScheduleOptions) {
    const userSchedule = await this.prisma.schedule.findUnique({
      where: {
        id: input.scheduleId,
      },
      select: {
        userId: true,
        user: { select: { defaultScheduleId: true, timeZone: true } },
      },
    });

    if (!userSchedule) {
      throw new HttpError({
        statusCode: 401,
        message: "Unauthorized",
      });
    }

    if (userSchedule?.userId !== user.id) {
      const hasEditPermission = await hasEditPermissionForUserID({
        ctx: {
          user,
        },
        input: { memberId: userSchedule.userId },
      });
      if (!hasEditPermission) {
        throw new HttpError({
          statusCode: 401,
          message: "Unauthorized",
        });
      }
    }

    const weekly = input.schedule && getAvailabilityFromSchedule(input.schedule);
    const overrides = input.dateOverrides?.map(({ start, end }) => ({
      date: start,
      startTime: start,
      endTime: end,
    }));
    const schedule = await this.prisma.$transaction(async (tx) => {
      // A nested availability-only update need not write the schedule row itself.
      // Serialize the delete/create pair with other replacements of the same group.
      await tx.$queryRaw`SELECT id FROM "Schedule" WHERE id = ${input.scheduleId} AND "userId" = ${userSchedule.userId} FOR UPDATE`;
      return tx.schedule.update({
        where: {
          id: input.scheduleId,
          userId: userSchedule.userId,
        },
        data: {
          timeZone: input.timeZone,
          name: input.name,
          ...(input.isDefault && { user: { update: { defaultScheduleId: input.scheduleId } } }),
          ...(weekly || overrides
            ? {
                availability: {
                  deleteMany: [
                    ...(weekly ? [{ date: null }] : []),
                    ...(overrides ? [{ date: { not: null } }] : []),
                  ],
                  createMany: { data: [...(weekly ?? []), ...(overrides ?? [])] },
                },
              }
            : {}),
        },
        select: {
          id: true,
          userId: true,
          name: true,
          availability: true,
          timeZone: true,
          user: { select: { defaultScheduleId: true } },
          eventType: {
            select: {
              id: true,
              eventName: true,
            },
          },
        },
      });
    });

    const { user: owner, ...updatedSchedule } = schedule;
    const userAvailability = transformScheduleToAvailabilityForAtom(updatedSchedule);

    return {
      schedule: updatedSchedule,
      availability: userAvailability,
      timeZone: schedule.timeZone || userSchedule.user.timeZone,
      isDefault: owner.defaultScheduleId === schedule.id,
      prevDefaultId: userSchedule.user.defaultScheduleId,
      currentDefaultId: owner.defaultScheduleId,
    };
  }
}

export const updateSchedule = async ({
  input,
  user,
  prisma,
}: IUpdateScheduleOptions & { prisma: PrismaClient }) => {
  const service = new ScheduleService(prisma);
  return service.update({ input, user });
};
