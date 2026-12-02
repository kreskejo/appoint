import { prisma } from "@calcom/prisma";
import { MembershipRole } from "@calcom/prisma/enums";

import { TRPCError } from "@trpc/server";

import authedProcedure from "../../../procedures/authedProcedure";
import { webhookIdAndEventTypeIdSchema } from "./types";

type WebhookAccessInput = {
  id?: string;
  webhookId?: string;
  eventTypeId?: number;
  teamId?: number;
};

type WebhookAccessUser = { id: number; role?: string | null };

/** Only accepted ADMIN/OWNER members may manage a team's webhooks. */
async function assertTeamAdmin(userId: number, teamId: number): Promise<void> {
  const membership = await prisma.membership.findFirst({
    where: {
      teamId,
      userId,
      accepted: true,
      role: { in: [MembershipRole.ADMIN, MembershipRole.OWNER] },
    },
    select: { id: true },
  });

  if (!membership) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
}

/** An event type belongs to its team if it has one, otherwise to its user. */
async function assertEventTypeAccess(user: WebhookAccessUser, eventTypeId: number): Promise<void> {
  const eventType = await prisma.eventType.findUnique({
    where: { id: eventTypeId },
    select: { id: true, userId: true, teamId: true },
  });

  if (!eventType) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }

  if (eventType.teamId) {
    await assertTeamAdmin(user.id, eventType.teamId);
  } else if (eventType.userId !== user.id) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
}

/**
 * Decides whether the user may act on the webhook, event type and team named in the input.
 * Every id comes from the client, so each one is checked against what the user owns or administers.
 */
export async function assertWebhookAccess(user: WebhookAccessUser, input: WebhookAccessInput): Promise<void> {
  const { id, webhookId, eventTypeId, teamId } = input;
  const lookupId = id || webhookId;

  if (teamId) {
    await assertTeamAdmin(user.id, teamId);
  }

  if (lookupId) {
    const webhook = await prisma.webhook.findUnique({
      where: { id: lookupId },
      select: {
        id: true,
        userId: true,
        eventTypeId: true,
        teamId: true,
      },
    });

    if (!webhook) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    if (eventTypeId && eventTypeId !== webhook.eventTypeId) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }

    if (webhook.eventTypeId) {
      await assertEventTypeAccess(user, webhook.eventTypeId);
    } else if (webhook.teamId) {
      await assertTeamAdmin(user.id, webhook.teamId);
    } else if (webhook.userId) {
      if (webhook.userId !== user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
    } else if (user.role !== "ADMIN") {
      // No user, team or event type: an instance-level (platform) webhook, managed by admins only.
      throw new TRPCError({ code: "FORBIDDEN" });
    }
  } else if (eventTypeId) {
    await assertEventTypeAccess(user, eventTypeId);
  }
}

export const createWebhookProcedure = () => {
  return authedProcedure.input(webhookIdAndEventTypeIdSchema.optional()).use(async ({ ctx, input, next }) => {
    if (!input) return next();

    await assertWebhookAccess(ctx.user, input);

    return next();
  });
};

