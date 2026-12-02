const path = require("node:path");
const i18n = require("../../i18n.json");
const { i18nDefaultVariables } = require("./brand");

/** @type {import("next-i18next").UserConfig} */
const config = {
  i18n: {
    defaultLocale: i18n.locale.source,
    locales: i18n.locale.targets.concat([i18n.locale.source]),
  },
  fallbackLng: {
    default: ["en"],
    zh: ["zh-CN"],
  },
  interpolation: { defaultVariables: i18nDefaultVariables },
  reloadOnPrerender: process.env.NODE_ENV !== "production",
  localePath: path.resolve(__dirname, "./locales"),
  // Without `ns`, next-i18next walks the locale directory recursively on every call to find the namespaces
  ns: ["common", "vital"],
};

module.exports = config;
