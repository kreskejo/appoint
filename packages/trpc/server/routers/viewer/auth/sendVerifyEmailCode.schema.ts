import { z } from "zod";

export type TSendVerifyEmailCodeSchema = {
  email: string;
  username?: string;
  language: string;
  isVerifyingEmail?: boolean;
  eventTypeId?: number;
};

export const ZSendVerifyEmailCodeSchema: z.ZodType<TSendVerifyEmailCodeSchema, TSendVerifyEmailCodeSchema> = z.object({
  email: z.string().min(1).max(320),
  // Bounded here; the mail template decides whether a name is printed at all
  username: z.string().max(200).optional(),
  language: z.string().max(35),
  isVerifyingEmail: z.boolean().optional(),
  eventTypeId: z.number().optional(),
});
