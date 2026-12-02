import { type RedirectEnv, safeCallbackRedirect } from "@/lib/safe-redirect/safe-redirect";

describe("safeCallbackRedirect", () => {
  const env: RedirectEnv = { WEB_APP_URL: "https://appoint.example.org" };

  it("keeps a return address on the web app", () => {
    expect(safeCallbackRedirect("https://appoint.example.org/apps/installed?x=1", env)).toBe(
      "https://appoint.example.org/apps/installed?x=1"
    );
  });

  it("sends a foreign return address to the web app instead", () => {
    expect(safeCallbackRedirect("https://evil.example.com/phish", env)).toBe("https://appoint.example.org");
  });

  it("does not accept a look-alike host", () => {
    expect(safeCallbackRedirect("https://appoint.example.org.evil.example.com/", env)).toBe(
      "https://appoint.example.org"
    );
    expect(safeCallbackRedirect("https://appoint.example.org@evil.example.com/", env)).toBe(
      "https://appoint.example.org"
    );
  });

  it("does not accept other schemes, bare hosts or empty values", () => {
    for (const target of [
      "javascript:alert(1)",
      "//evil.example.com",
      "evil.example.com",
      "",
      undefined,
      null,
    ]) {
      expect(safeCallbackRedirect(target, env)).toBe("https://appoint.example.org");
    }
  });

  it("accepts an origin the operator listed", () => {
    const withExtra: RedirectEnv = {
      ...env,
      API_ALLOWED_REDIRECT_ORIGINS: "https://partner.example.net, https://*.apps.example.net",
    };
    expect(safeCallbackRedirect("https://partner.example.net/done", withExtra)).toBe(
      "https://partner.example.net/done"
    );
    expect(safeCallbackRedirect("https://a.apps.example.net/done", withExtra)).toBe(
      "https://a.apps.example.net/done"
    );
    expect(safeCallbackRedirect("https://other.example.net/done", withExtra)).toBe(
      "https://appoint.example.org"
    );
  });
});
