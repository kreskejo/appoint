import { afterEach, expect, it, vi } from "vitest";

import { fetcher } from "./dailyApiFetcher";

vi.mock("./getDailyAppKeys", () => ({ getDailyAppKeys: async () => ({ api_key: "test" }) }));
afterEach(() => vi.unstubAllGlobals());

it("reports a failed room deletion even when the error response uses gzip", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response("{}", { status: 503, headers: { "content-encoding": "gzip" } }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", request);
  await expect(fetcher("/rooms/test", { method: "DELETE" })).rejects.toThrow("HTTP 503");
  await expect(fetcher("/rooms/test", { method: "DELETE" })).resolves.toEqual({});
});
