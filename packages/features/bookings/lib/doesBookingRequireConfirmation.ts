import type { z } from "zod";

import dayjs from "@calcom/dayjs";
import type { EventTypeMetaDataSchema } from "@calcom/prisma/zod-utils";

/**
 * Determines if a booking actually requires confirmation(considering requiresConfirmationThreshold)
 */
export const doesBookingRequireConfirmation = ({
  booking: { startTime, createdAt, eventType },
}: {
  booking: {
    startTime: Date;
    createdAt?: Date;
    eventType: {
      requiresConfirmation?: boolean;
      metadata: z.infer<typeof EventTypeMetaDataSchema>;
    } | null;
  };
}) => {
  let requiresConfirmation = eventType?.requiresConfirmation;
  const rcThreshold = eventType?.metadata?.requiresConfirmationThreshold;
  if (rcThreshold) {
    // The threshold means "booked with less than X notice". Measure the notice from when the booking
    // was made (fall back to now when createdAt is not provided) and keep the fraction, so a booking
    // with exactly the threshold notice, or a partial unit above it, is not wrongly flagged. Truncating
    // to a whole unit with `>` made everything between e.g. 2h00m and 2h59m read as 2 and require
    // confirmation even though the notice was above the 2-hour threshold.
    const bookedAt = createdAt ? dayjs(createdAt) : dayjs();
    const notice = dayjs(startTime).diff(bookedAt, rcThreshold.unit, true);

    if (notice >= rcThreshold.time) {
      requiresConfirmation = false;
    }
  }
  return requiresConfirmation;
};
