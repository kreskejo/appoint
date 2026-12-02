import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addBookingProof, readProvenBookingUids } from "./bookingProof";

describe("booking proof cookie", () => {
  beforeEach(() => {
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("proves the bookings it was issued for, newest first", () => {
    const first = addBookingProof(undefined, "bookingUidOne");
    const second = addBookingProof(first, "bookingUidTwo");
    expect(readProvenBookingUids(second)).toEqual(["bookingUidTwo", "bookingUidOne"]);
  });

  it("does not prove a uid the browser merely claims", () => {
    const real = addBookingProof(undefined, "bookingUidOne") as string;
    const mac = real.split(".")[1];
    expect(readProvenBookingUids(`victimBookingUid.${mac}`)).toEqual([]);
    expect(readProvenBookingUids("victimBookingUid.")).toEqual([]);
    expect(readProvenBookingUids("victimBookingUid")).toEqual([]);
    expect(readProvenBookingUids(`${real}~victimBookingUid.${"0".repeat(64)}`)).toEqual(["bookingUidOne"]);
  });

  it("is void under another server key", () => {
    const value = addBookingProof(undefined, "bookingUidOne");
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "ffffffffffffffffffffffffffffffff");
    expect(readProvenBookingUids(value)).toEqual([]);
  });

  it("keeps a bounded number of entries and ignores oversized or missing cookies", () => {
    let value: string | null = null;
    for (let i = 0; i < 25; i++) value = addBookingProof(value, `uid${i}`);
    expect(readProvenBookingUids(value)).toHaveLength(10);
    expect(readProvenBookingUids("x".repeat(5000))).toEqual([]);
    expect(readProvenBookingUids(undefined)).toEqual([]);
  });

  it("issues nothing without a server key", () => {
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "");
    expect(addBookingProof(undefined, "bookingUidOne")).toBeNull();
  });
});
