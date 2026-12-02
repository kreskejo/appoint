import { describe, expect, it, vi } from "vitest";

vi.mock("./constants", () => ({
  WEBAPP_URL: "http://localhost:3000",
  WEBSITE_URL: "http://localhost:3000",
  EMBED_LIB_URL: "http://localhost:3000/embed/embed.js",
}));

import { isSafeUrlToLoadResourceFrom } from "./getSafeRedirectUrl";

describe("isSafeUrlToLoadResourceFrom on a local development instance", () => {
  it("accepts the instance's own localhost origin", () => {
    expect(isSafeUrlToLoadResourceFrom("http://localhost:3000/embed/embed.js")).toBe(true);
    expect(isSafeUrlToLoadResourceFrom("http://localhost:3000")).toBe(true);
  });

  it("refuses other loopback ports and spellings", () => {
    expect(isSafeUrlToLoadResourceFrom("http://localhost:1/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://127.0.0.1:9/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://127.0.0.1:3000/x.js")).toBe(false);
    expect(isSafeUrlToLoadResourceFrom("http://localhost.evil.example/x.js")).toBe(false);
  });
});
