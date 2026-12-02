import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/constants", () => ({ WEBAPP_URL: "https://app.example.com" }));

const findFirst = vi.fn();
vi.mock("@calcom/prisma", () => ({
  default: { app: { findFirst: (...args: unknown[]) => findFirst(...args) } },
}));

import { assertAppIsEnabled, assertNoCrossSiteRequestForSession } from "./dispatchGuards";

const sameOrigin = { host: "app.example.com", origin: "https://app.example.com" };
const crossSiteForm = {
  host: "app.example.com",
  origin: "https://evil.test",
  "content-type": "application/x-www-form-urlencoded",
};

describe("assertNoCrossSiteRequestForSession", () => {
  it("refuses a cross-site form POST made with the user's session (wipemycalother/wipe, <app>/add)", () => {
    for (const apiEndpoint of ["wipe", "add", "projectMutation"]) {
      expect(() =>
        assertNoCrossSiteRequestForSession({
          req: { method: "POST", headers: crossSiteForm },
          apiEndpoint,
          hasSession: true,
        })
      ).toThrowError(expect.objectContaining({ statusCode: 403 }));
    }
  });

  it("refuses installing an app through a cross-site navigation (GET add)", () => {
    expect(() =>
      assertNoCrossSiteRequestForSession({
        req: { method: "GET", headers: { host: "app.example.com", "sec-fetch-site": "cross-site" } },
        apiEndpoint: "add",
        hasSession: true,
      })
    ).toThrowError(expect.objectContaining({ statusCode: 403 }));
  });

  it("keeps the app's own requests working", () => {
    expect(() =>
      assertNoCrossSiteRequestForSession({
        req: { method: "GET", headers: { host: "app.example.com", "sec-fetch-site": "same-origin" } },
        apiEndpoint: "add",
        hasSession: true,
      })
    ).not.toThrow();
    expect(() =>
      assertNoCrossSiteRequestForSession({
        req: { method: "POST", headers: sameOrigin },
        apiEndpoint: "add",
        hasSession: true,
      })
    ).not.toThrow();
  });

  it("keeps OAuth callbacks (cross-site GET with a session) and third-party calls without a session working", () => {
    expect(() =>
      assertNoCrossSiteRequestForSession({
        req: { method: "GET", headers: { host: "app.example.com", "sec-fetch-site": "cross-site" } },
        apiEndpoint: "callback",
        hasSession: true,
      })
    ).not.toThrow();
    expect(() =>
      assertNoCrossSiteRequestForSession({
        req: { method: "POST", headers: crossSiteForm },
        apiEndpoint: "webhook",
        hasSession: false,
      })
    ).not.toThrow();
  });
});

describe("assertAppIsEnabled", () => {
  beforeEach(() => findFirst.mockReset());

  it("answers 404 for an app that is disabled or not registered", async () => {
    findFirst.mockResolvedValueOnce({ enabled: false });
    await expect(assertAppIsEnabled({ appDirName: "intercom", apiEndpoint: "get" })).rejects.toMatchObject({
      statusCode: 404,
    });
    findFirst.mockResolvedValueOnce(null);
    await expect(assertAppIsEnabled({ appDirName: "zapier", apiEndpoint: "add" })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("lets an enabled app through, and webhooks of any app", async () => {
    findFirst.mockResolvedValueOnce({ enabled: true });
    await expect(
      assertAppIsEnabled({ appDirName: "zoomvideo", apiEndpoint: "add" })
    ).resolves.toBeUndefined();
    await expect(
      assertAppIsEnabled({ appDirName: "hitpay", apiEndpoint: "webhook" })
    ).resolves.toBeUndefined();
    expect(findFirst).toHaveBeenCalledTimes(1);
  });
});
