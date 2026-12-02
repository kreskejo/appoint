import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { localRateLimit, rateLimiter, resetLocalRateLimit } from "./rateLimit";

describe("rate limiting without Unkey", () => {
  beforeEach(() => {
    resetLocalRateLimit();
    vi.useFakeTimers();
    vi.stubEnv("UNKEY_ROOT_KEY", "");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("limits repeated attempts outside of test runs instead of allowing everything", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "");
    const limit = rateLimiter();

    const results = [];
    for (let attempt = 0; attempt < 12; attempt++) {
      results.push((await limit({ rateLimitingType: "core", identifier: "login:victim" })).success);
    }

    expect(results.slice(0, 10)).toEqual(Array(10).fill(true));
    expect(results.slice(10)).toEqual([false, false]);
  });

  it("counts identifiers and namespaces separately", () => {
    for (let attempt = 0; attempt < 10; attempt++) localRateLimit({ identifier: "a" });

    expect(localRateLimit({ identifier: "a" }).success).toBe(false);
    expect(localRateLimit({ identifier: "b" }).success).toBe(true);
    expect(localRateLimit({ identifier: "a", rateLimitingType: "common" }).success).toBe(true);
  });

  it("opens a new window after the old one ends and reports when that is", () => {
    for (let attempt = 0; attempt < 10; attempt++) localRateLimit({ identifier: "a" });
    const blocked = localRateLimit({ identifier: "a" });

    expect(blocked.success).toBe(false);
    expect(blocked.reset).toBe(Date.now() + 60_000);

    vi.advanceTimersByTime(60_001);

    expect(localRateLimit({ identifier: "a" }).success).toBe(true);
  });

  it("stays out of the way in automated test runs", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const limit = rateLimiter();

    for (let attempt = 0; attempt < 50; attempt++) {
      expect((await limit({ identifier: "a" })).success).toBe(true);
    }
  });
});

describe("rate limit memory bound", () => {
  it("keeps accepting new identifiers once the table is full", () => {
    resetLocalRateLimit();
    for (let i = 0; i < 50_010; i++) localRateLimit({ identifier: `id-${i}` });

    expect(localRateLimit({ identifier: "fresh" }).success).toBe(true);
  });

  // LOCAL_MAX_ENTRIES in rateLimit.ts
  const MAX_ENTRIES = 50_000;

  beforeEach(() => {
    resetLocalRateLimit();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not forget an exhausted window when the map is flooded with new keys", () => {
    for (let attempt = 0; attempt < 10; attempt++) localRateLimit({ identifier: "login:victim" });
    expect(localRateLimit({ identifier: "login:victim" }).success).toBe(false);

    // One request each for more throw-away keys than the map holds, all within the same window.
    for (let i = 0; i < MAX_ENTRIES + 500; i++) {
      expect(localRateLimit({ identifier: `filler:${i}` }).success).toBe(true);
    }

    expect(localRateLimit({ identifier: "login:victim" }).success).toBe(false);
  });

  it("keeps the most used windows when it has to make room", () => {
    for (let attempt = 0; attempt < 9; attempt++) localRateLimit({ identifier: "almost-exhausted" });
    for (let i = 0; i < MAX_ENTRIES + 500; i++) localRateLimit({ identifier: `filler:${i}` });

    // Had the window been dropped, the count would have started again at 1.
    expect(localRateLimit({ identifier: "almost-exhausted" }).remaining).toBe(0);
    expect(localRateLimit({ identifier: "almost-exhausted" }).success).toBe(false);
  });

  it("drops expired windows first", () => {
    for (let i = 0; i < MAX_ENTRIES; i++) localRateLimit({ identifier: `old:${i}` });
    vi.advanceTimersByTime(60_001);
    for (let attempt = 0; attempt < 10; attempt++) localRateLimit({ identifier: "fresh" });
    for (let i = 0; i < 100; i++) localRateLimit({ identifier: `new:${i}` });

    expect(localRateLimit({ identifier: "fresh" }).success).toBe(false);
  });
});
