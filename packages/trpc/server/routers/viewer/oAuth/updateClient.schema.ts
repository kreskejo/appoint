import { isHttpUrl, isRedirectUriWithSafeScheme } from "@calcom/lib/urlScheme";
import { z } from "zod";

import { OAuthClientStatus } from "@calcom/prisma/enums";

export const ZUpdateClientInputSchema = z.object({
    clientId: z.string(),
    status: z.nativeEnum(OAuthClientStatus).optional(),
    rejectionReason: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    purpose: z.string().min(1).optional(),
    redirectUri: z.string().refine(isRedirectUriWithSafeScheme, "Must be an absolute URL with a scheme that cannot run script").optional(),
    logo: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? null : value),
      z.string().nullable().optional()
    ),
    websiteUrl: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? null : value),
      z.string().refine(isHttpUrl, "Must be an http or https URL").nullable().optional()
    ),
}).superRefine((val, ctx) => {
    if (val.status === OAuthClientStatus.REJECTED && !val.rejectionReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message: "Rejection reason is required",
      });
    }
  });

export type TUpdateClientInputSchema = z.infer<typeof ZUpdateClientInputSchema>;
