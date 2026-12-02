import { isOriginAllowed } from "@/lib/is-origin-allowed/is-origin-allowed";

const DEFAULT_WEB_APP_URL = "http://localhost:3000";

export type RedirectEnv = { WEB_APP_URL?: string; API_ALLOWED_REDIRECT_ORIGINS?: string };

const processEnv = (): RedirectEnv => process.env as unknown as RedirectEnv;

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

/**
 * Origins an OAuth callback may send the browser to: the web app, plus any origin listed in
 * API_ALLOWED_REDIRECT_ORIGINS (comma separated, `*` allowed as wildcard) for applications that
 * start these flows from their own site.
 */
export function getAllowedRedirectOrigins(env: RedirectEnv = processEnv()): string[] {
  const webApp = originOf(env.WEB_APP_URL) ?? originOf(DEFAULT_WEB_APP_URL);
  const extra = (env.API_ALLOWED_REDIRECT_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...(webApp ? [webApp] : []), ...extra];
}

/**
 * The OAuth callbacks take their return address from the `state` query parameter, which anyone can
 * write. Only an address on an allowed origin is used; everything else goes to the web app.
 */
export function safeCallbackRedirect(
  target: string | undefined | null,
  env: RedirectEnv = processEnv()
): string {
  const fallback = originOf(env.WEB_APP_URL) ?? DEFAULT_WEB_APP_URL;
  const origin = originOf(target);
  if (!target || !origin) return fallback;
  return isOriginAllowed(origin, getAllowedRedirectOrigins(env)) ? target : fallback;
}
