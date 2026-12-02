import { SchedulingType } from "@calcom/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHandler } from "./create.handler";

const mockCheckPermission = vi.fn();
vi.mock("@calcom/features/permissions/services/PermissionCheckService", () => ({
  PermissionCheckService: class {
    checkPermission(...args: unknown[]): unknown {
      return mockCheckPermission(...args);
    }
  },
}));

const mockCreate = vi.fn();
vi.mock("@calcom/features/eventtypes/repositories/eventTypeRepository", () => ({
  EventTypeRepository: class {
    create(...args: unknown[]): unknown {
      return mockCreate(...args);
    }
  },
}));

vi.mock("@calcom/app-store/_utils/getDefaultLocations", () => ({
  getDefaultLocations: vi.fn().mockResolvedValue([]),
}));

/**
 * A new event type must not be attached to another user's schedule or app credential (A-8, A-6).
 * User 1 is the caller and admin of team 5 (inside organization 4); user 2 is a member of team 5;
 * user 3 is unrelated.
 */
const schedules = [
  { id: 1, userId: 1 },
  { id: 2, userId: 2 },
  { id: 3, userId: 3 },
];
const credentials = [
  { id: 10, userId: 1, teamId: null },
  { id: 11, userId: 3, teamId: null },
  { id: 12, userId: null, teamId: 5 },
  { id: 13, userId: null, teamId: 4 },
  { id: 14, userId: null, teamId: 9 },
];

const prisma = {
  team: { findUnique: vi.fn(async () => ({ parentId: 4 })) },
  organizationSettings: { findUnique: vi.fn().mockResolvedValue(null) },
  membership: {
    findMany: async ({ where }: { where: { teamId: { in: number[] } } }) =>
      where.teamId.in.includes(5) ? [{ userId: 1 }, { userId: 2 }] : [],
  },
  schedule: {
    findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
      schedules.filter((s) => where.id.in.includes(s.id)),
  },
  credential: {
    findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
      credentials.filter((c) => where.id.in.includes(c.id)),
  },
};

const create = (input: Record<string, unknown>) =>
  createHandler({
    ctx: {
      user: {
        id: 1,
        role: "USER",
        organizationId: null,
        organization: { isOrgAdmin: false },
        profile: { id: 1 },
        metadata: {},
        email: "user@example.com",
      },
      prisma,
    } as never,
    input: { title: "t", slug: "t", length: 15, ...input } as never,
  });

const team = { teamId: 5, schedulingType: SchedulingType.COLLECTIVE };
const paid = (credentialId: number) => ({
  metadata: { apps: { "mock-payment-app": { enabled: true, price: 1500, currency: "usd", credentialId } } },
});

describe("event type create: schedule and app credentials must be the caller's or the team's", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate.mockResolvedValue({ id: 99 });
    mockCheckPermission.mockResolvedValue(true);
  });

  it("refuses another user's schedule on a personal event type", async () => {
    await expect(create({ scheduleId: 3 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(create({ scheduleId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(create({ scheduleId: 999 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("accepts the caller's own schedule", async () => {
    await create({ scheduleId: 1 });
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ schedule: { connect: { id: 1 } } }));
  });

  it("accepts a team member's schedule on a team event type, not an outsider's", async () => {
    await create({ ...team, scheduleId: 2 });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    await expect(create({ ...team, scheduleId: 3 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("refuses a foreign app credential", async () => {
    await expect(create(paid(11))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(create(paid(12))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(create({ ...team, ...paid(14) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("accepts the caller's own credential and the credentials of the team and its organization", async () => {
    await create(paid(10));
    await create({ ...team, ...paid(12) });
    await create({ ...team, ...paid(13) });
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });

  it("does not look anything up when neither a schedule nor an app credential is named", async () => {
    await create({ metadata: { apps: { gtm: { enabled: true, trackingId: "GTM-123" } } } });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
