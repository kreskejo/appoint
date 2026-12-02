import { prisma } from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { TRPCError } from "@trpc/server";

import type { TSubmitRatingInputSchema } from "./submitRating.schema";

type SubmitRatingOptions = {
  input: TSubmitRatingInputSchema;
};

export const MAX_RATING_COMMENT_LENGTH = 2000;

export const submitRatingHandler = async ({ input }: SubmitRatingOptions) => {
  const { bookingUid, rating, comment } = input;

  if (comment && comment.length > MAX_RATING_COMMENT_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `The comment must not be longer than ${MAX_RATING_COMMENT_LENGTH} characters`,
    });
  }

  // The procedure is public and keyed on the booking uid only, so it is limited to what the rating link in
  // the follow-up mail is for: a confirmed meeting that has begun.
  const booking = await prisma.booking.findUnique({
    where: { uid: bookingUid },
    select: { status: true, startTime: true },
  });
  if (!booking) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Booking not found" });
  }
  if (booking.status !== BookingStatus.ACCEPTED || new Date() < new Date(booking.startTime)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A meeting can only be rated once it has started",
    });
  }

  await prisma.booking.update({
    where: {
      uid: bookingUid,
    },
    data: {
      rating: rating,
      ratingFeedback: comment,
    },
  });
};

export default submitRatingHandler;
