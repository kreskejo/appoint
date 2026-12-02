import { describe, expect, it } from "vitest";

import { isHttpUrl, isRedirectUriWithSafeScheme } from "./urlScheme";

describe("isHttpUrl", () => {
  it.each(["https://example.com/thanks", "http://localhost:3000/a?b=c#d", "HTTPS://EXAMPLE.COM"])(
    "accepts %s",
    (url) => {
      expect(isHttpUrl(url)).toBe(true);
    }
  );

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com",
    "myapp://callback",
    "//example.com",
    "/relative",
    "",
  ])("rejects %j", (url) => {
    expect(isHttpUrl(url)).toBe(false);
  });

  it("rejects values that are not strings", () => {
    expect(isHttpUrl(null)).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
    expect(isHttpUrl({ toString: () => "https://example.com" })).toBe(false);
  });
});

describe("isRedirectUriWithSafeScheme", () => {
  it.each(["https://example.com/callback", "http://127.0.0.1:8080/cb", "myapp://callback", "com.example.app:/oauth"])(
    "accepts %s",
    (url) => {
      expect(isRedirectUriWithSafeScheme(url)).toBe(true);
    }
  );

  it.each([
    "javascript:alert(1)",
    "java\tscript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,x",
    "vbscript:x",
    "blob:https://example.com/1",
    "file:///etc/passwd",
    "/relative",
    "not a url",
    "",
  ])("rejects %j", (url) => {
    expect(isRedirectUriWithSafeScheme(url)).toBe(false);
  });
});
