import { WEBAPP_URL } from "@calcom/lib/constants";

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

function readHeader(headers: HeaderBag, name: string): string | undefined {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }
  const value = (headers as Record<string, string | string[] | undefined>)[name];
  return Array.isArray(value) ? value[0] : value;
}

function firstListValue(value: string | undefined): string | undefined {
  return value?.split(",")[0]?.trim().toLowerCase() || undefined;
}

function parseOrigin(origin: string): URL | null {
  try {
    const url = new URL(origin);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Tells whether a browser sent this request from a page of another origin.
 *
 * Production session cookies are SameSite=None (the booker embedded on other sites needs them), so the browser
 * attaches them to requests other sites make. A request counts as same-origin when its `Origin` is the origin of
 * the web app, or names the very host the request was addressed to (organization subdomains and custom domains
 * serve the app under their own host). A page cannot forge `Origin`, `Host` or `Sec-Fetch-Site`.
 *
 * Requests without `Origin` and without `Sec-Fetch-Site: cross-site` do not come from a cross-site page of a
 * current browser (server-to-server calls, curl, same-origin GET), so they are not flagged.
 */
export function isCrossOriginBrowserRequest(headers: HeaderBag): boolean {
  const origin = readHeader(headers, "origin");

  if (!origin) {
    return readHeader(headers, "sec-fetch-site")?.toLowerCase() === "cross-site";
  }

  const originUrl = parseOrigin(origin);
  // "null" (sandboxed frame, data: URL, redirect chain) and anything that is not http(s)
  if (!originUrl) return true;

  if (originUrl.origin === new URL(WEBAPP_URL).origin) return false;

  const requestHost =
    firstListValue(readHeader(headers, "x-forwarded-host")) ?? firstListValue(readHeader(headers, "host"));

  return !requestHost || originUrl.host.toLowerCase() !== requestHost;
}
