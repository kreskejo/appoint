import { describe, expect, it } from "vitest";

import { getFramingHeaders, NO_FRAMING_SOURCES, SAME_ORIGIN_FRAMING_ONLY_SOURCES } from "./framingHeaders";

describe("framing headers", () => {
  it("forbids other sites to frame the signed-in area", () => {
    const headers = getFramingHeaders();
    for (const source of ["/settings/:path*", "/event-types/:path*", "/bookings/:path*", "/apps/:path*"]) {
      const rule = headers.find((entry) => entry.source === source);
      expect(rule?.headers).toContainEqual({ key: "X-Frame-Options", value: "SAMEORIGIN" });
      expect(rule?.headers).toContainEqual({
        key: "Content-Security-Policy",
        value: "frame-ancestors 'self'",
      });
    }
    expect(headers.find((entry) => entry.source === "/login")?.headers).toContainEqual({
      key: "X-Frame-Options",
      value: "DENY",
    });
  });

  it("leaves booking pages and embed assets frameable", () => {
    const sources = [...SAME_ORIGIN_FRAMING_ONLY_SOURCES, ...NO_FRAMING_SOURCES];
    // A catch-all or a pattern starting with a parameter would also match /[user]/[type] and its /embed variant
    for (const source of sources) {
      expect(source).toMatch(/^\/[a-z]/);
    }
    for (const prefix of [
      "/booking",
      "/d/",
      "/team",
      "/reschedule",
      "/payment",
      "/forms",
      "/router",
      "/video",
    ]) {
      expect(
        sources.some((source) => source === prefix || source.startsWith(`${prefix.replace(/\/$/, "")}/`))
      ).toBe(false);
    }
    expect(sources.filter((source) => source.startsWith("/embed"))).toEqual(["/embed/preview.html"]);
  });
});
