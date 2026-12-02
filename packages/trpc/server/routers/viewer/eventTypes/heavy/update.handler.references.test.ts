import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateHandler } from "./update.handler";

vi.mock("@calcom/features/hashedLink/lib/repository/HashedLinkRepository", () => ({
  HashedLinkRepository: { create: () => ({ findLinksByEventTypeId: async () => [] }) },
}));
vi.mock("@calcom/features/hashedLink/lib/service/HashedLinkService", () => ({
  HashedLinkService: class {
    async handleMultiplePrivateLinks() {}
  },
}));
vi.mock("@calcom/features/calVideoSettings/repositories/CalVideoSettingsRepository", () => ({
  CalVideoSettingsRepository: { createOrUpdateCalVideoSettings: vi.fn(), deleteCalVideoSettings: vi.fn() },
}));
vi.mock("@calcom/features/tasker", () => ({ default: { create: vi.fn() } }));
vi.mock("../../../viewer/calendars/setDestinationCalendar.handler", () => ({
  setDestinationCalendarHandler: vi.fn(),
}));

/**
 * The update handler is reached by the tRPC procedure and directly by API v2. Whoever may update an event
 * type must not be able to point it at a team, parent, profile, host, schedule or app credential that is
 * not theirs. Ids below: users 6 (plain user), 9 (member of team 1), 15 (admin of team 5), 18 (member of
 * team 5), 30 (member of organization 4 only), 31 (invited to team 5, not accepted), 4 (no membership).
 */
const ATTACKER = 6;

type StoredEventType = {
  id: number;
  userId: number | null;
  teamId: number | null;
  parentId: number | null;
  profileId: number | null;
  scheduleId: number | null;
  instantMeetingScheduleId: number | null;
  metadata: unknown;
  hosts: { userId: number; scheduleId: number | null }[];
  users: { id: number }[];
};

const teams: Record<number, { id: number; parentId: number | null }> = {
  1: { id: 1, parentId: null },
  4: { id: 4, parentId: null },
  5: { id: 5, parentId: 4 },
};
const memberships = [
  { teamId: 1, userId: 9, accepted: true },
  { teamId: 5, userId: 15, accepted: true },
  { teamId: 5, userId: 18, accepted: true },
  { teamId: 5, userId: 31, accepted: false },
  { teamId: 4, userId: 15, accepted: true },
  { teamId: 4, userId: 30, accepted: true },
];
const schedules = [
  { id: 1, userId: ATTACKER },
  { id: 2, userId: 4 },
  { id: 3, userId: 9 },
  { id: 5, userId: 18 },
];
const credentials = [
  { id: 10, userId: ATTACKER, teamId: null },
  { id: 11, userId: 4, teamId: null },
  { id: 12, userId: null, teamId: 1 },
  { id: 13, userId: null, teamId: 4 },
  { id: 14, userId: null, teamId: 2 },
];

let eventTypes: Record<number, StoredEventType>;
const update = vi.fn();

const base = {
  parentId: null,
  profileId: null,
  scheduleId: null,
  instantMeetingScheduleId: null,
  metadata: null,
  hosts: [],
  users: [],
};

const withTeam = (eventType: StoredEventType) => ({
  ...eventType,
  title: "t",
  description: null,
  locations: [],
  seatsPerTimeSlot: null,
  recurringEvent: null,
  maxActiveBookingsPerBooker: null,
  fieldTranslations: [],
  isRRWeightsEnabled: false,
  calVideoSettings: null,
  children: [],
  hostGroups: [],
  team: eventType.teamId ? { ...teams[eventType.teamId], rrTimestampBasis: null, members: [] } : null,
  parent: null,
});

const idsOf = (where: { id?: { in: number[] } }) => where.id?.in ?? [];

