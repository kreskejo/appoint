import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";
import { MembershipRole } from "@calcom/prisma/enums";

/**
 * Which credential may take the payment of a booking.
 *
 * The event type's app data can name a credential (`metadata.apps.<app>.credentialId`). An id alone
 * says nothing about whose account it is, and event types saved before the check on the save side
 * (or written past it) can name anybody's. When the credential is loaded for use it therefore has to
 * belong to the organizer, to the event type's owner, to the event type's team (or that team's
 * organization, or the team of the managed parent event type), or to an admin of that team, who may
 * have connected a personal account for a team event type. Without an id it is the organizer's.
 */
export async function getPaymentCredentialWhere({
  credentialId,
  organizerUserId,
  eventTypeId,
}: {
  credentialId?: number | null;
  organizerUserId: number;
  eventTypeId?: number | null;
}): Promise<Prisma.CredentialWhereInput> {
  if (!credentialId) return { userId: organizerUserId };

  const eventType = eventTypeId
    ? await prisma.eventType.findUnique({
        where: { id: eventTypeId },
        select: {
          userId: true,
          teamId: true,
          team: { select: { parentId: true } },
          parent: { select: { userId: true, teamId: true } },
        },
      })
    : null;

  const ownerUserIds = Array.from(
    new Set(
      [organizerUserId, eventType?.userId, eventType?.parent?.userId].filter((id): id is number => !!id)
    )
  );
  const teamIds = Array.from(
    new Set(
      [eventType?.teamId, eventType?.team?.parentId, eventType?.parent?.teamId].filter(
        (id): id is number => !!id
      )
    )
  );

  return {
    id: credentialId,
    OR: [
      { userId: { in: ownerUserIds } },
      ...(teamIds.length > 0
        ? [
            { teamId: { in: teamIds } },
            {
              user: {
                teams: {
                  some: {
                    teamId: { in: teamIds },
                    accepted: true,
                    role: { in: [MembershipRole.ADMIN, MembershipRole.OWNER] },
                  },
                },
              },
            },
          ]
        : []),
    ],
  };
}
