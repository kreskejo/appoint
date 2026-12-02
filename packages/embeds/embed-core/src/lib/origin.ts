/**
 * Origin helpers shared by embed.ts (runs on the embedding page), preview.ts and the iframe side.
 * This file must stay free of imports: it is bundled into the vanilla JS files served from /embed.
 */

/**
 * Returns the origin of an absolute http(s) URL and null for everything else (javascript:, data:, relative
 * URLs, garbage). URLs carrying credentials (`https://trusted@evil.example`) are refused as well, because
 * the part before the `@` is easily mistaken for the host.
 */
export function getHttpOrigin(urlString: unknown): string | null {
  if (typeof urlString !== "string" || !urlString) {
    return null;
  }
  try {
    const url = new URL(urlString);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    if (url.username || url.password) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * True if `urlString` is an http(s) URL whose origin (scheme, host and port) equals the origin of one of
 * `allowedUrls`. No suffix, prefix or "same registrable domain" matching: `evil.co.uk` and `victim.co.uk`
 * share their last two labels, and so do all tenants of a shared hosting domain.
 */
export function isSameOriginAsAny(urlString: unknown, allowedUrls: readonly unknown[]): boolean {
  const origin = getHttpOrigin(urlString);
  if (!origin) {
    return false;
  }
  return allowedUrls.some((allowedUrl) => getHttpOrigin(allowedUrl) === origin);
}

/**
 * Decides if a message that claims to come from the booking page iframe has an acceptable origin.
 * `expectedOrigin` is the origin the iframe was pointed to. The only tolerated difference is the server
 * upgrading http to https on the same host (default ports), which nobody but that host can answer for.
 */
export function isExpectedMessageOrigin({
  actualOrigin,
  expectedOrigin,
}: {
  actualOrigin: string;
  expectedOrigin: string | null;
}): boolean {
  if (!expectedOrigin || !actualOrigin) {
    return false;
  }
  if (actualOrigin === expectedOrigin) {
    return true;
  }
  try {
    const actual = new URL(actualOrigin);
    const expected = new URL(expectedOrigin);
    return (
      expected.protocol === "http:" &&
      actual.protocol === "https:" &&
      expected.port === "" &&
      actual.port === "" &&
      expected.hostname === actual.hostname
    );
  } catch {
    return false;
  }
}