const prisma = {
  eventType: {
    findUniqueOrThrow: async ({ where }: { where: { id: number } }) => withTeam(eventTypes[where.id]),
    findUnique: async ({ where }: { where: { id: number } }) =>
      eventTypes[where.id] ? withTeam(eventTypes[where.id]) : null,
    update: async (args: unknown) => {
      update(args);
      return { slug: "t", schedulingType: null };
    },
  },
  membership: {
    findMany: async ({ where }: { where: { teamId: number | { in: number[] }; accepted?: boolean } }) => {
      const teamIds = typeof where.teamId === "number" ? [where.teamId] : where.teamId.in;
      return memberships.filter((m) => teamIds.includes(m.teamId) && (!where.accepted || m.accepted));
    },
    findFirst: async () => null,
  },
  schedule: {
    findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
      schedules.filter((s) => idsOf(where).includes(s.id)),
    findFirst: async ({ where }: { where: { id: number; userId: number } }) =>
      schedules.find((s) => s.id === where.id && s.userId === where.userId) ?? null,
    findUnique: async ({ where }: { where: { id: number } }) =>
      schedules.find((s) => s.id === where.id) ?? null,
  },
  credential: {
    findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
      credentials.filter((c) => idsOf(where).includes(c.id)),
  },
  hostGroup: { deleteMany: async () => ({ count: 0 }), findMany: async () => [] },
  hostLocation: { deleteMany: async () => ({ count: 0 }) },
};

const call = (userId: number, input: Record<string, unknown>) =>
  updateHandler({
    ctx: {
      user: { id: userId, username: "u", profile: { id: null }, organizationId: null },
      prisma,
    } as never,
    input: input as never,
  });

