import { isHttpUrl } from "@calcom/lib/urlScheme";
import { TRPCError } from "@trpc/server";

/**
 * The browser of whoever books, or leaves a video call, is sent to these URLs with `location.href`.
 * Anything but http(s) is refused, because a `javascript:` URL would run as script in that page.
 * Empty values clear the setting and are allowed.
 */
export function assertRedirectUrlsAreHttp(urls: Record<string, unknown>) {
  for (const [field, value] of Object.entries(urls)) {
    if (value === undefined || value === null || value === "") continue;
    if (!isHttpUrl(value)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: `${field} must be an http or https URL` });
    }
  }
}
