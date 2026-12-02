import { beforeEach, describe, expect, it, vi } from "vitest";
import { bulkUpdateToDefaultAvailabilityHandler } from "./bulkUpdateDefaultAvailability.handler";

const { findFirst, updateMany } = vi.hoisted(() => ({ findFirst: vi.fn(), updateMany: vi.fn() }));

vi.mock("@calcom/prisma", () => ({
  prisma: { schedule: { findFirst }, eventType: { updateMany } },
}));

const call = (input: { eventTypeIds: number[]; selectedDefaultScheduleId?: number | null }) =>
  bulkUpdateToDefaultAvailabilityHandler({
    ctx: { user: { id: 6, defaultScheduleId: 1 } } as never,
    input,
  });

describe("bulkUpdateToDefaultAvailability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateMany.mockResolvedValue({ count: 1 });
    // Schedule 1 belongs to user 6, every other schedule to somebody else.
    findFirst.mockImplementation(async ({ where }: { where: { id: number; userId: number } }) =>
      where.id === 1 && where.userId === 6 ? { id: 1 } : null
    );
  });

  it("refuses to attach another user's schedule to the caller's event types", async () => {
    await expect(call({ eventTypeIds: [15], selectedDefaultScheduleId: 8449 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("attaches the caller's own schedule", async () => {
    await expect(call({ eventTypeIds: [15], selectedDefaultScheduleId: 1 })).resolves.toEqual({ count: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: [15] }, userId: 6 },
      data: { scheduleId: 1 },
    });
  });

  it("falls back to the caller's default schedule when none is named", async () => {
    await call({ eventTypeIds: [15] });
    expect(findFirst).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { scheduleId: 1 } }));
  });
});
