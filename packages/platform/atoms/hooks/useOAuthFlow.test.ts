// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import http from "../lib/http";
import { useOAuthFlow } from "./useOAuthFlow";

describe("useOAuthFlow", () => {
  beforeEach(() => {
    http.setUrl("http://api.example/v2");
    http.clearAuthorizationHeader();
    vi.spyOn(http, "get").mockResolvedValue({ data: { status: "success" } });
  });

  it("removes the token from the shared client when the access token is taken away", async () => {
    const { result, rerender } = renderHook(
      ({ accessToken }: { accessToken?: string }) => useOAuthFlow({ accessToken, clientId: "client-1" }),
      { initialProps: { accessToken: "token-of-previous-user" } as { accessToken?: string } }
    );

    await waitFor(() => expect(result.current.currentAccessToken).toBe("token-of-previous-user"));
    expect(http.getAuthorizationHeader()).toBe("Bearer token-of-previous-user");

    // the embedding app signs the user out without a page load
    rerender({ accessToken: undefined });

    await waitFor(() => expect(result.current.currentAccessToken).toBe(""));
    expect(http.getAuthorizationHeader()).toBe("");
  });
});
