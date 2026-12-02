import { z } from "zod";

import { MAX_IS_AVAILABLE_SLOTS } from "./limits";

export const ZIsAvailableInputSchema = z.object({
  // The handler compares every slot with every reservation; keep the list bounded.
  slots: z
    .array(
      z.object({
        utcStartIso: z.string().max(64),
        utcEndIso: z.string().max(64),
      })
    )
    .max(MAX_IS_AVAILABLE_SLOTS),
  eventTypeId: z.number().int(),
});

export type TIsAvailableInputSchema = z.infer<typeof ZIsAvailableInputSchema>;

export const ZIsAvailableOutputSchema = z.object({
  slots: z.array(
    z.object({
      utcStartIso: z.string(),
      utcEndIso: z.string(),
      status: z.enum(["available", "reserved", "minBookNoticeViolation", "slotInPast"]),
      realStatus: z.enum(["available", "reserved", "minBookNoticeViolation", "slotInPast"]).optional(),
    })
  ),
});

export type TIsAvailableOutputSchema = z.infer<typeof ZIsAvailableOutputSchema>;
