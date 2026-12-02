// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({ eventType: { findUnique: vi.fn() } }));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

import { getPaymentCredentialWhere } from "./getPaymentCredentialWhere";

type Credential = { id: number; userId: number | null; teamId: number | null; adminOfTeams?: number[] };

// Evaluates the returned filter the way the database would, for the shapes the helper produces
const matches = (where: Record<string, any>, credential: Credential): boolean => {
  if (where.id !== undefined && where.id !== credential.id) return false;
  if (where.userId !== undefined && typeof where.userId === "number" && where.userId !== credential.userId)
    return false;
  if (!where.OR) return true;
  return where.OR.some((condition: Record<string, any>) => {
    if (condition.userId?.in)
      return credential.userId !== null && condition.userId.in.includes(credential.userId);
    if (condition.teamId?.in)
      return credential.teamId !== null && condition.teamId.in.includes(credential.teamId);
    if (condition.user?.teams?.some) {
      const { teamId, accepted, role } = condition.user.teams.some;
      expect(accepted).toBe(true);
      expect(role.in).toEqual(["ADMIN", "OWNER"]);
      return (credential.adminOfTeams ?? []).some((id) => teamId.in.includes(id));
    }
    return false;
  });
};

describe("payment credential of a booking (AS-14 / A-6, load side)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // event type 43005 of user 9161 (asatk), no team
    prismaMock.eventType.findUnique.mockResolvedValue({
      userId: 9161,
      teamId: null,
      team: null,
      parent: null,
    });
  });

  it("does not load another user's credential that the event type's app data points at", async () => {
    const where = await getPaymentCredentialWhere({
      credentialId: 443,
      organizerUserId: 9161,
      eventTypeId: 43005,
    });
    // credential 443 belongs to user 9162 (asvic)
    expect(matches(where, { id: 443, userId: 9162, teamId: null })).toBe(false);
    expect(matches(where, { id: 443, userId: 9162, teamId: null, adminOfTeams: [77] })).toBe(false);
    // the organizer's own credential with that id is loaded
    expect(matches(where, { id: 443, userId: 9161, teamId: null })).toBe(true);
    // and no other credential than the named one
    expect(matches(where, { id: 444, userId: 9161, teamId: null })).toBe(false);
  });

  it("loads credentials of the event type's team, its organization, the managed parent and of team admins", async () => {
    prismaMock.eventType.findUnique.mockResolvedValue({
      userId: null,
      teamId: 3,
      team: { parentId: 1 },
      parent: { userId: null, teamId: 5 },
    });
    const where = await getPaymentCredentialWhere({ credentialId: 10, organizerUserId: 20, eventTypeId: 7 });
    expect(matches(where, { id: 10, userId: null, teamId: 3 })).toBe(true);
    expect(matches(where, { id: 10, userId: null, teamId: 1 })).toBe(true);
    expect(matches(where, { id: 10, userId: null, teamId: 5 })).toBe(true);
    expect(matches(where, { id: 10, userId: 20, teamId: null })).toBe(true);
    expect(matches(where, { id: 10, userId: 30, teamId: null, adminOfTeams: [3] })).toBe(true);
    expect(matches(where, { id: 10, userId: 30, teamId: null })).toBe(false);
    expect(matches(where, { id: 10, userId: null, teamId: 99 })).toBe(false);
  });

  it("uses the organizer's credentials when the event type names none", async () => {
    await expect(getPaymentCredentialWhere({ organizerUserId: 20, eventTypeId: 7 })).resolves.toEqual({
      userId: 20,
    });
    expect(prismaMock.eventType.findUnique).not.toHaveBeenCalled();
  });
});
