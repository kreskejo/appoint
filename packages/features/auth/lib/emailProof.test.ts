import type { PrismaClient } from "@calcom/prisma";
import { describe, expect, it, vi } from "vitest";

import { hasProvenEmail, isEmailProven } from "./emailProof";

describe("isEmailProven", () => {
  it("is true for a verified address and for platform-managed users only", () => {
    expect(isEmailProven({ emailVerified: new Date(), isPlatformManaged: false })).toBe(true);
    expect(isEmailProven({ emailVerified: null, isPlatformManaged: true })).toBe(true);
    expect(isEmailProven({ emailVerified: null, isPlatformManaged: false })).toBe(false);
    expect(isEmailProven({})).toBe(false);
    expect(isEmailProven(null)).toBe(false);
  });

  it("reads the proof from the database, not from the caller", async () => {
    const findUnique = vi.fn().mockResolvedValue({ emailVerified: null, isPlatformManaged: false });
    const prisma = { user: { findUnique } } as unknown as PrismaClient;

    expect(await hasProvenEmail(prisma, 9157)).toBe(false);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 9157 },
      select: { emailVerified: true, isPlatformManaged: true },
    });

    findUnique.mockResolvedValue(null);
    expect(await hasProvenEmail(prisma, 1)).toBe(false);
  });
});
