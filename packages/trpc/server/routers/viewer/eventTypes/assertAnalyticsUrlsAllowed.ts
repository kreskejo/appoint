import {
  ANALYTICS_ID_FIELDS,
  ANALYTICS_URL_FIELDS,
  getDisallowedAnalyticsIdFields,
  getDisallowedAnalyticsUrlFields,
} from "@calcom/app-store/_utils/analyticsUrls";
import { TRPCError } from "@trpc/server";

/**
 * Analytics apps load a script on the public booking page from an address held in the event type's
 * metadata. A value outside the allowed origins is refused when the event type is saved. The booking
 * page checks again when it renders, so a value that reached the database another way loads nothing.
 */
export function assertAnalyticsUrlsAllowed(metadata: unknown) {
  if (typeof metadata !== "object" || metadata === null) return;
  const apps = (metadata as { apps?: unknown }).apps;
  if (typeof apps !== "object" || apps === null) return;

  for (const appId of Object.keys(ANALYTICS_URL_FIELDS)) {
    const appData = (apps as Record<string, unknown>)[appId];
    if (typeof appData !== "object" || appData === null) continue;

    const [field] = getDisallowedAnalyticsUrlFields(appId, appData as Record<string, unknown>);
    if (field) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${appId}.${field} must be an http(s) URL of the provider or of an origin this instance allows`,
      });
    }
  }

  for (const appId of Object.keys(ANALYTICS_ID_FIELDS)) {
    const appData = (apps as Record<string, unknown>)[appId];
    if (typeof appData !== "object" || appData === null) continue;

    const [field] = getDisallowedAnalyticsIdFields(appId, appData as Record<string, unknown>);
    if (field) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${appId}.${field} is not an id this app accepts`,
      });
    }
  }
}
