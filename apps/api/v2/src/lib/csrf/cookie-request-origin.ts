import type { IncomingHttpHeaders } from "node:http";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const DEFAULT_WEB_APP_URL = "http://localhost:3000";

export type CookieOriginEnv = { WEB_APP_URL?: string; API_COOKIE_AUTH_ALLOWED_ORIGINS?: string };

function originOf(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** The web app, plus the exact origins listed in API_COOKIE_AUTH_ALLOWED_ORIGINS (comma separated). */
export function getCookieAuthAllowedOrigins(
  env: CookieOriginEnv = process.env as unknown as CookieOriginEnv
): string[] {
  const webApp = originOf(env.WEB_APP_URL) ?? originOf(DEFAULT_WEB_APP_URL);
  const extra = (env.API_COOKIE_AUTH_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((entry) => originOf(entry.trim()))
    .filter((entry): entry is string => !!entry);
  return [...(webApp ? [webApp] : []), ...extra];
}

function header(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Whether a request that is authenticated by the web session cookie may change state.
 *
 * The browser attaches the session cookie to requests any site makes (it is SameSite=None on https),
 * so the cookie alone does not show that the web app sent the request. Browsers put an `Origin` header
 * on every cross-site request with a state-changing method, and on same-origin ones too; it has to be
 * the web app's. Requests without the header come from non-browser clients, which carry no ambient
 * cookie; for those `Sec-Fetch-Site`, when present, must not say cross-site.
 */
export function isCookieRequestOriginAllowed(
  args: { method: string; headers: IncomingHttpHeaders },
  env: CookieOriginEnv = process.env as unknown as CookieOriginEnv
): boolean {
  if (SAFE_METHODS.has(args.method.toUpperCase())) return true;

  const origin = header(args.headers, "origin");
  if (origin) {
    return getCookieAuthAllowedOrigins(env).includes(origin);
  }

  const fetchSite = header(args.headers, "sec-fetch-site");
  return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
}

export const COOKIE_REQUEST_ORIGIN_REJECTED_MESSAGE =
  "Cross-origin request rejected: requests authenticated by the web session cookie must come from the web app.";
