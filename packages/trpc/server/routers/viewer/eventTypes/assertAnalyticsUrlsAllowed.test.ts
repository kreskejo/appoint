import { describe, expect, it } from "vitest";

import { assertAnalyticsUrlsAllowed } from "./assertAnalyticsUrlsAllowed";

describe("assertAnalyticsUrlsAllowed", () => {
  it("accepts a GA4 measurement id and the tag manager app's own container id", () => {
    expect(() =>
      assertAnalyticsUrlsAllowed({
        apps: {
          ga4: { enabled: true, trackingId: "G-ABC123" },
          gtm: { enabled: true, trackingId: "GTM-ABC" },
        },
      })
    ).not.toThrow();
  });

  it("refuses a tag manager container id in the GA4 app", () => {
    expect(() =>
      assertAnalyticsUrlsAllowed({ apps: { ga4: { enabled: true, trackingId: "GTM-ATTACKR" } } })
    ).toThrowError(expect.objectContaining({ code: "BAD_REQUEST" }));
    expect(() =>
      assertAnalyticsUrlsAllowed({ apps: { ga4: { enabled: true, TRACKING_ID: "GTM-ATTACKR" } } })
    ).toThrowError(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("still refuses a script address outside the allowed origins", () => {
    expect(() =>
      assertAnalyticsUrlsAllowed({
        apps: { plausible: { enabled: true, PLAUSIBLE_URL: "https://evil.test/x.js" } },
      })
    ).toThrowError(expect.objectContaining({ code: "BAD_REQUEST" }));
  });
});
