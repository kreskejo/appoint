/**
 * Analytics apps put a script on the public booking page. For some of them a field of the event type
 * decides where that script comes from. Whoever may edit an event type could point such a field at a
 * script of their own, which then runs in this application for every visitor of the booking page,
 * signed-in administrators included. These fields are therefore bound to known origins: the vendor's own
 * and the ones the operator of the instance allows.
 */
type UrlFields = Record<string, readonly string[]>;

/** App id -> field -> the vendor origins that are always allowed for it. */
export const ANALYTICS_URL_FIELDS: Record<string, UrlFields> = {
  plausible: { PLAUSIBLE_URL: ["https://plausible.io"] },
  umami: { SCRIPT_URL: ["https://cloud.umami.is"] },
  databuddy: {
    DATABUDDY_SCRIPT_URL: ["https://cdn.databuddy.cc"],
    DATABUDDY_API_URL: ["https://basket.databuddy.cc"],
  },
  // Matomo has no shared vendor host: every installation has its own, so the operator names it.
  matomo: { MATOMO_URL: [] },
  // posthog-js loads further scripts from the API host.
  posthog: { API_HOST: ["https://us.i.posthog.com", "https://eu.i.posthog.com", "https://app.posthog.com"] },
  insihts: { SCRIPT_URL: ["https://collector.insihts.com"] },
};

// Measurement ids (G-), Google tags (GT-), Ads (AW-), Floodlight (DC-) and the former Universal Analytics (UA-)
const GOOGLE_TAG_ID = /^(G|GT|AW|DC|UA)-[A-Z0-9-]{1,40}$/i;

/**
 * App id -> field -> the form its value must have. gtag.js is served for whatever id the address names, and
 * for a `GTM-` id that is a tag manager container: the script of whoever owns that container. The GA4 app
 * therefore takes Google tag ids only; containers belong to the tag manager app, which an operator can
 * leave disabled.
 */
export const ANALYTICS_ID_FIELDS: Record<string, Record<string, RegExp>> = {
  ga4: { TRACKING_ID: GOOGLE_TAG_ID, trackingId: GOOGLE_TAG_ID },
};

/**
 * The id fields of an app's data that hold a value of another form than the app takes. Empty values are
 * left out: they mean "not set".
 */
export function getDisallowedAnalyticsIdFields(
  appId: string,
  appData: Record<string, unknown> | null | undefined
): string[] {
  if (!appData) return [];

  return Object.entries(ANALYTICS_ID_FIELDS[appId] ?? {})
    .filter(([field, pattern]) => {
      const value = appData[field];
      if (value === undefined || value === null || value === "") return false;
      return typeof value !== "string" || !pattern.test(value.trim());
    })
    .map(([field]) => field);
}

const toOrigin = (value: string): string | null => {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
};

/**
 * Origins the operator allows in addition to the vendors' own, for self-hosted analytics. Comma or
 * whitespace separated, for example "https://stats.example.com https://matomo.example.com".
 */
export const getOperatorAllowedAnalyticsOrigins = (
  raw: string | undefined = process.env.NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS
): string[] =>
  (raw ?? "")
    .split(/[\s,]+/)
    .map((entry) => (entry ? toOrigin(entry) : null))
    .filter((origin): origin is string => origin !== null);

/**
 * Whether a value may be used for a URL field of an analytics app: an http(s) URL without credentials
 * whose origin is the vendor's or one the operator allows.
 */
export function isAllowedAnalyticsUrl(
  appId: string,
  field: string,
  value: unknown,
  operatorOrigins: string[] = getOperatorAllowedAnalyticsOrigins()
): boolean {
  if (typeof value !== "string") return false;

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;

  const vendorOrigins = ANALYTICS_URL_FIELDS[appId]?.[field] ?? [];
  return vendorOrigins.includes(url.origin) || operatorOrigins.includes(url.origin);
}

/**
 * The URL fields of an app's data that hold a value which is not allowed. Empty values are left out:
 * they mean "not set".
 */
export function getDisallowedAnalyticsUrlFields(
  appId: string,
  appData: Record<string, unknown> | null | undefined,
  operatorOrigins: string[] = getOperatorAllowedAnalyticsOrigins()
): string[] {
  if (!appData) return [];

  return Object.keys(ANALYTICS_URL_FIELDS[appId] ?? {}).filter((field) => {
    const value = appData[field];
    if (value === undefined || value === null || value === "") return false;
    return !isAllowedAnalyticsUrl(appId, field, value, operatorOrigins);
  });
}
