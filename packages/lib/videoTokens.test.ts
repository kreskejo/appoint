import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { generateVideoToken, verifyVideoToken } from "./videoTokens";

const forgeWith = (secret: string, recordingId: string) => {
  const payload = `${recordingId}:${Date.now() + 60_000}`;
  return `${payload}:${createHmac("sha256", secret).update(payload).digest("hex")}`;
};

describe("video recording tokens", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects a token signed with the former built-in default secret", () => {
    vi.stubEnv("CAL_VIDEO_RECORDING_TOKEN_SECRET", "");
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "an-instance-encryption-key-000000");

    expect(verifyVideoToken(forgeWith("default-secret-change-me", "foreign-recording"))).toEqual({
      valid: false,
    });
  });

  it("round-trips with a key derived from CALENDSO_ENCRYPTION_KEY when no dedicated secret is set", () => {
    vi.stubEnv("CAL_VIDEO_RECORDING_TOKEN_SECRET", "");
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "an-instance-encryption-key-000000");

    expect(verifyVideoToken(generateVideoToken("rec-1"))).toEqual({ valid: true, recordingId: "rec-1" });
  });

  it("round-trips with the dedicated secret and rejects tokens from another key", () => {
    vi.stubEnv("CAL_VIDEO_RECORDING_TOKEN_SECRET", "dedicated-secret");
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "an-instance-encryption-key-000000");

    expect(verifyVideoToken(generateVideoToken("rec-1"))).toEqual({ valid: true, recordingId: "rec-1" });
    expect(verifyVideoToken(forgeWith("other-secret", "rec-1"))).toEqual({ valid: false });
  });

  it("refuses to sign or verify when no key is configured at all", () => {
    vi.stubEnv("CAL_VIDEO_RECORDING_TOKEN_SECRET", "");
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", "");

    expect(() => generateVideoToken("rec-1")).toThrow();
    expect(verifyVideoToken(forgeWith("default-secret-change-me", "rec-1"))).toEqual({ valid: false });
  });

  it("rejects expired and malformed tokens", () => {
    vi.stubEnv("CAL_VIDEO_RECORDING_TOKEN_SECRET", "dedicated-secret");

    expect(verifyVideoToken(generateVideoToken("rec-1", -1))).toEqual({ valid: false });
    expect(verifyVideoToken("rec-1")).toEqual({ valid: false });
    expect(verifyVideoToken("")).toEqual({ valid: false });
  });
});
