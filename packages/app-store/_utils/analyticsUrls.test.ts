import { describe, expect, it } from "vitest";

import {
  getDisallowedAnalyticsIdFields,
  getDisallowedAnalyticsUrlFields,
  getOperatorAllowedAnalyticsOrigins,
  isAllowedAnalyticsUrl,
} from "./analyticsUrls";

describe("isAllowedAnalyticsUrl", () => {
  it("accepts the vendor's origin, whatever the path", () => {
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", "https://plausible.io/js/script.js", [])).toBe(true);
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", "https://plausible.io/js/other.js", [])).toBe(true);
    expect(isAllowedAnalyticsUrl("posthog", "API_HOST", "https://eu.i.posthog.com", [])).toBe(true);
  });

  it.each([
    "data:application/javascript,alert(1)",
    "javascript:alert(1)",
    "blob:https://plausible.io/0f0f",
    "file:///etc/passwd",
    "//plausible.io/js/script.js",
    "plausible.io/js/script.js",
    "",
    " ",
  ])("refuses %j", (value) => {
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", value, [])).toBe(false);
  });

  it("refuses another origin, also when it only looks like the vendor's", () => {
    for (const value of [
      "https://evil.example/script.js",
      "http://plausible.io/js/script.js",
      "https://plausible.io:8443/js/script.js",
      "https://plausible.io@evil.example/script.js",
      "https://user:pw@plausible.io/js/script.js",
      "https://plausible.io.evil.example/script.js",
      "https://evil.example/#https://plausible.io",
    ]) {
      expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", value, []), value).toBe(false);
    }
  });

  it("ignores tab and newline tricks in the scheme, as the browser would", () => {
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", "java\tscript:alert(1)", [])).toBe(false);
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", "da\nta:text/javascript,alert(1)", [])).toBe(false);
  });

  it("refuses values that are not strings", () => {
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", ["https://plausible.io"], [])).toBe(false);
    expect(isAllowedAnalyticsUrl("plausible", "PLAUSIBLE_URL", { toString: () => "https://plausible.io" }, [])).toBe(
      false
    );
  });

  it("accepts an origin the operator allowed, and only that origin", () => {
    const allowed = getOperatorAllowedAnalyticsOrigins("https://stats.example.org/ignored/path");

    expect(isAllowedAnalyticsUrl("matomo", "MATOMO_URL", "https://stats.example.org", allowed)).toBe(true);
    expect(isAllowedAnalyticsUrl("matomo", "MATOMO_URL", "https://stats.example.org/matomo", allowed)).toBe(true);
    expect(isAllowedAnalyticsUrl("matomo", "MATOMO_URL", "https://other.example.org", allowed)).toBe(false);
  });

  it("allows nothing for Matomo unless the operator names an origin", () => {
    expect(isAllowedAnalyticsUrl("matomo", "MATOMO_URL", "https://matomo.example.org", [])).toBe(false);
  });
});

describe("getOperatorAllowedAnalyticsOrigins", () => {
  it("reads a comma or whitespace separated list and keeps only http(s) origins", () => {
    expect(
      getOperatorAllowedAnalyticsOrigins(" https://a.example , http://b.example:8080\njavascript:alert(1) nonsense ")
    ).toEqual(["https://a.example", "http://b.example:8080"]);
  });

  it("is empty when nothing is set", () => {
    expect(getOperatorAllowedAnalyticsOrigins(undefined)).toEqual([]);
    expect(getOperatorAllowedAnalyticsOrigins("")).toEqual([]);
  });
});

describe("getDisallowedAnalyticsUrlFields", () => {
  it("names the fields that hold a value which is not allowed", () => {
    expect(
      getDisallowedAnalyticsUrlFields(
        "databuddy",
        { DATABUDDY_SCRIPT_URL: "https://evil.example/x.js", DATABUDDY_API_URL: "https://basket.databuddy.cc" },
        []
      )
    ).toEqual(["DATABUDDY_SCRIPT_URL"]);
  });

  it("treats empty fields as not set and ignores apps without URL fields", () => {
    expect(getDisallowedAnalyticsUrlFields("matomo", { MATOMO_URL: "", SITE_ID: "1" }, [])).toEqual([]);
    expect(getDisallowedAnalyticsUrlFields("matomo", { SITE_ID: "1" }, [])).toEqual([]);
    expect(getDisallowedAnalyticsUrlFields("gtm", { trackingId: "data:text/javascript,1" }, [])).toEqual([]);
    expect(getDisallowedAnalyticsUrlFields("plausible", null, [])).toEqual([]);
  });
});

describe("getDisallowedAnalyticsIdFields", () => {
  it("accepts Google tag ids for GA4, in the current and the legacy field", () => {
    for (const id of ["G-ABC123DEF4", " G-ABC123DEF4 ", "GT-ABC123", "AW-123456789", "UA-12345-6", "DC-1234567"]) {
      expect(getDisallowedAnalyticsIdFields("ga4", { trackingId: id })).toEqual([]);
      expect(getDisallowedAnalyticsIdFields("ga4", { TRACKING_ID: id })).toEqual([]);
    }
    expect(getDisallowedAnalyticsIdFields("ga4", { trackingId: "" })).toEqual([]);
    expect(getDisallowedAnalyticsIdFields("ga4", {})).toEqual([]);
  });

  it("refuses a tag manager container id and anything else for GA4", () => {
    expect(getDisallowedAnalyticsIdFields("ga4", { trackingId: "GTM-ATTACKR" })).toEqual(["trackingId"]);
    expect(getDisallowedAnalyticsIdFields("ga4", { TRACKING_ID: "gtm-attackr" })).toEqual(["TRACKING_ID"]);
    expect(getDisallowedAnalyticsIdFields("ga4", { trackingId: "G-1&id=GTM-X" })).toEqual(["trackingId"]);
    expect(getDisallowedAnalyticsIdFields("ga4", { trackingId: 5 })).toEqual(["trackingId"]);
  });

  it("leaves the tag manager app itself alone", () => {
    expect(getDisallowedAnalyticsIdFields("gtm", { trackingId: "GTM-ABC" })).toEqual([]);
  });
});
