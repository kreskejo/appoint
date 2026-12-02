import { z } from "zod";

export const ZGetHashedLinkInputSchema = z.object({
  linkId: z.string(),
});

