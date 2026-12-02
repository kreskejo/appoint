import { getLocationGroupedOptions } from "@calcom/app-store/server";
import { getTranslation } from "@calcom/i18n/server";
import { prisma } from "@calcom/prisma";
import { MembershipRole } from "@calcom/prisma/enums";
import type { TrpcSessionUser } from "@calcom/trpc/server/types";
import { TRPCError } from "@trpc/server";

import type { TLocationOptionsInputSchema } from "./locationOptions.schema";

type LocationOptionsOptions = {
  ctx: {
    user: NonNullable<TrpcSessionUser>;
  };
  input: TLocationOptionsInputSchema;
};

// The options name the team, its conferencing apps and their credential ids: members only
// (or admins of the organization the team belongs to).
async function assertCanReadTeamLocations(userId: number, teamId: number) {
  const membership = await prisma.membership.findFirst({
    where: {
      userId,
      accepted: true,
      OR: [
        { teamId },
        {
          role: { in: [MembershipRole.ADMIN, MembershipRole.OWNER] },
          team: { children: { some: { id: teamId } } },
        },
      ],
    },
    select: { id: true },
  });
  if (!membership) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You are not a member of this team" });
  }
}

export const locationOptionsHandler = async ({ ctx, input }: LocationOptionsOptions) => {
  const { teamId } = input;

  if (teamId) {
    await assertCanReadTeamLocations(ctx.user.id, teamId);
  }

  const t = await getTranslation(ctx.user.locale ?? "en", "common");

  const locationOptions = await getLocationGroupedOptions(teamId ? { teamId } : { userId: ctx.user.id }, t);
  // If it is a team event then move the "use host location" option to top
  if (input.teamId) {
    const conferencingIndex = locationOptions.findIndex((option) => option.label === "Conferencing");
    if (conferencingIndex !== -1) {
      const conferencingObject = locationOptions.splice(conferencingIndex, 1)[0];
      locationOptions.unshift(conferencingObject);
    }
  }

  return locationOptions;
};
