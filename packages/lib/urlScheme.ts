/**
 * Checks for URLs that end up in `location.href`.
 *
 * `z.string().url()` and `new URL()` accept every scheme, including `javascript:`. Assigning such a
 * value to `location.href` runs it as script in the page that does the navigation. Parsing with
 * `new URL()` first matters: browsers ignore tabs and line breaks inside the scheme, so a check on
 * the raw string would miss `java\tscript:`.
 */

const SCRIPT_CAPABLE_PROTOCOLS = ["javascript:", "data:", "vbscript:", "blob:", "file:"];

function protocolOf(value: string): string | null {
  try {
    return new URL(value).protocol.toLowerCase();
  } catch {
    return null;
  }
}

/** True only for absolute http: and https: URLs. */
export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const protocol = protocolOf(value);
  return protocol === "http:" || protocol === "https:";
}

/**
 * True for absolute URLs whose scheme cannot run script. For OAuth redirect URIs, where native
 * apps legitimately register their own schemes such as `myapp://callback`.
 */
export function isRedirectUriWithSafeScheme(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const protocol = protocolOf(value);
  return protocol !== null && !SCRIPT_CAPABLE_PROTOCOLS.includes(protocol);
}
