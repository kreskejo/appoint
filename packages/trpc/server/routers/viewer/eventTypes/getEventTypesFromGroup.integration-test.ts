import { afterAll, beforeAll, describe, expect, it } from "vitest";

import prisma from "@calcom/prisma";
import type { EventType, User } from "@calcom/prisma/client";
import type { TrpcSessionUser } from "@calcom/trpc/server/types";

import { getEventTypesFromGroup } from "./getEventTypesFromGroup.handler";

describe("getEventTypesFromGroup", () => {
  // Own user and event types, so the test needs no seed data.
  const run = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let proUser: User;
  let proUserEventTypes: EventType[];
  let proUserCtx: { user: NonNullable<TrpcSessionUser>; prisma: typeof prisma };

  beforeAll(async () => {
    proUser = await prisma.user.create({
      data: { email: `event-types-group-${run}@example.com`, username: `event-types-group-${run}`, name: "Pro" },
    });
    await prisma.eventType.createMany({
      data: [15, 30, 60].map((length) => ({
        title: `${length} min`,
        slug: `${length}-min-${run}`,
        length,
        userId: proUser.id,
      })),
    });
    proUserEventTypes = await prisma.eventType.findMany({ where: { userId: proUser.id } });
    proUserCtx = {
      user: {
        id: proUser.id,
        name: proUser.name,
        profile: {
          name: proUser.name,
          organizationId: null,
          organization: null,
          username: proUser.username,
          id: null,
          upId: `usr-${proUser.id}`,
        },
      } as NonNullable<TrpcSessionUser>,
      prisma,
    };
  });

  afterAll(async () => {
    await prisma.eventType.deleteMany({ where: { userId: proUser.id } });
    await prisma.user.deleteMany({ where: { id: proUser.id } });
  });

  it("should return personal event types for a user", async () => {
    const ctx = proUserCtx;

    const res = await getEventTypesFromGroup({
      ctx,
      input: {
        group: {
          teamId: null,
          parentId: null,
        },
        limit: 10,
        cursor: null,
      },
    });

    const resEventTypeIds = res.eventTypes.map((et) => et.id);
    const proUserEventTypeIds = proUserEventTypes.map((et) => et.id);

    expect(res.eventTypes).toBeDefined();
    expect(res.eventTypes.length).toBeGreaterThan(0);
    expect(resEventTypeIds).toEqual(expect.arrayContaining(proUserEventTypeIds));
    expect(resEventTypeIds.length).toBe(proUserEventTypeIds.length);
  });
});
