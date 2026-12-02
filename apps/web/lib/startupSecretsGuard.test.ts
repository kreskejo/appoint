import { describe, expect, it } from "vitest";

import { BUILD_TIME_SECRET_PLACEHOLDER, checkStartupSecrets } from "./startupSecretsGuard";

const good = {
  nodeEnv: "production",
  nextPhase: "phase-production-server",
  nextAuthSecret: "unit-test-only/9fK2mQx7LpZr4TtVb8Wc1NdYs6HgJ0aE=",
  encryptionKey: "unit-test-only/Qz7Lm2Xc9Vb4Nn1Kp",
};

describe("startup check of NEXTAUTH_SECRET and CALENDSO_ENCRYPTION_KEY (CFG-03)", () => {
  it("accepts generated secrets", () => {
    expect(checkStartupSecrets(good)).toEqual({ ok: true });
  });

  it.each([
    ["the old manifest and Dockerfile default", "secret"],
    ["upper case placeholder", "SECRET"],
    ["the placeholder the image is built with", BUILD_TIME_SECRET_PLACEHOLDER],
    ["empty", ""],
    ["unset", undefined],
    ["too short", "only-twenty-chars-xx"],
    ["long but not random", "a".repeat(40)],
  ])("refuses %s for either variable in production", (_label, value) => {
    const forSession = checkStartupSecrets({ ...good, nextAuthSecret: value });
    expect(forSession.ok).toBe(false);
    expect(JSON.stringify(forSession)).toContain("NEXTAUTH_SECRET");

    const forEncryption = checkStartupSecrets({ ...good, encryptionKey: value });
    expect(forEncryption.ok).toBe(false);
    expect(JSON.stringify(forEncryption)).toContain("CALENDSO_ENCRYPTION_KEY");
  });

  it("does not print the secret in its message", () => {
    const verdict = checkStartupSecrets({ ...good, nextAuthSecret: "short-but-private" });
    expect(JSON.stringify(verdict)).not.toContain("short-but-private");
  });

  it("does not get in the way of the image build, which uses placeholders, or of development", () => {
    const placeholders = { nextAuthSecret: BUILD_TIME_SECRET_PLACEHOLDER, encryptionKey: "secret" };
    expect(
      checkStartupSecrets({ ...placeholders, nodeEnv: "production", nextPhase: "phase-production-build" })
    ).toEqual({
      ok: true,
    });
    expect(checkStartupSecrets({ ...placeholders, nodeEnv: "development", nextPhase: undefined })).toEqual({
      ok: true,
    });
    expect(checkStartupSecrets({ ...placeholders, nodeEnv: "test", nextPhase: undefined })).toEqual({
      ok: true,
    });
  });
});
