import { z } from "zod";

export const ChargerCardSchema = z.object({
  bookingId: z.number(),
});

