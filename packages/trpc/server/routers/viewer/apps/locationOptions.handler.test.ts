import type { TrpcSessionUser } from "@calcom/trpc/server/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { locationOptionsHandler } from "./locationOptions.handler";

const { membershipFindFirst, getLocationGroupedOptions } = vi.hoisted(() => ({
  membershipFindFirst: vi.fn(),
  getLocationGroupedOptions: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({
  prisma: { membership: { findFirst: membershipFindFirst } },
}));

vi.mock("@calcom/app-store/server", () => ({ getLocationGroupedOptions }));

vi.mock("@calcom/i18n/server", () => ({
  getTranslation: vi.fn().mockResolvedValue((key: string) => key),
}));

const ctx = { user: { id: 9153, locale: "en" } as NonNullable<TrpcSessionUser> };

describe("apps.locationOptions handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getLocationGroupedOptions.mockResolvedValue([
      { label: "In Person", options: [] },
      { label: "Conferencing", options: [{ value: "integrations:whereby_video", credentialId: 428 }] },
    ]);
  });

  it("refuses the conferencing options of a team the caller does not belong to", async () => {
    membershipFindFirst.mockResolvedValue(null);

    await expect(locationOptionsHandler({ ctx, input: { teamId: 1 } })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    expect(getLocationGroupedOptions).not.toHaveBeenCalled();
    const where = membershipFindFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 9153, accepted: true });
    expect(where.OR[0]).toEqual({ teamId: 1 });
  });

  it("returns the team's options to an accepted member", async () => {
    membershipFindFirst.mockResolvedValue({ id: 5 });

    const result = await locationOptionsHandler({ ctx, input: { teamId: 1 } });

    expect(getLocationGroupedOptions).toHaveBeenCalledWith({ teamId: 1 }, expect.anything());
    expect(result[0].label).toBe("Conferencing");
  });

  it("needs no membership lookup for the caller's own options", async () => {
    await locationOptionsHandler({ ctx, input: {} });

    expect(membershipFindFirst).not.toHaveBeenCalled();
    expect(getLocationGroupedOptions).toHaveBeenCalledWith({ userId: 9153 }, expect.anything());
  });
});
