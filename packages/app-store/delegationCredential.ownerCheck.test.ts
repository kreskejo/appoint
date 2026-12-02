// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({ eventType: { findFirst: vi.fn() } }));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

const findCredential = vi.hoisted(() => vi.fn());
vi.mock("@calcom/features/credentials/repositories/CredentialRepository", () => ({
  CredentialRepository: { findCredentialForCalendarServiceById: findCredential },
}));

import { getDelegationCredentialOrFindRegularCredential } from "./delegationCredential";

const lookup = (booking?: { userId?: number | null; eventTypeId?: number | null }) =>
  getDelegationCredentialOrFindRegularCredential({
    id: { credentialId: 443, delegationCredentialId: null },
    delegationCredentials: [],
    booking,
  });

describe("credentials loaded by the id of a booking reference", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findCredential.mockResolvedValue({ id: 443, userId: 9162, teamId: null });
    prismaMock.eventType.findFirst.mockResolvedValue(null);
  });

  it("returns the credential of the booking's organizer", async () => {
    await expect(lookup({ userId: 9162, eventTypeId: 5 })).resolves.toMatchObject({ id: 443 });
    expect(prismaMock.eventType.findFirst).not.toHaveBeenCalled();
  });

  it("does not return another user's credential for a booking it has nothing to do with", async () => {
    await expect(lookup({ userId: 9161, eventTypeId: 5 })).resolves.toBeNull();
    await expect(lookup({ userId: 9161, eventTypeId: null })).resolves.toBeNull();
    await expect(lookup({ userId: null, eventTypeId: null })).resolves.toBeNull();
  });

  it("returns the credential of a host or team of the booking's event type", async () => {
    prismaMock.eventType.findFirst.mockResolvedValue({ id: 5 });
    await expect(lookup({ userId: 9161, eventTypeId: 5 })).resolves.toMatchObject({ id: 443 });
    const where = prismaMock.eventType.findFirst.mock.calls[0][0].where;
    expect(where.id).toBe(5);
    expect(where.OR).toEqual(
      expect.arrayContaining([{ userId: 9162 }, { hosts: { some: { userId: 9162 } } }])
    );

    findCredential.mockResolvedValue({ id: 444, userId: null, teamId: 3 });
    await lookup({ userId: 9161, eventTypeId: 5 });
    expect(prismaMock.eventType.findFirst.mock.calls[1][0].where.OR).toEqual([
      { teamId: 3 },
      { team: { parentId: 3 } },
    ]);
  });

  it("keeps the old behaviour for callers that do not name a booking", async () => {
    await expect(lookup()).resolves.toMatchObject({ id: 443 });
  });
});
