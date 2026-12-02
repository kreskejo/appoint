import { lookup } from "bcp-47-match";
import { z } from "zod";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { i18n } = require("@calcom/i18n/next-i18next.config");

export const i18nInputSchema = z.object({
  locale: z
    .string()
    .min(2)
    .max(35)
    .regex(/^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/, { message: "Invalid locale" })
    // The locale becomes part of a file system path: only a configured one is ever passed on. A well-formed
    // language tag the instance has no translations for gets the default locale, as it did before.
    .transform((locale): string => lookup(i18n.locales, locale) || i18n.defaultLocale),
  CalComVersion: z.string(),
});

export type I18nInputSchema = z.infer<typeof i18nInputSchema>;
