import { afterEach, describe, expect, it, vi } from "vitest";

import { generateHashedLink } from "./generateHashedLink";

describe("generateHashedLink", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not depend on the owner id and the time of creation", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-01T12:00:00.000Z"));

    // Same id, same millisecond: the old derivation returned the same link every time.
    const links = new Set(Array.from({ length: 200 }, () => generateHashedLink(6)));

    expect(links.size).toBe(200);
  });

  it("keeps the short-uuid format of existing links", () => {
    expect(generateHashedLink(1)).toMatch(/^[1-9A-HJ-NP-Za-km-z]{20,22}$/);
    expect(generateHashedLink()).toMatch(/^[1-9A-HJ-NP-Za-km-z]{20,22}$/);
  });
});
