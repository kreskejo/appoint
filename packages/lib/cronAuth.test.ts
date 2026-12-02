import process from "node:process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isAuthorizedCronRequest } from "./cronAuth";

describe("isAuthorizedCronRequest", () => {
  const original = { key: process.env.CRON_API_KEY, secret: process.env.CRON_SECRET };

  beforeEach(() => {
    delete process.env.CRON_API_KEY;
    delete process.env.CRON_SECRET;
  });

  afterEach(() => {
    if (original.key === undefined) delete process.env.CRON_API_KEY;
    else process.env.CRON_API_KEY = original.key;
    if (original.secret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original.secret;
  });

  it("rejects 'Bearer undefined' when CRON_SECRET is not set", () => {
    expect(isAuthorizedCronRequest("Bearer undefined")).toBe(false);
  });

  it("rejects everything when nothing is configured", () => {
    for (const value of [null, undefined, "", "undefined", "null", "Bearer ", "Bearer null"]) {
      expect(isAuthorizedCronRequest(value)).toBe(false);
    }
  });

  it("rejects an empty CRON_SECRET or CRON_API_KEY", () => {
    process.env.CRON_SECRET = "";
    process.env.CRON_API_KEY = "";
    expect(isAuthorizedCronRequest("Bearer ")).toBe(false);
    expect(isAuthorizedCronRequest("")).toBe(false);
  });

  it("accepts the configured secret as a bearer token", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(isAuthorizedCronRequest("Bearer s3cret")).toBe(true);
    expect(isAuthorizedCronRequest("Bearer s3creT")).toBe(false);
    expect(isAuthorizedCronRequest("s3cret")).toBe(false);
  });

  it("accepts the configured api key", () => {
    process.env.CRON_API_KEY = "key-123";
    expect(isAuthorizedCronRequest("key-123")).toBe(true);
    expect(isAuthorizedCronRequest("key-1234")).toBe(false);
  });

  it("honours the apiKey and secret switches", () => {
    process.env.CRON_API_KEY = "key-123";
    process.env.CRON_SECRET = "s3cret";
    expect(isAuthorizedCronRequest("key-123", { apiKey: false })).toBe(false);
    expect(isAuthorizedCronRequest("Bearer s3cret", { apiKey: false })).toBe(true);
    expect(isAuthorizedCronRequest("Bearer s3cret", { secret: false })).toBe(false);
    expect(isAuthorizedCronRequest("key-123", { secret: false })).toBe(true);
  });
});
