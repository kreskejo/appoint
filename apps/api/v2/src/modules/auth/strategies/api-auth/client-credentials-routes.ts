/**
 * Where OAuth client credentials (`x-cal-client-id` + `x-cal-secret-key`) are accepted.
 *
 * A request authenticated this way runs as the user who owns the client's organization. On every route
 * that made the client secret a second password of that person: profile, e-mail address, schedules,
 * API keys, the client itself. The credentials are documented for the routes below and nowhere else,
 * so they are accepted there and refused everywhere else.
 */
const CLIENT_CREDENTIALS_ROUTES: { methods: readonly string[] | "*"; path: RegExp }[] = [
  // managed users and webhooks of the client the credentials belong to
  { methods: "*", path: /\/v2\/oauth-clients\/[^/]+\/(users|webhooks)(\/[^/]+)*\/?$/ },
  { methods: ["POST"], path: /\/v2\/oauth\/[^/]+\/refresh\/?$/ },
  { methods: ["POST"], path: /\/v2\/bookings\/?$/ },
  { methods: ["GET"], path: /\/v2\/bookings\/by-seat\/[^/]+\/?$/ },
  { methods: ["GET"], path: /\/v2\/bookings\/[^/]+\/?$/ },
  { methods: ["POST"], path: /\/v2\/bookings\/[^/]+\/(reschedule|cancel)\/?$/ },
  { methods: ["GET"], path: /\/v2\/event-types\/?$/ },
];

export const CLIENT_CREDENTIALS_NOT_ACCEPTED_MESSAGE =
  "OAuth client credentials ('x-cal-client-id' and 'x-cal-secret-key') are not accepted on this endpoint. Use an API key or a managed user access token.";

/**
 * @param routePath the path of the matched route (`request.route.path`, e.g. `/v2/bookings/:bookingUid`).
 * Matching the route instead of the URL keeps path tricks and rewrites out of the decision.
 */
export function isClientCredentialsRoute(method: string, routePath: string | undefined | null): boolean {
  if (typeof routePath !== "string" || !routePath) return false;
  const path = routePath.split("?")[0];
  const upperMethod = method.toUpperCase();
  return CLIENT_CREDENTIALS_ROUTES.some(
    (route) => (route.methods === "*" || route.methods.includes(upperMethod)) && route.path.test(path)
  );
}
