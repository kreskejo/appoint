import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import { isSafeUrlToLoadResourceFrom } from "./getSafeRedirectUrl";

vi.mock("./constants", () => ({
  WEBAPP_URL: "https://app.cal.com",
  EMBED_LIB_URL: "https://embed.com",
}));

describe("isSafeUrlToLoadResourceFrom", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("should return true for URLs on the origin of WEBAPP_URL", () => {
    expect(isSafeUrlToLoadResourceFrom("https://app.cal.com/path")).toBe(true);
    expect(isSafeUrlToLoadResourceFrom("https://app.cal.com?query=1")).toBe(true);
  });

  it("should return true for URLs on the origin of EMBED_LIB_URL", () => {
    expect(isSafeUrlToLoadResourceFrom("https://embed.com/script.js")).toBe(true);
  });

  // These used to be accepted ("same TLD+1" and "localhost for development"). A script loaded from there
  // runs in the origin of the app, so only the configured origins themselves are safe.
  it("should return false for other hosts that share the last two labels", () => {
    expect(isSafeUrlToLoadResourceFrom("https://acme.cal.com/path")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://cal.com/path")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://test.embed.com/path")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://app.cal.com.evil.example/x.js")).toBe(false);
  });

  it("should return false for another scheme or port of a configured host", () => {
    expect(isSafeUrlToLoadResourceFrom("http://app.cal.com/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://app.cal.com:8443/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://embed.com/script.js")).toBe(false);
  });

  it("should return false for loopback URLs when the instance is not served from there", () => {
    expect(isSafeUrlToLoadResourceFrom("http://localhost:3000")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://127.0.0.1:3000")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://localhost:1/x.js")).toBe(false);
  });

  it("should return false for URLs that only carry a configured host in the credentials", () => {
    expect(isSafeUrlToLoadResourceFrom("https://app.cal.com@evil.example/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://user:pass@app.cal.com/x.js")).toBe(false);
  });

  it("should return false for different TLD+1", () => {
    expect(isSafeUrlToLoadResourceFrom("https://malicious1.com")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("https://malicious2.com")).toBe(false);
  });

  it("should return false for non-http/https protocols", () => {
    expect(isSafeUrlToLoadResourceFrom("ftp://example.com")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("javascript:alert(1)")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("data:text/html,<script>alert(1)</script>")).toBe(false);
  });

  it("should return false for invalid URLs", () => {
    expect(isSafeUrlToLoadResourceFrom("not-a-url")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://")).toBe(false);
  });
});
