import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPublicEvent, toPublicUserMetadata } from "./getPublicEvent";

const { checkPermission } = vi.hoisted(() => ({ checkPermission: vi.fn() }));

vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    async enrichUsersWithTheirProfiles<T>(users: T[]) {
      return users.map((user) => ({ ...user, profile: { organization: null, organizationId: null } }));
    }
    async enrichUserWithItsProfile<T>({ user }: { user: T }) {
      return { ...user, profile: { organization: null, organizationId: null } };
    }
  },
}));

vi.mock("@calcom/features/permissions/services/PermissionCheckService", () => ({
  PermissionCheckService: class {
    checkPermission = checkPermission;
  },
}));

const privateMetadata = {
  emailChangeWaitingForVerification: "secret-private-address@victim-corp.example",
  stripeCustomerId: "cus_VICTIM",
  defaultConferencingApp: { appSlug: "zoom", appLink: "https://zoom.example/j/private" },
  sessionTimeout: 10,
  defaultBookerLayouts: { enabledLayouts: ["month_view"], defaultLayout: "month_view" },
};

const buildUser = (id: number, username: string) => ({
  id,
  avatarUrl: null,
  username,
  name: username,
  weekStart: "Sunday",
  brandColor: null,
  darkBrandColor: null,
  theme: null,
  metadata: privateMetadata,
  organization: null,
  defaultScheduleId: null,
});

const buildEvent = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  title: "Intro",
  description: null,
  slug: "intro",
  length: 30,
  locations: [],
  customInputs: [],
  metadata: {},
  bookingFields: [],
  recurringEvent: null,
  isInstantEvent: false,
  instantMeetingParameters: [],
  instantMeetingSchedule: null,
  schedule: { id: 1, timeZone: "UTC" },
  teamId: null,
  team: null,
  parent: null,
  hosts: [{ user: buildUser(2, "host") }],
  owner: buildUser(1, "victim"),
  ...overrides,
});

const buildPrisma = (event: ReturnType<typeof buildEvent>) =>
  ({
    eventType: { findFirst: vi.fn().mockResolvedValue(event) },
  }) as unknown as Parameters<typeof getPublicEvent>[4];

const privateValues = [
  "secret-private-address@victim-corp.example",
  "cus_VICTIM",
  "https://zoom.example/j/private",
];

describe("getPublicEvent — user metadata", () => {
  beforeEach(() => {
    checkPermission.mockReset();
  });

  it("returns only the booker layout preference of owner and hosts", async () => {
    const event = await getPublicEvent(
      "victim",
      "intro",
      false,
      null,
      buildPrisma(buildEvent()),
      false,
      undefined,
      true
    );

    expect(event).not.toBeNull();
    const serialized = JSON.stringify(event);
    for (const value of privateValues) {
      expect(serialized).not.toContain(value);
    }
    expect(serialized).not.toContain("emailChangeWaitingForVerification");
    expect(serialized).not.toContain("stripeCustomerId");
    expect(serialized).not.toContain("defaultConferencingApp");

    const publicMetadata = { defaultBookerLayouts: privateMetadata.defaultBookerLayouts };
    expect(event?.owner?.metadata).toEqual(publicMetadata);
    expect(event?.subsetOfHosts[0].user.metadata).toEqual(publicMetadata);
    expect(event?.hosts?.[0].user.metadata).toEqual(publicMetadata);
  });

  it("still derives the booker layouts of the profile from the user's preference", async () => {
    const event = await getPublicEvent("victim", "intro", false, null, buildPrisma(buildEvent()), false);

    expect(event?.profile.bookerLayouts).toEqual(privateMetadata.defaultBookerLayouts);
  });

  it("does not return the hosts of a private team to callers who may not see its members", async () => {
    const team = {
      parentId: null,
      metadata: {},
      brandColor: null,
      darkBrandColor: null,
      slug: "team",
      name: "Team",
      logoUrl: null,
      theme: null,
      hideTeamProfileLink: false,
      parent: null,
      isPrivate: true,
      organizationSettings: null,
    };
    const prisma = buildPrisma(buildEvent({ teamId: 5, team, owner: null }));

    const event = await getPublicEvent("team", "intro", true, null, prisma, false, undefined, true);

    expect(event?.subsetOfUsers).toEqual([]);
    expect(event?.subsetOfHosts).toEqual([]);
    expect(event?.hosts).toEqual([]);
  });
});

describe("toPublicUserMetadata", () => {
  it("drops everything for empty or malformed metadata", () => {
    expect(toPublicUserMetadata(null)).toEqual({});
    expect(toPublicUserMetadata({ stripeCustomerId: "cus_X" })).toEqual({});
    expect(toPublicUserMetadata("not-an-object")).toEqual({});
  });
});
