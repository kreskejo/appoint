import type { IncomingHttpHeaders } from "node:http";

/**
 * Address of the client for rate limiting.
 *
 * `cf-connecting-ip` is only meaningful behind Cloudflare, which overwrites it. Anywhere else the
 * client sets it freely and would get a fresh rate-limit bucket with every new value, so it is used
 * only when the operator says the API sits behind Cloudflare (API_TRUST_CF_CONNECTING_IP=true).
 * Otherwise the address comes from the connection, or from the proxy headers express is told to
 * trust through API_TRUST_PROXY.
 */
export function resolveClientAddress(args: {
  headers: IncomingHttpHeaders | undefined;
  ip: string | undefined;
  trustCloudflareHeader: boolean;
}): string | undefined {
  if (args.trustCloudflareHeader) {
    const header = args.headers?.["cf-connecting-ip"];
    const value = Array.isArray(header) ? header[0] : header;
    if (value) return value;
  }
  return args.ip;
}

export type ThrottleTrackerSource =
  | { kind: "api_key"; value: string }
  | { kind: "access_token"; value: string }
  | { kind: "oauth_client"; value: string }
  | { kind: "ip"; value: string }
  | { kind: "unknown" };

/**
 * Chooses what a request is rate limited by.
 *
 * Credentials make a good key on routes that check them: a made-up token is rejected right after.
 * On a route without any guard nothing checks the Authorization header or the client id, so a
 * caller could send a new value with every request and never reach a limit. Such routes are
 * limited by client address only.
 *
 * A client id on its own is no credential either: it is public (every page that embeds an atom shows
 * it) and the optional-auth routes accept a request that carries nothing else as anonymous. It is a
 * key only together with the client secret, which the auth guard then verifies or rejects.
 */
export function selectThrottleTracker(args: {
  routeChecksCredentials: boolean;
  bearer: string | undefined;
  bearerIsApiKey: boolean;
  oauthClientId: string | undefined;
  hasOAuthClientSecret: boolean;
  clientAddress: string | undefined;
}): ThrottleTrackerSource {
  if (args.routeChecksCredentials) {
    if (args.bearer) {
      return { kind: args.bearerIsApiKey ? "api_key" : "access_token", value: args.bearer };
    }
    if (args.oauthClientId && args.hasOAuthClientSecret) {
      return { kind: "oauth_client", value: args.oauthClientId };
    }
  }
  if (args.clientAddress) {
    return { kind: "ip", value: args.clientAddress };
  }
  return { kind: "unknown" };
}

/**
 * The counter an API key is rate limited on.
 *
 * A user can create any number of keys, so a counter per key is no limit at all: all keys of one user
 * (or one team) share a counter. A key that was given limits of its own keeps its own counter, because
 * those limits are meant for that key.
 */
export function selectApiKeyCounter(args: {
  tracker: string;
  userId: number;
  teamId: number | null;
  hasOwnRateLimits: boolean;
}): string {
  if (args.hasOwnRateLimits) return args.tracker;
  return args.teamId ? `api_key_owner_team_${args.teamId}` : `api_key_owner_user_${args.userId}`;
}
