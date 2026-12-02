import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcSessionUser } from "../../../types";
import { userHandler } from "./user.handler";
import type { TUserInputSchema } from "./user.schema";

const { findUsersForAvailabilityCheckMock, getUserAvailabilityMock, membershipFindFirstMock } = vi.hoisted(
  () => ({
    findUsersForAvailabilityCheckMock: vi.fn(),
    getUserAvailabilityMock: vi.fn(),
    membershipFindFirstMock: vi.fn(),
  })
);

vi.mock("@calcom/prisma", () => ({
  prisma: { membership: { findFirst: membershipFindFirstMock } },
}));

vi.mock("@calcom/features/availability/lib/findUsersForAvailabilityCheck", () => ({
  findUsersForAvailabilityCheck: findUsersForAvailabilityCheckMock,
}));
vi.mock("@calcom/features/di/containers/GetUserAvailability", () => ({
  getUserAvailabilityService: () => ({
    getUserAvailabilityIncludingBusyTimesFromLimits: getUserAvailabilityMock,
  }),
}));

const input = { username: "pro" } as TUserInputSchema;
const ctx = { user: { id: 1 } as NonNullable<TrpcSessionUser> };

describe("availability.user handler", () => {
  beforeEach(() => {
    findUsersForAvailabilityCheckMock.mockReset();
    getUserAvailabilityMock.mockReset();
    membershipFindFirstMock.mockReset();
    getUserAvailabilityMock.mockResolvedValue({
      busy: [
        {
          start: "2026-12-15T10:00:00.000Z",
          end: "2026-12-15T10:30:00.000Z",
          title: "30min between Pro Example and Final Check",
          source: "eventType-3-booking-35",
        },
      ],
      timeZone: "Europe/London",
      dateRanges: [],
      oooExcludedDateRanges: [],
      workingHours: [],
      dateOverrides: [],
      currentSeats: [{ uid: "booking-uid", startTime: new Date(), _count: { attendees: 1 } }],
      datesOutOfOffice: { "2026-12-16": { reason: "Sick leave", notes: "private note" } },
    });
  });

  it("includes calendar event titles when the user looks at their own availability", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue({ id: 1 });

    await userHandler({ ctx, input });

    expect(getUserAvailabilityMock.mock.calls[0][0]).toMatchObject({ username: "pro", mode: "overlay" });
  });

  it("returns the owner's busy details unchanged", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue({ id: 1 });

    const result = await userHandler({ ctx, input: { ...input, withSource: true } });

    expect(membershipFindFirstMock).not.toHaveBeenCalled();
    expect(getUserAvailabilityMock.mock.calls[0][0]).toMatchObject({ withSource: true });
    expect(result.busy[0]).toMatchObject({
      title: "30min between Pro Example and Final Check",
      source: "eventType-3-booking-35",
    });
  });

  it("doesn't include calendar event titles of another user, even with the same username", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue({ id: 2 });
    membershipFindFirstMock.mockResolvedValue({ id: 10 });

    await userHandler({ ctx, input });

    expect(getUserAvailabilityMock.mock.calls[0][0]).not.toHaveProperty("mode");
  });

  it("refuses the availability of a user the caller shares no team with", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue({ id: 2 });
    membershipFindFirstMock.mockResolvedValue(null);

    await expect(userHandler({ ctx, input })).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(membershipFindFirstMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 1,
          accepted: true,
          team: { members: { some: { userId: 2, accepted: true } } },
        },
      })
    );
    expect(getUserAvailabilityMock).not.toHaveBeenCalled();
  });

  it("gives a team mate busy blocks only: no titles, ids, sources, seats or out-of-office details", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue({ id: 2 });
    membershipFindFirstMock.mockResolvedValue({ id: 10 });

    const result = await userHandler({ ctx, input: { ...input, withSource: true } });

    expect(getUserAvailabilityMock.mock.calls[0][0]).toMatchObject({ withSource: false });
    expect(result.busy).toEqual([{ start: "2026-12-15T10:00:00.000Z", end: "2026-12-15T10:30:00.000Z" }]);
    expect(result.currentSeats).toEqual([]);
    expect(result.datesOutOfOffice).toBeUndefined();
    expect(result.timeZone).toBe("Europe/London");
  });

  it("throws when the user doesn't exist", async () => {
    findUsersForAvailabilityCheckMock.mockResolvedValue(null);

    await expect(userHandler({ ctx, input })).rejects.toThrow("User not found");
  });
});
