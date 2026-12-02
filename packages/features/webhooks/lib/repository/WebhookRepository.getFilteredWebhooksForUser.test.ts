import type { PrismaClient } from "@calcom/prisma";
import { MembershipRole } from "@calcom/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WebhookRepository } from "./WebhookRepository";

const { rolesByTeam } = vi.hoisted(() => ({ rolesByTeam: new Map<number, string>() }));

vi.mock("@calcom/prisma", () => ({ prisma: {} }));

// Stands in for the role-based fallback of the real service (PBAC disabled).
vi.mock("@calcom/features/permissions/services/PermissionCheckService", () => ({
  PermissionCheckService: class {
    async checkPermission({ teamId, fallbackRoles }: { teamId: number; fallbackRoles: string[] }) {
      const role = rolesByTeam.get(teamId);
      return !!role && fallbackRoles.includes(role);
    }
  },
}));

const teamWebhook = {
  id: "tb-team-hook",
  subscriberUrl: "https://hooks.example.org/tbteam",
  payloadTemplate: "{}",
  appId: null,
  secret: "TBTEAM-WEBHOOK-SIGNING-SECRET",
  active: true,
  eventTriggers: [],
  eventTypeId: null,
  teamId: 824,
  userId: null,
  time: null,
  timeUnit: null,
  version: "2021-10-20",
  createdAt: new Date(),
  platform: false,
  platformOAuthClientId: null,
};

const buildRepository = (role: MembershipRole) => {
  rolesByTeam.set(824, role);
  const prisma = {
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: 9153,
        username: "tbattacker",
        name: "Attacker",
        avatarUrl: null,
        webhooks: [],
        teams: [
          {
            role,
            team: { id: 824, name: "TB Audit Team", slug: "tb", logoUrl: null, webhooks: [teamWebhook] },
          },
        ],
      }),
    },
  } as unknown as PrismaClient;
  return new WebhookRepository(prisma, {} as never, {} as never);
};

describe("WebhookRepository.getFilteredWebhooksForUser", () => {
  beforeEach(() => {
    rolesByTeam.clear();
  });

  it("does not hand team webhooks (secret, URL, payload template) to a plain member", async () => {
    const result = await buildRepository(MembershipRole.MEMBER).getFilteredWebhooksForUser({ userId: 9153 });

    expect(JSON.stringify(result)).not.toContain("TBTEAM-WEBHOOK-SIGNING-SECRET");
    expect(JSON.stringify(result)).not.toContain("hooks.example.org");
    expect(result.webhookGroups).toEqual([]);
    expect(result.profiles.map((profile) => profile.teamId)).toEqual([null]);
  });

  it.each([MembershipRole.ADMIN, MembershipRole.OWNER])(
    "returns team webhooks to a team %s",
    async (role) => {
      const result = await buildRepository(role).getFilteredWebhooksForUser({ userId: 9153 });

      expect(result.webhookGroups).toHaveLength(1);
      expect(result.webhookGroups[0].teamId).toBe(824);
      expect(result.webhookGroups[0].webhooks[0].id).toBe("tb-team-hook");
      expect(result.webhookGroups[0].metadata).toEqual({ canModify: true, canDelete: true });
    }
  );
});
