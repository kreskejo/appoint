/**
 * Zoho runs one data centre per region and names the region in the `location` parameter of the OAuth
 * callback. The value becomes part of the host the instance's client secret and the user's tokens are
 * sent to, so it is mapped through a fixed list and never used as given.
 */
const ZOHO_DOMAIN_SUFFIX_BY_LOCATION: Record<string, string> = {
  us: "com",
  com: "com",
  eu: "eu",
  in: "in",
  au: "com.au",
  "com.au": "com.au",
  jp: "jp",
  cn: "com.cn",
  "com.cn": "com.cn",
  sa: "sa",
};

/** Domain suffix ("com", "eu", "com.au", ...) for a Zoho location, or null when it is not a Zoho region. */
export function getZohoDomainSuffix(location: string | null | undefined): string | null {
  if (!location) return "com";
  return ZOHO_DOMAIN_SUFFIX_BY_LOCATION[String(location).toLowerCase()] ?? null;
}

/** Same for a suffix read from a stored credential: throws instead of contacting an unknown host. */
export function assertZohoDomainSuffix(location: string | null | undefined): string {
  const suffix = getZohoDomainSuffix(location);
  if (!suffix) throw new Error("Unknown Zoho server location");
  return suffix;
}
