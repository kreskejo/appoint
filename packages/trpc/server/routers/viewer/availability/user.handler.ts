import { findUsersForAvailabilityCheck } from "@calcom/features/availability/lib/findUsersForAvailabilityCheck";
import { getUserAvailabilityService } from "@calcom/features/di/containers/GetUserAvailability";
import { prisma } from "@calcom/prisma";
import { TRPCError } from "@trpc/server";
import type { TrpcSessionUser } from "../../../types";
import type { TUserInputSchema } from "./user.schema";

type UserOptions = {
  ctx: {
    user: NonNullable<TrpcSessionUser>;
  };
  input: TUserInputSchema;
};

function getUser(username: string) {
  return findUsersForAvailabilityCheck({
    where: {
      username,
    },
  });
}

// Someone else's availability is only for people who share an accepted team membership with that user.
async function sharesTeamWith(callerId: number, userId: number) {
  const membership = await prisma.membership.findFirst({
    where: {
      userId: callerId,
      accepted: true,
      team: { members: { some: { userId, accepted: true } } },
    },
    select: { id: true },
  });
  return !!membership;
}

export const userHandler = async ({ ctx, input }: UserOptions) => {
  const userAvailabilityService = getUserAvailabilityService();
  const user = await getUser(input.username);
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });
  // Titles of calendar events are private. Only the owner gets them, anyone else just sees busy times.
  // Compared by id because usernames aren't unique across organizations.
  const isOwnAvailability = user.id === ctx.user.id;
  if (!isOwnAvailability && !(await sharesTeamWith(ctx.user.id, user.id))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You are not allowed to view this user's availability",
    });
  }
  const availability = await userAvailabilityService.getUserAvailabilityIncludingBusyTimesFromLimits(
    {
      returnDateOverrides: true,
      bypassBusyCalendarTimes: false,
      ...input,
      ...(isOwnAvailability ? { mode: "overlay" as const } : { withSource: false }),
    },
    {
      user,
    }
  );
  if (isOwnAvailability) return availability;
  // Booking titles (they carry attendee names), booking and event type ids, seats and out-of-office
  // details belong to the owner. A team mate only learns when the user is busy.
  return {
    ...availability,
    busy: availability.busy.map(({ start, end }) => ({ start, end })),
    currentSeats: [],
    datesOutOfOffice: undefined,
  };
};
