import Script from "next/script";

import {
  ANALYTICS_URL_FIELDS,
  getDisallowedAnalyticsIdFields,
  getDisallowedAnalyticsUrlFields,
} from "@calcom/app-store/_utils/analyticsUrls";
import { getEventTypeAppData } from "@calcom/app-store/_utils/getEventTypeAppData";
import { appStoreMetadata } from "@calcom/app-store/bookerAppsMetaData";
import type { Tag } from "@calcom/app-store/types";
import { sdkActionManager } from "@calcom/lib/sdk-event";
import { isHttpUrl } from "@calcom/lib/urlScheme";
import type { AppMeta } from "@calcom/types/App";

import type { appDataSchemas } from "./apps.schemas.generated";

/**
 * Commercial ad networks that do NOT execute HIPAA Business Associate Agreements (BAAs).
 * Under HHS OCR Guidance (45 CFR § 164.502) and FTC enforcement (FTC v. BetterHelp / GoodRx),
 * mounting commercial ad trackers on sensitive healthcare routes transmits Protected Health Information (PHI).
 */
export const NON_BAA_AD_TRACKERS = ["metapixel"] as const;

const PushEventPrefix = "cal_analytics_app_";

const JS_STRING_LITERAL_ESCAPES: Record<string, string> = {
  "\\": "\\\\",
  "'": "\\'",
  '"': '\\"',
  "`": "\\`",
  "$": "\\$",
  "<": "\\x3C",
  ">": "\\x3E",
  "\r": "\\r",
  "\n": "\\n",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

/**
 * Escapes a value that is substituted into a JS string literal inside an inline <script>.
 * Quotes and backslashes keep the value inside its literal, `$` keeps it from starting an
 * interpolation when the literal is delimited by backticks, and `<`/`>` keep it from ending
 * the script element. A backslash before `$` is a no-op in every literal form, so values that
 * analytics apps legitimately hold (ids, hostnames, URLs, amounts) render unchanged.
 */
const escapeJsStringLiteral = (value: string) =>
  value.replace(/[\\'"`<>$\r\n\u2028\u2029]/g, (char) => JS_STRING_LITERAL_ESCAPES[char]);

// AnalyticApp has appData.tag always set
type AnalyticApp = Omit<AppMeta, "appData"> & {
  appData: Omit<NonNullable<AppMeta["appData"]>, "tag"> & {
    tag: NonNullable<NonNullable<AppMeta["appData"]>["tag"]>;
  };
};

const getPushEventScript = ({ tag, appId }: { tag: Tag; appId: string }) => {
  if (!tag.pushEventScript) {
    return tag.pushEventScript;
  }

  return {
    ...tag.pushEventScript,
    // In case of complex pushEvent implementations, we could think about exporting a pushEvent function from the analytics app maybe but for now this should suffice
    content: tag.pushEventScript?.content?.replace("$pushEvent", `${PushEventPrefix}_${appId}`),
  };
};

/**
 * Resolves enabled analytics apps for an event type while suppressing non-BAA commercial
 * ad trackers on HIPAA-protected bookings to prevent unauthorized PHI transmission.
 */
function getAnalyticsApps(eventType: Parameters<typeof getEventTypeAppData>[0]) {
  // "baa-for-hipaa" is not part of the generated app schemas, so the metadata is read untyped.
  const metadata = eventType?.metadata as
    | { apps?: Record<string, { enabled?: boolean } | undefined>; isHipaaProtected?: unknown }
    | null
    | undefined;
  const isHipaaProtected =
    Boolean(metadata?.apps?.["baa-for-hipaa"]?.enabled) || Boolean(metadata?.isHipaaProtected);

  return Object.entries(appStoreMetadata).reduce(
    (acc, entry) => {
      const [appId, app] = entry;

      // Suppress ad trackers without BAA on HIPAA-protected bookings to prevent unlawful PHI disclosure
      if (isHipaaProtected && (NON_BAA_AD_TRACKERS as readonly string[]).includes(appId)) {
        return acc;
      }

      const eventTypeAppData = getEventTypeAppData(eventType, appId as keyof typeof appDataSchemas);

      if (!eventTypeAppData || !app.appData?.tag) {
        return acc;
      }

      acc[appId] = {
        meta: app as AnalyticApp,
        eventTypeAppData: eventTypeAppData,
      };
      return acc;
    },
    {} as Record<
      string,
      {
        meta: AnalyticApp;
        eventTypeAppData: ReturnType<typeof getEventTypeAppData>;
      }
    >
  );
}

/**
 * Puts app data into a script template. The template is walked once: what was substituted is not looked at
 * again, so a value that contains a placeholder (its own or another one) stays as it is. Scanning the result
 * again let a value that names itself grow the string without end.
 */
export function substituteAppData(
  template: string,
  appData: Record<string, unknown>,
  escapeSubstitution: (value: string) => string = (value) => value
): string {
  // Only support UpperCase,_and numbers in template variables. This prevents accidental replacement of other strings.
  return template.replace(/\{([A-Z_\d]+)\}/g, (placeholder, variableName: string) => {
    // Keep it if no value is available. It can possibly not be a template variable that just matches the regex.
    if (!Object.hasOwn(appData, variableName) || !appData[variableName]) return placeholder;
    return escapeSubstitution(String(appData[variableName]));
  });
}

export function handleEvent(event: { detail: Record<string, unknown> & { type: string } }) {
  const { type: name, ...data } = event.detail;
  // Don't push internal events to analytics apps
  // They are meant for internal use like helping embed make some decisions
  if (name.startsWith("__")) {
    return false;
  }

  Object.entries(window).forEach(([prop, value]) => {
    if (!prop.startsWith(PushEventPrefix) || typeof value !== "function") {
      return;
    }
    // Find the pushEvent if defined by the analytics app
    const pushEvent = window[prop as keyof typeof window];

    pushEvent({
      name,
      data,
    });
  });

  // Events carry the booking with attendee data. They go to an opener of this application only: with "*" any
  // site that opened the booking page in a new window received them.
  if (window.opener) {
    window.opener.postMessage(
      {
        type: `CAL:${name}`,
        ...data,
      },
      window.location.origin
    );
  }
  return true;
}

export default function BookingPageTagManager({
  eventType,
}: {
  eventType: Parameters<typeof getEventTypeAppData>[0];
}) {
  const analyticsApps = getAnalyticsApps(eventType);
  return (
    <>
      {Object.entries(analyticsApps).map(([appId, { meta: app, eventTypeAppData }]) => {
        const tag = app.appData.tag;

        // Some apps let the event type decide where their script comes from. Such a field must name an
        // allowed origin, otherwise none of the app's scripts are put on the page.
        if (getDisallowedAnalyticsUrlFields(appId, eventTypeAppData as Record<string, unknown>).length > 0) {
          return null;
        }
        // An id of another kind than the app takes selects a script the app was never meant to load.
        if (getDisallowedAnalyticsIdFields(appId, eventTypeAppData as Record<string, unknown>).length > 0) {
          return null;
        }
        // The same holds when a template needs such a field and it has no value: the scripts would ask
        // for an address that still contains the placeholder.
        const templates = tag.scripts.map((script) => `${script.src ?? ""}${script.content ?? ""}`).join("");
        const needsUnsetUrlField = Object.keys(ANALYTICS_URL_FIELDS[appId] ?? {}).some(
          (field) => templates.includes(`{${field}}`) && !(eventTypeAppData as Record<string, unknown>)[field]
        );
        if (needsUnsetUrlField) {
          return null;
        }
        const parseValue = <T extends string | undefined>(
          val: T,
          escapeSubstitution: (value: string) => string = (value) => value
        ): T => {
          if (!val) {
            return val;
          }

          return substituteAppData(
            val,
            eventTypeAppData as Record<string, unknown>,
            escapeSubstitution
          ) as NonNullable<T>;
        };

        const pushEventScript = getPushEventScript({ tag, appId });
        return tag.scripts.concat(pushEventScript ? [pushEventScript] : []).map((script, index) => {
          const parsedAttributes: NonNullable<(typeof tag.scripts)[number]["attrs"]> = {};
          const attrs = script.attrs || {};
          Object.entries(attrs).forEach(([name, value]) => {
            if (typeof value === "string") {
              value = parseValue(value);
            }
            parsedAttributes[name] = value;
          });

          // Whatever the template and its values add up to, a script is only loaded from an http(s) URL.
          // This also drops a template whose variable has no value.
          const src = parseValue(script.src);
          if (src !== undefined && !isHttpUrl(src)) {
            return null;
          }

          return (
            // biome-ignore lint/security/noDangerouslySetInnerHtml: Analytics script injection
            <Script
              data-testid={`cal-analytics-app-${appId}`}
              src={src}
              id={`${appId}-${index}`}
              key={`${appId}-${index}`}
              // It is strictly not necessary to disable, but in a future update of react/no-danger this will error.
              // And we don't want it to error here anyways
              // eslint-disable-next-line react/no-danger
              dangerouslySetInnerHTML={{
                // The content is inline script source, so substituted values are escaped for the
                // JS string literals they land in. `src` and `attrs` are React props: React escapes
                // attribute values itself, and where a script may come from is checked above.
                __html: parseValue(script.content, escapeJsStringLiteral) || "",
              }}
              {...parsedAttributes}
              defer
            />
          );
        });
      })}
    </>
  );
}

if (typeof window !== "undefined") {
  // Attach listener outside React as it has to be attached only once per page load
  // Setup listener for all events to push to analytics apps
  sdkActionManager?.on("*", handleEvent);
}
