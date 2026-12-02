import { describe, expect, it } from "vitest";

import http from "./http";

describe("atoms http client", () => {
  it("drops the bearer token when the embedding app signs the user out", () => {
    http.setAuthorizationHeader("token-of-previous-user");
    expect(http.getAuthorizationHeader()).toBe("Bearer token-of-previous-user");

    http.clearAuthorizationHeader();
    expect(http.getAuthorizationHeader()).toBe("");
    expect(http.instance.defaults.headers.common.Authorization).toBeUndefined();
  });
});
