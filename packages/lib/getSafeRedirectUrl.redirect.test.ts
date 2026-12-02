import { describe, expect, it, vi } from "vitest";

vi.mock("./constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./constants")>()),
  WEBAPP_URL: "https://appoint.example.org",
  WEBSITE_URL: "https://appoint.example.org",
}));

import { getSafeRedirectUrl } from "./getSafeRedirectUrl";

describe("getSafeRedirectUrl", () => {
  it("keeps a redirect to the instance itself", () => {
    expect(getSafeRedirectUrl("https://appoint.example.org/bookings")).toBe(
      "https://appoint.example.org/bookings"
    );
  });

  it("does not redirect to a foreign origin", () => {
    expect(getSafeRedirectUrl("https://evil.example.com/x")).toBe("https://appoint.example.org/");
  });

  it("does not redirect to the Cal.com console", () => {
    expect(getSafeRedirectUrl("https://console.cal.com/x")).toBe("https://appoint.example.org/");
    expect(getSafeRedirectUrl("https://console.cal.dev/x")).toBe("https://appoint.example.org/");
  });
});