const written = () => (update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;

beforeEach(() => {
  update.mockClear();
  eventTypes = {
    100: { ...base, id: 100, userId: ATTACKER, teamId: null },
    200: { ...base, id: 200, userId: null, teamId: 1 },
    300: { ...base, id: 300, userId: null, teamId: 5, hosts: [{ userId: 15, scheduleId: null }] },
  };
});

describe("event type update: team, parent and profile cannot be reassigned (A-1)", () => {
  it("refuses to move a personal event type into a team with that team's members as hosts", async () => {
    await expect(
      call(ATTACKER, {
        id: 100,
        teamId: 1,
        schedulingType: "COLLECTIVE",
        hosts: [{ userId: 9, isFixed: true }],
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a foreign parentId and a foreign profileId", async () => {
    await expect(call(ATTACKER, { id: 100, parentId: 200 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(call(ATTACKER, { id: 100, profileId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("never writes teamId, parentId, profileId or timestamps, even when they repeat stored values", async () => {
    eventTypes[200].profileId = 7;
    await call(9, {
      id: 200,
      title: "renamed",
      teamId: 1,
      parentId: null,
      profileId: 7,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(written()).toMatchObject({ title: "renamed" });
    for (const key of ["teamId", "parentId", "profileId", "createdAt", "updatedAt"]) {
      expect(written()).not.toHaveProperty(key);
    }
  });

  it("ignores hosts on a personal event type as before", async () => {
    await call(ATTACKER, { id: 100, hosts: [{ userId: 4 }] });
    expect(written()).not.toHaveProperty("hosts");
  });
});

describe("event type update: hosts, users and children must be accepted members (A-1, A-7)", () => {
  it("lets a team admin assign accepted team members as hosts", async () => {
    await call(9, { id: 200, schedulingType: "ROUND_ROBIN", hosts: [{ userId: 9 }] });
    expect(written().hosts).toMatchObject({ create: [{ userId: 9 }] });
  });

  it("refuses a host who is not a member of the team", async () => {
    await expect(call(9, { id: 200, hosts: [{ userId: 4 }] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses an outsider as host of a team inside an organization", async () => {
    await expect(call(15, { id: 300, hosts: [{ userId: 15 }, { userId: 4 }] })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a host whose invitation to the team is not accepted", async () => {
    await expect(call(15, { id: 300, hosts: [{ userId: 31 }] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lets members of the team and of its organization be hosts of a team in an organization", async () => {
    await call(15, { id: 300, hosts: [{ userId: 15 }, { userId: 18 }, { userId: 30 }] });
    expect(written().hosts).toMatchObject({ create: [{ userId: 18 }, { userId: 30 }] });
  });

  it("refuses users outside the team, and other users on a personal event type", async () => {
    await expect(call(9, { id: 200, users: [4] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(call(ATTACKER, { id: 100, users: [4] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("accepts the caller as user of a personal event type and team members on a team one", async () => {
    await call(ATTACKER, { id: 100, users: [ATTACKER] });
    await call(9, { id: 200, users: [9] });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("refuses children owned by non-members and accepts team members", async () => {
    const child = (id: number) => ({
      owner: { id, name: "n", email: "e", eventTypeSlugs: [] },
      hidden: false,
    });
    await expect(call(9, { id: 200, children: [child(4)] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(call(ATTACKER, { id: 100, children: [child(9)] })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(update).not.toHaveBeenCalled();
    await call(9, { id: 200, schedulingType: "MANAGED", children: [child(9)] });
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe("event type update: schedules (A-8)", () => {
  it.each([
    ["scheduleId", { scheduleId: 2 }],
    ["instantMeetingScheduleId", { instantMeetingScheduleId: 2 }],
    ["instantMeetingSchedule", { instantMeetingSchedule: 2 }],
  ])("refuses another user's schedule as %s", async (_name, fields) => {
    await expect(call(ATTACKER, { id: 100, ...fields })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a schedule id that does not exist", async () => {
    await expect(call(ATTACKER, { id: 100, scheduleId: 999 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("accepts the caller's own schedule in all three fields", async () => {
    await call(ATTACKER, { id: 100, scheduleId: 1, instantMeetingSchedule: 1 });
    expect(written()).toMatchObject({ scheduleId: 1, instantMeetingSchedule: { connect: { id: 1 } } });
  });

  it("accepts the schedule that is already attached and null", async () => {
    eventTypes[100].scheduleId = 2;
    await call(ATTACKER, { id: 100, scheduleId: 2 });
    await call(ATTACKER, { id: 100, scheduleId: null });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("accepts a team member's schedule on a team event type, but not an outsider's", async () => {
    await call(15, { id: 300, scheduleId: 5 });
    expect(update).toHaveBeenCalledTimes(1);
    await expect(call(15, { id: 300, scheduleId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires the schedule of a host to belong to that host", async () => {
    await expect(call(15, { id: 300, hosts: [{ userId: 18, scheduleId: 2 }] })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(update).not.toHaveBeenCalled();
    await call(15, { id: 300, hosts: [{ userId: 18, scheduleId: 5 }] });
    expect(written().hosts).toMatchObject({ create: [{ userId: 18, scheduleId: 5 }] });
  });
});

describe("event type update: app credentials in metadata (A-6, AS-14)", () => {
  const paid = (credentialId: unknown) => ({
    metadata: { apps: { "mock-payment-app": { enabled: true, price: 1500, currency: "usd", credentialId } } },
  });

  it("refuses another user's payment credential", async () => {
    await expect(call(ATTACKER, { id: 100, ...paid(11) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a team credential on a personal event type and a credential of another team", async () => {
    await expect(call(ATTACKER, { id: 100, ...paid(12) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(call(9, { id: 200, ...paid(14) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(call(ATTACKER, { id: 100, ...paid(999) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses a credential id that is not a number", async () => {
    await expect(call(ATTACKER, { id: 100, ...paid("11") })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("accepts the caller's own credential and app data without a credential id", async () => {
    await call(ATTACKER, { id: 100, ...paid(10) });
    await call(ATTACKER, { id: 100, ...paid(undefined) });
    expect(update).toHaveBeenCalledTimes(2);
    expect(written()).toMatchObject({ price: 1500, currency: "usd" });
  });

  it("accepts the credential of the event type's team and of the team's organization", async () => {
    await call(9, { id: 200, ...paid(12) });
    await call(15, { id: 300, ...paid(13) });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("accepts the credential that is already stored for the same app", async () => {
    eventTypes[200].metadata = { apps: { "mock-payment-app": { credentialId: 11 } } };
    await call(9, { id: 200, ...paid(11) });
    expect(update).toHaveBeenCalledTimes(1);
  });
});
