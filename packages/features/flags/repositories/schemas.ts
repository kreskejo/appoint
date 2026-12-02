import { z } from "zod";

const dateSchema: z.ZodCoercedDate = z.coerce.date();

export const teamFeaturesSchema = z.object({
  teamId: z.number(),
  featureId: z.string(),
  enabled: z.boolean(),
  assignedBy: z.string(),
  assignedAt: dateSchema,
  updatedAt: dateSchema,
});

export const booleanSchema = z.boolean();
