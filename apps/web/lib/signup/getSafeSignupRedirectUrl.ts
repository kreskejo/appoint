import { getSafeRedirectUrl } from "@calcom/lib/getSafeRedirectUrl";

/**
 * Validates the `redirect` parameter of /signup (also kept in localStorage as `onBoardingRedirect` until
 * onboarding is done). Returns the normalized URL if it points to this instance and null otherwise.
 *
 * The origin is compared, not the beginning of the string: `https://app.example.com@evil.test/` and
 * `https://app.example.com.evil.test/` both start with the URL of the app.
 */
export function getSafeSignupRedirectUrl(value: unknown): string | null {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    if (url.username || url.password) {
      return null;
    }
    const href = url.toString();
    return getSafeRedirectUrl(href) === href ? href : null;
  } catch {
    return null;
  }
}
