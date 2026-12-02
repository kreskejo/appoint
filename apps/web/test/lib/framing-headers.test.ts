import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { getFramingHeaders } from "../../framingHeaders";

/* eslint-disable @typescript-eslint/no-require-imports */
const { match } = require("next/dist/compiled/path-to-regexp");

/**
 * Audit findings M4 / CFG-05: only /auth/* and /signup forbade framing, so the signed-in area could be
 * shown in a frame on any site (clickjacking with the visitor's session on https deployments).
 * Next.js matches the `source` of a header rule with path-to-regexp; the same matcher is used here.
 */
function headersFor(pathname: string) {
  const headers: Record<string, string> = {};
  for (const rule of getFramingHeaders()) {
    if (match(rule.source)(pathname)) {
      for (const header of rule.headers) {
        headers[header.key] = header.value;
      }
    }
  }
  return headers;
}

describe("framing headers", () => {
  it.each([
    "/settings",
    "/settings/my-account/profile",
    "/settings/security/password",
    "/settings/developer/api-keys",
    "/settings/admin/users",
    "/event-types",
    "/event-types/42997",
    "/bookings/upcoming",
    "/availability",
    "/availability/12",
    "/availability/troubleshoot",
    "/apps",
    "/apps/installed/calendar",
    "/apps/stripe/setup",
    "/apps/installation/accounts",
    "/getting-started",
    "/getting-started/connected-calendar",
    "/onboarding/getting-started",
    "/onboarding/personal/profile",
    "/more",
    "/enterprise",
    "/maintenance",
    "/embed/preview.html",
  ])("%s may only be framed by the app itself", (pathname) => {
    expect(headersFor(pathname)).toEqual({
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    });
  });

  it("/login may not be framed at all", () => {
    expect(headersFor("/login")).toEqual({ "X-Frame-Options": "DENY" });
  });

  it.each([
    "/pro",
    "/pro/embed",
    "/pro/30min",
    "/pro/30min/embed",
    "/team/sales",
    "/team/sales/embed",
    "/team/sales/demo",
    "/team/sales/demo/embed",
    "/d/abc123/30min",
    "/d/abc123/30min/embed",
    "/booking/3gf8DYkJFrCyK2emh1i72K",
    "/booking/3gf8DYkJFrCyK2emh1i72K/embed",
    "/booking-successful/3gf8DYkJFrCyK2emh1i72K",
    "/booking/dry-run-successful",
    "/reschedule/3gf8DYkJFrCyK2emh1i72K",
    "/reschedule/3gf8DYkJFrCyK2emh1i72K/embed",
    "/payment/abc",
    "/forms/9a1b",
    "/forms/9a1b/embed",
    "/router",
    "/router/embed",
    "/embed/embed.js",
    "/embed.js",
    "/embed/preview.js",
    // Slugs that merely start like a protected route
    "/settings-team",
    "/bookings-demo/30min",
    "/apps-inc/intro/embed",
    "/more-time/15min",
    // On an organization domain "onboarding" can be a team or user
    "/onboarding",
    "/onboarding/embed",
    "/onboarding/30min",
    "/onboarding/30min/embed",
    "/",
  ])("%s stays frameable for embeds", (pathname) => {
    expect(headersFor(pathname)).toEqual({});
  });

  it("is part of the headers of next.config.ts", () => {
    const nextConfig = readFileSync(path.join(__dirname, "..", "..", "next.config.ts"), "utf8");
    expect(nextConfig).toContain('import { getFramingHeaders } from "./framingHeaders";');
    expect(nextConfig).toContain("...getFramingHeaders(),");
  });
});
