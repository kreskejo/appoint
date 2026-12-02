import { isHttpUrl, isRedirectUriWithSafeScheme } from "@calcom/lib/urlScheme";
import { z } from "zod";

export const ZSubmitClientInputSchema = z.object({
  name: z.string().min(1, "Client name is required"),
  purpose: z.string().min(1, "Purpose is required"),
  redirectUri: z.string().refine(isRedirectUriWithSafeScheme, "Must be an absolute URL with a scheme that cannot run script"),
  logo: z
    .string()
    .optional()
    .transform((value) => (typeof value === "string" && value.trim() === "" ? undefined : value)),
  websiteUrl: z
    .union([z.literal(""), z.string().refine(isHttpUrl, "Must be an http or https URL")])
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
  enablePkce: z.boolean().optional().default(false),
});

export const ZSubmitClientOutputSchema = z.object({
  clientId: z.string(),
  name: z.string(),
  purpose: z.string().nullable(),
  clientSecret: z.string().optional(),
  redirectUri: z.string(),
  logo: z.string().nullable(),
  clientType: z.string(),
  status: z.string(),
  isPkceEnabled: z.boolean().optional(),
});

export type TSubmitClientInputSchema = z.infer<typeof ZSubmitClientInputSchema>;

