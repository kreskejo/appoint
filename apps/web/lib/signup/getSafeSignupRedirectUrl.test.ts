import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@calcom/lib/constants")>()),
  WEBAPP_URL: "https://app.example.com",
  WEBSITE_URL: "https://app.example.com",
}));

import { getSafeSignupRedirectUrl } from "./getSafeSignupRedirectUrl";

describe("getSafeSignupRedirectUrl", () => {
  it("keeps a redirect to the instance itself", () => {
    expect(getSafeSignupRedirectUrl("https://app.example.com/event-types?x=1#y")).toBe(
      "https://app.example.com/event-types?x=1#y"
    );
    expect(getSafeSignupRedirectUrl("https://app.example.com")).toBe("https://app.example.com/");
  });

  // Audit finding X4: these passed `value.startsWith(WEBAPP_URL)` and were used as the Location of a redirect
  it.each([
    "https://app.example.com@evil.test/phish",
    "https://app.example.com.evil.test/phish",
    "https://app.example.com:pw@evil.test/",
    "https://app.example.community/phish",
    "https://app.example.com:8443/phish",
    "http://app.example.com/phish",
    "https://evil.test/https://app.example.com",
    "https://user@app.example.com/",
  ])("refuses %s", (value) => {
    expect(getSafeSignupRedirectUrl(value)).toBeNull();
  });

  it.each([
    "javascript:alert(1)",
    "//evil.test/phish",
    "/\\evil.test",
    "/event-types",
    "https://",
    "",
    undefined,
    null,
    ["https://app.example.com/a", "https://evil.test"],
  ])("refuses %s, which is not an absolute http(s) URL", (value) => {
    expect(getSafeSignupRedirectUrl(value)).toBeNull();
  });
});
