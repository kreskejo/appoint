import { getCookieAuthAllowedOrigins, isCookieRequestOriginAllowed } from "@/lib/csrf/cookie-request-origin";

describe("isCookieRequestOriginAllowed", () => {
  const env = {
    WEB_APP_URL: "https://app.example.com/some/path",
    API_COOKIE_AUTH_ALLOWED_ORIGINS: "https://admin.example.com, not-a-url",
  };
  const check = (method: string, headers: Record<string, string>) =>
    isCookieRequestOriginAllowed({ method, headers }, env);

  it("lists the web app and the configured origins", () => {
    expect(getCookieAuthAllowedOrigins(env)).toEqual([
      "https://app.example.com",
      "https://admin.example.com",
    ]);
    expect(getCookieAuthAllowedOrigins({})).toEqual(["http://localhost:3000"]);
  });

  it("does not restrict safe methods", () => {
    expect(check("GET", { origin: "https://evil.example" })).toBe(true);
    expect(check("HEAD", { origin: "https://evil.example" })).toBe(true);
  });

  it("accepts state-changing requests from the web app and configured origins", () => {
    expect(check("POST", { origin: "https://app.example.com" })).toBe(true);
    expect(check("PATCH", { origin: "https://admin.example.com" })).toBe(true);
  });

  it("rejects state-changing requests from any other origin", () => {
    expect(check("POST", { origin: "https://evil.example" })).toBe(false);
    expect(check("DELETE", { origin: "https://app.example.com.evil.example" })).toBe(false);
    expect(check("POST", { origin: "null" })).toBe(false);
    expect(check("POST", { origin: "http://app.example.com" })).toBe(false);
  });

  it("falls back to Sec-Fetch-Site when there is no Origin header", () => {
    expect(check("POST", {})).toBe(true);
    expect(check("POST", { "sec-fetch-site": "same-origin" })).toBe(true);
    expect(check("POST", { "sec-fetch-site": "cross-site" })).toBe(false);
    expect(check("POST", { "sec-fetch-site": "same-site" })).toBe(false);
  });
});
