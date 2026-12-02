import type { ZodObject } from "zod";
import { z } from "zod";

// biome-ignore lint/suspicious/noExplicitAny: the field schemas are only declared here, not their types
type ZodTypeAny = z.ZodType<any>;

export const UserFeaturesDtoSchema: ZodObject<{
  userId: ZodTypeAny;
  featureId: ZodTypeAny;
  enabled: ZodTypeAny;
  assignedBy: ZodTypeAny;
  updatedAt: ZodTypeAny;
}> = z.object({
  userId: z.number(),
  featureId: z.string(),
  enabled: z.boolean(),
  assignedBy: z.string(),
  updatedAt: z.coerce.date(),
});

export type UserFeaturesDto = z.infer<typeof UserFeaturesDtoSchema>;
