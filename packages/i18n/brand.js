/**
 * Product name used in translations.
 *
 * Translation strings refer to the product as `{{productName}}`. Every i18next instance gets this
 * value as a default interpolation variable, so callers do not have to pass it. Change the name of
 * the product by setting NEXT_PUBLIC_APP_NAME; no translation file needs to be edited.
 */
const DEFAULT_PRODUCT_NAME = "Appoint";

const productName = process.env.NEXT_PUBLIC_APP_NAME || DEFAULT_PRODUCT_NAME;

/** Spread into the `interpolation` option of an i18next instance. */
const i18nDefaultVariables = { productName };

module.exports = { DEFAULT_PRODUCT_NAME, productName, i18nDefaultVariables };
