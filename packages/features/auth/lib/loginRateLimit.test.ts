import { beforeEach, describe, expect, it, vi } from "vitest";

import { HttpError } from "@calcom/lib/http-error";
import { localRateLimit, resetLocalRateLimit } from "@calcom/lib/rateLimit";

// The real in-memory limiter, without the "allow everything in test runs" switch of rateLimiter().
vi.mock("@calcom/lib/checkRateLimitAndThrowError", () => ({
  checkRateLimitAndThrowError: vi.fn(
    async ({ rateLimitingType, identifier }: { rateLimitingType?: "core" | "api"; identifier: string }) => {
      const response = localRateLimit({ rateLimitingType, identifier });
      if (!response.success) throw new HttpError({ statusCode: 429, message: "Rate limit exceeded." });
      return response;
    }
  ),
}));

import { checkLoginRateLimit } from "./loginRateLimit";

const from = (address: string) => ({ "x-forwarded-for": address });
const attempt = (email: string, address: string) => checkLoginRateLimit({ email, headers: from(address) });

describe("login rate limit", () => {
  beforeEach(() => {
    resetLocalRateLimit();
  });

  it("stops one client after ten attempts on an account", async () => {
    for (let i = 0; i < 10; i++) await attempt("victim@example.com", "203.0.113.5");

    await expect(attempt("victim@example.com", "203.0.113.5")).rejects.toMatchObject({ statusCode: 429 });
  });

  it("does not lock the owner out when somebody else exhausts their own attempts", async () => {
    // The attacker keeps hammering far beyond the limit.
    for (let i = 0; i < 100; i++) {
      await attempt("victim@example.com", "203.0.113.5").catch(() => undefined);
    }

    await expect(attempt("victim@example.com", "198.51.100.20")).resolves.toBeUndefined();
  });

  it("treats spelling variants of the address and spoofed forwarding entries as the same key", async () => {
    for (let i = 0; i < 10; i++) {
      await checkLoginRateLimit({
        email: i % 2 ? " Victim@Example.com" : "victim@example.com",
        headers: { "x-forwarded-for": `10.9.8.${i}, 203.0.113.5`, "cf-connecting-ip": `10.1.1.${i}` },
      });
    }

    await expect(attempt("victim@example.com", "203.0.113.5")).rejects.toMatchObject({ statusCode: 429 });
  });

  it("counts a whole IPv6 /64 as one client", async () => {
    for (let i = 0; i < 10; i++) await attempt("victim@example.com", `2001:db8:1:2::${i + 1}`);

    await expect(attempt("victim@example.com", "2001:db8:1:2:ffff::1")).rejects.toMatchObject({
      statusCode: 429,
    });
  });

  it("still bounds guessing that is spread over many clients", async () => {
    let accepted = 0;
    for (let i = 0; i < 60; i++) {
      await attempt("victim@example.com", `203.0.113.${i}`).then(
        () => accepted++,
        () => undefined
      );
    }

    expect(accepted).toBe(30);
  });

  it("keeps accounts apart", async () => {
    for (let i = 0; i < 10; i++) await attempt("victim@example.com", "203.0.113.5");

    await expect(attempt("other@example.com", "203.0.113.5")).resolves.toBeUndefined();
  });

  it("falls back to the per-account limit without a request", async () => {
    for (let i = 0; i < 10; i++) await checkLoginRateLimit({ email: "victim@example.com" });

    await expect(checkLoginRateLimit({ email: "victim@example.com" })).rejects.toMatchObject({
      statusCode: 429,
    });
  });
});
