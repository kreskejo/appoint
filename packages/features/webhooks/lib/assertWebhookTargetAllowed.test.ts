import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.fn();
vi.mock("node:dns/promises", () => ({ default: { lookup: (...args: unknown[]) => lookup(...args) } }));
vi.mock("@calcom/lib/constants", () => ({ IS_SELF_HOSTED: true, IS_PRODUCTION: true }));

import { assertWebhookTargetAllowed } from "./assertWebhookTargetAllowed";

describe("assertWebhookTargetAllowed", () => {
  beforeEach(() => {
    lookup.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses a host name that resolves to a private address", async () => {
    lookup.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    await expect(assertWebhookTargetAllowed("https://hooks.example.com/in")).rejects.toThrow("not allowed");
  });

  it("refuses a loopback address", async () => {
    await expect(assertWebhookTargetAllowed("http://127.0.0.1:6379/")).rejects.toThrow("not allowed");
  });

  it("accepts a host name that resolves to a public address", async () => {
    lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(assertWebhookTargetAllowed("https://hooks.example.com/in")).resolves.toBeUndefined();
  });

  it("accepts a private address when the operator allows private networks", async () => {
    vi.stubEnv("SSRF_ALLOW_PRIVATE_NETWORKS", "true");
    await expect(assertWebhookTargetAllowed("http://10.0.0.5/in")).resolves.toBeUndefined();
  });
});
