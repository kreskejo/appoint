import { describe, expect, it } from "vitest";

import { i18nInputSchema } from "./i18n.schema";

const i18nConfig = require("@calcom/i18n/next-i18next.config");

describe("i18nInputSchema", () => {
  it("accepts configured locales and maps regional variants onto them", () => {
    expect(i18nInputSchema.parse({ locale: "en", CalComVersion: "1" }).locale).toBe("en");
    expect(i18nInputSchema.parse({ locale: "de", CalComVersion: "1" }).locale).toBe("de");
    expect(i18nInputSchema.parse({ locale: "en-US", CalComVersion: "1" }).locale).toBe("en");
    expect(i18nInputSchema.parse({ locale: "zh-CN", CalComVersion: "1" }).locale).toBe("zh-CN");
  });

  it("refuses a locale that is not configured, in particular a path", () => {
    for (const locale of [
      "../../../../../../etc",
      "../../../usr/lib/python3",
      "en/../../..",
      "/etc",
      "en..",
    ]) {
      expect(i18nInputSchema.safeParse({ locale, CalComVersion: "1" }).success).toBe(false);
    }
  });

  it("never passes on a locale that is not configured", () => {
    expect(i18nInputSchema.parse({ locale: "xx", CalComVersion: "1" }).locale).toBe("en");
    expect(i18nInputSchema.parse({ locale: "node-modules", CalComVersion: "1" }).locale).toBe("en");
    expect(i18nConfig.i18n.locales).toContain(
      i18nInputSchema.parse({ locale: "tlh-Latn", CalComVersion: "1" }).locale
    );
  });
});

describe("next-i18next config", () => {
  it("names the namespaces, so next-i18next does not scan the locale directory", () => {
    expect(i18nConfig.ns).toEqual(["common", "vital"]);
  });
});
