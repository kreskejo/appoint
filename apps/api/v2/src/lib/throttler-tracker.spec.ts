import { resolveClientAddress, selectApiKeyCounter, selectThrottleTracker } from "@/lib/throttler-tracker";

describe("selectThrottleTracker", () => {
  it("limits a public route by client address even when the caller sends credentials", () => {
    const first = selectThrottleTracker({
      routeChecksCredentials: false,
      bearer: "made-up-1",
      bearerIsApiKey: false,
      oauthClientId: "made-up-client-1",
      hasOAuthClientSecret: false,
      clientAddress: "203.0.113.7",
    });
    const second = selectThrottleTracker({
      routeChecksCredentials: false,
      bearer: "made-up-2",
      bearerIsApiKey: false,
      oauthClientId: "made-up-client-2",
      hasOAuthClientSecret: false,
      clientAddress: "203.0.113.7",
    });
    expect(first).toEqual({ kind: "ip", value: "203.0.113.7" });
    expect(second).toEqual(first);
  });

  it("limits a guarded route by its credential", () => {
    expect(
      selectThrottleTracker({
        routeChecksCredentials: true,
        bearer: "cal_abc",
        bearerIsApiKey: true,
        oauthClientId: undefined,
        hasOAuthClientSecret: false,
        clientAddress: "203.0.113.7",
      })
    ).toEqual({ kind: "api_key", value: "cal_abc" });
    expect(
      selectThrottleTracker({
        routeChecksCredentials: true,
        bearer: undefined,
        bearerIsApiKey: false,
        oauthClientId: "client-1",
        hasOAuthClientSecret: true,
        clientAddress: "203.0.113.7",
      })
    ).toEqual({ kind: "oauth_client", value: "client-1" });
  });

  it("does not let a client id without the secret choose the bucket on a guarded route", () => {
    const tracker = (oauthClientId: string) =>
      selectThrottleTracker({
        routeChecksCredentials: true,
        bearer: undefined,
        bearerIsApiKey: false,
        oauthClientId,
        hasOAuthClientSecret: false,
        clientAddress: "203.0.113.7",
      });
    expect(tracker("made-up-client-1")).toEqual({ kind: "ip", value: "203.0.113.7" });
    expect(tracker("made-up-client-2")).toEqual(tracker("made-up-client-1"));
  });

  it("falls back to the client address on a guarded route without credentials", () => {
    expect(
      selectThrottleTracker({
        routeChecksCredentials: true,
        bearer: undefined,
        bearerIsApiKey: false,
        oauthClientId: undefined,
        hasOAuthClientSecret: false,
        clientAddress: "203.0.113.7",
      })
    ).toEqual({ kind: "ip", value: "203.0.113.7" });
  });
});

describe("resolveClientAddress", () => {
  it("ignores cf-connecting-ip unless the operator trusts it", () => {
    expect(
      resolveClientAddress({
        headers: { "cf-connecting-ip": "198.51.100.9" },
        ip: "203.0.113.7",
        trustCloudflareHeader: false,
      })
    ).toBe("203.0.113.7");
  });

  it("uses cf-connecting-ip behind Cloudflare", () => {
    expect(
      resolveClientAddress({
        headers: { "cf-connecting-ip": "198.51.100.9" },
        ip: "203.0.113.7",
        trustCloudflareHeader: true,
      })
    ).toBe("198.51.100.9");
  });
});

describe("selectApiKeyCounter", () => {
  it("counts all keys of one user together", () => {
    const first = selectApiKeyCounter({ tracker: "api_key_a", userId: 5, teamId: null, hasOwnRateLimits: false });
    const second = selectApiKeyCounter({ tracker: "api_key_b", userId: 5, teamId: null, hasOwnRateLimits: false });

    expect(first).toBe(second);
    expect(first).not.toBe(
      selectApiKeyCounter({ tracker: "api_key_c", userId: 6, teamId: null, hasOwnRateLimits: false })
    );
  });

  it("counts the keys of a team together, apart from the personal keys of the member who made them", () => {
    const teamKey = selectApiKeyCounter({ tracker: "api_key_a", userId: 5, teamId: 9, hasOwnRateLimits: false });

    expect(teamKey).toBe(
      selectApiKeyCounter({ tracker: "api_key_b", userId: 6, teamId: 9, hasOwnRateLimits: false })
    );
    expect(teamKey).not.toBe(
      selectApiKeyCounter({ tracker: "api_key_c", userId: 5, teamId: null, hasOwnRateLimits: false })
    );
  });

  it("keeps a counter of its own for a key that was given limits of its own", () => {
    expect(selectApiKeyCounter({ tracker: "api_key_a", userId: 5, teamId: null, hasOwnRateLimits: true })).toBe(
      "api_key_a"
    );
  });

  it("stays in the namespace the default limit for API keys is chosen by", () => {
    expect(
      selectApiKeyCounter({ tracker: "api_key_a", userId: 5, teamId: null, hasOwnRateLimits: false }).startsWith(
        "api_key_"
      )
    ).toBe(true);
  });
});
