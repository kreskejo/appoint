import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, update } = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@calcom/prisma", () => ({ prisma: { booking: { findUnique, update } } }));

import { MAX_RATING_COMMENT_LENGTH, submitRatingHandler } from "./submitRating.handler";

const hours = (n: number) => new Date(Date.now() + n * 60 * 60 * 1000);

describe("submitRatingHandler (trpc-authz-b F7)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("stores the rating of a confirmed meeting that has started", async () => {
    findUnique.mockResolvedValue({ status: "ACCEPTED", startTime: hours(-2) });
    await submitRatingHandler({ input: { bookingUid: "uid", rating: 5, comment: "great" } });
    expect(update).toHaveBeenCalledWith({
      where: { uid: "uid" },
      data: { rating: 5, ratingFeedback: "great" },
    });
  });

  it.each([
    ["a meeting three weeks ahead", { status: "ACCEPTED", startTime: hours(21 * 24) }],
    ["a cancelled booking", { status: "CANCELLED", startTime: hours(-2) }],
    ["a pending booking", { status: "PENDING", startTime: hours(-2) }],
  ])("refuses to rate %s", async (_label, booking) => {
    findUnique.mockResolvedValue(booking);
    await expect(
      submitRatingHandler({ input: { bookingUid: "uid", rating: 1, comment: "never showed up" } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(update).not.toHaveBeenCalled();
  });

  it("refuses an oversized comment and an unknown booking", async () => {
    await expect(
      submitRatingHandler({
        input: { bookingUid: "uid", rating: 1, comment: "x".repeat(MAX_RATING_COMMENT_LENGTH + 1) },
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    findUnique.mockResolvedValue(null);
    await expect(submitRatingHandler({ input: { bookingUid: "nope", rating: 1 } })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(update).not.toHaveBeenCalled();
  });
});
