import { isHttpUrl, isRedirectUriWithSafeScheme } from "@calcom/lib/urlScheme";
import { z } from "zod";

export type TCreateClientInputSchemaInput = {
  name: string;
  purpose: string;
  redirectUri: string;
  logo?: string;
  websiteUrl?: string;
  enablePkce?: boolean;
};

export type TCreateClientInputSchema = {
  name: string;
  purpose: string;
  redirectUri: string;
  logo?: string;
  websiteUrl?: string;
  enablePkce: boolean;
};

export const ZCreateClientInputSchema: z.ZodType<
  TCreateClientInputSchema,
  TCreateClientInputSchemaInput
> = z.object({
  name: z.string(),
  purpose: z.string().min(1),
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
