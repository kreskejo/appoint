import { isRequestWithinThirdPartyScopes } from "@/modules/auth/strategies/api-auth/third-party-scopes";

describe("isRequestWithinThirdPartyScopes", () => {
  it("lets a profile token read the profile", () => {
    expect(isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/me", scopes: ["READ_PROFILE"] })).toBe(
      true
    );
    expect(
      isRequestWithinThirdPartyScopes({ method: "GET", url: "/api/v2/me?x=1", scopes: ["READ_PROFILE"] })
    ).toBe(true);
  });

  it("lets a booking token read bookings", () => {
    expect(
      isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/bookings/abc", scopes: ["READ_BOOKING"] })
    ).toBe(true);
  });

  it("does not let a read token write", () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      expect(isRequestWithinThirdPartyScopes({ method, url: "/v2/me", scopes: ["READ_PROFILE"] })).toBe(
        false
      );
      expect(
        isRequestWithinThirdPartyScopes({ method, url: "/v2/bookings/abc/cancel", scopes: ["READ_BOOKING"] })
      ).toBe(false);
    }
  });

  it("does not let a token read a resource it has no scope for", () => {
    expect(
      isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/bookings", scopes: ["READ_PROFILE"] })
    ).toBe(false);
    expect(isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/me", scopes: ["READ_BOOKING"] })).toBe(
      false
    );
    for (const url of [
      "/v2/event-types",
      "/v2/webhooks",
      "/v2/schedules",
      "/v2/calendars",
      "/v2/api-keys/refresh",
    ]) {
      expect(
        isRequestWithinThirdPartyScopes({ method: "GET", url, scopes: ["READ_PROFILE", "READ_BOOKING"] })
      ).toBe(false);
    }
  });

  it("does not match a resource by prefix alone", () => {
    expect(
      isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/media", scopes: ["READ_PROFILE"] })
    ).toBe(false);
    expect(
      isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/meetings", scopes: ["READ_PROFILE"] })
    ).toBe(false);
  });

  it("refuses a token without scopes or with unknown scopes", () => {
    expect(isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/me", scopes: [] })).toBe(false);
    expect(isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/me", scopes: undefined })).toBe(false);
    expect(isRequestWithinThirdPartyScopes({ method: "GET", url: "/v2/me", scopes: ["WRITE_ALL"] })).toBe(
      false
    );
  });
});
