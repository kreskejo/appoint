/**
 * What a third-party OAuth access token may do.
 *
 * Users grant such a token one or both of two scopes, READ_BOOKING and READ_PROFILE. Both are read
 * scopes, so a token is good for GET requests on the matching resource and nothing else. Without
 * this check a token granted "read my profile" could change event types, webhooks or the account.
 */
const SCOPE_RESOURCES: Record<string, RegExp> = {
  READ_BOOKING: /^\/bookings(\/|$)/,
  READ_PROFILE: /^\/me(\/|$)/,
};

/** "/api/v2/bookings/abc?x=1" -> "/bookings/abc" */
function resourcePath(url: string): string {
  const path = url.split("?")[0].split("#")[0];
  return path.replace(/^\/api(?=\/)/, "").replace(/^\/v\d+(?=\/|$)/, "") || "/";
}

export function isRequestWithinThirdPartyScopes(args: {
  method: string;
  url: string;
  scopes: readonly string[] | undefined | null;
}): boolean {
  const method = args.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;

  const path = resourcePath(args.url);
  return (args.scopes ?? []).some((scope) => SCOPE_RESOURCES[scope]?.test(path) ?? false);
}
