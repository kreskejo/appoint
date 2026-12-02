import type { ZodObject } from "zod";
import { z } from "zod";

// biome-ignore lint/suspicious/noExplicitAny: the field schemas are only declared here, not their types
type ZodTypeAny = z.ZodType<any>;

export const TeamFeaturesDtoSchema: ZodObject<{
  teamId: ZodTypeAny;
  featureId: ZodTypeAny;
  enabled: ZodTypeAny;
  assignedBy: ZodTypeAny;
  updatedAt: ZodTypeAny;
}> = z.object({
  teamId: z.number(),
  featureId: z.string(),
  enabled: z.boolean(),
  assignedBy: z.string(),
  updatedAt: z.coerce.date(),
});

export type TeamFeaturesDto = z.infer<typeof TeamFeaturesDtoSchema>;
