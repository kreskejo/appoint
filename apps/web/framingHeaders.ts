/**
 * Response headers that forbid other sites to show pages of the signed-in area in a frame (clickjacking;
 * on https the session cookie is `SameSite=None`, so a framed page is rendered with the visitor's session).
 *
 * This is a deny-list on purpose: booking pages are meant to be embedded on third-party sites and must stay
 * frameable. That is everything not listed here, in particular `/[user]`, `/[user]/[type]`, `/team/...`,
 * `/d/...`, `/booking/...`, `/booking-successful/...`, `/reschedule/...`, `/payment/...`, `/forms/...`,
 * `/router`, their `/embed` variants, the organization sub-domain variants and the static files under
 * `/embed/` (except the preview page of the snippet generator).
 *
 * The sources are the routes of `app/(use-page-wrapper)` that need a session. `/auth/*` and `/signup`
 * already answer with `X-Frame-Options: DENY` in next.config.ts.
 */
export const SAME_ORIGIN_FRAMING_ONLY_SOURCES: string[] = [
  "/settings/:path*",
  "/event-types/:path*",
  "/bookings/:path*",
  "/availability/:path*",
  "/apps/:path*",
  "/getting-started/:path*",
  // Not all of /onboarding: on an organization domain "onboarding" may be the slug of a team or user
  "/onboarding/getting-started/:path*",
  "/onboarding/personal/:path*",
  "/more",
  "/enterprise",
  "/maintenance",
  // The snippet generator in the dashboard frames this page from the same origin; nobody else may.
  "/embed/preview.html",
];

/** `/login` is rewritten to `/auth/login`, which is only covered under its own path. */
export const NO_FRAMING_SOURCES: string[] = ["/login"];

const SAME_ORIGIN_FRAMING_ONLY_HEADERS = [
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'self'",
  },
];

const NO_FRAMING_HEADERS = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
];

export function getFramingHeaders(): { source: string; headers: { key: string; value: string }[] }[] {
  return [
    ...SAME_ORIGIN_FRAMING_ONLY_SOURCES.map((source) => ({
      source,
      headers: SAME_ORIGIN_FRAMING_ONLY_HEADERS,
    })),
    ...NO_FRAMING_SOURCES.map((source) => ({
      source,
      headers: NO_FRAMING_HEADERS,
    })),
  ];
}
