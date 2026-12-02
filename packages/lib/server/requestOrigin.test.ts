import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.example.com" }));

import { isCrossOriginBrowserRequest } from "./requestOrigin";

describe("isCrossOriginBrowserRequest", () => {
  it("accepts requests without Origin that are not marked cross-site", () => {
    expect(isCrossOriginBrowserRequest({})).toBe(false);
    expect(isCrossOriginBrowserRequest({ "sec-fetch-site": "same-origin" })).toBe(false);
    expect(isCrossOriginBrowserRequest({ "sec-fetch-site": "none" })).toBe(false);
  });

  it("accepts the web app origin and the host the request was addressed to", () => {
    expect(isCrossOriginBrowserRequest({ origin: "https://app.example.com", host: "internal:3000" })).toBe(
      false
    );
    expect(
      isCrossOriginBrowserRequest({ origin: "https://acme.example.com", host: "acme.example.com" })
    ).toBe(false);
    expect(
      isCrossOriginBrowserRequest({
        origin: "https://booking.customer.test",
        host: "web:3000",
        "x-forwarded-host": "booking.customer.test, proxy.internal",
      })
    ).toBe(false);
    expect(isCrossOriginBrowserRequest(new Headers({ origin: "https://app.example.com" }))).toBe(false);
  });

  it("flags foreign, look-alike, opaque and non-http origins", () => {
    for (const origin of [
      "https://evil.test",
      "https://app.example.com.evil.test",
      "https://evil-app.example.com",
      "https://app.example.com:8443",
      "null",
      "chrome-extension://abcdef",
    ]) {
      expect(isCrossOriginBrowserRequest({ origin, host: "app.example.com" })).toBe(true);
    }
  });

  it("flags a cross-site navigation that carries no Origin", () => {
    expect(isCrossOriginBrowserRequest({ "sec-fetch-site": "cross-site", host: "app.example.com" })).toBe(
      true
    );
  });
});
