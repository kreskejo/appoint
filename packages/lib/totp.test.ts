import { describe, expect, it } from "vitest";

import { totpAuthenticatorCheck, totpAuthenticatorGenerate, totpRawCheck, totpRawGenerate } from "./totp";

/**
 * Test vectors of RFC 6238, appendix B (SHA-1): the secret is the ASCII string below, the tokens are the
 * last six digits of the eight-digit values listed there. They tie the implementation to the standard,
 * whatever library sits underneath, so codes from authenticator apps and from e-mails stay valid.
 */
const RAW_SECRET = "12345678901234567890";
const BASE32_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const VECTORS: [epoch: number, token: string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
];

describe("TOTP", () => {
  it.each(VECTORS)("generates the RFC 6238 token at %i from a raw secret", (epoch, token) => {
    expect(totpRawGenerate(RAW_SECRET, { epoch })).toBe(token);
  });

  it.each(VECTORS)("generates the RFC 6238 token at %i from the same secret in base32", (epoch, token) => {
    expect(totpAuthenticatorGenerate(BASE32_SECRET, { epoch })).toBe(token);
  });

  it("accepts the token of the current step and of the one before it, and no other", () => {
    const epoch = 1111111109;
    const current = totpAuthenticatorGenerate(BASE32_SECRET, { epoch });
    const previous = totpAuthenticatorGenerate(BASE32_SECRET, { epoch: epoch - 30 });
    const twoBack = totpAuthenticatorGenerate(BASE32_SECRET, { epoch: epoch - 60 });
    const next = totpAuthenticatorGenerate(BASE32_SECRET, { epoch: epoch + 30 });

    expect(totpAuthenticatorCheck(current, BASE32_SECRET, { epoch })).toBe(true);
    expect(totpAuthenticatorCheck(previous, BASE32_SECRET, { epoch })).toBe(true);
    expect(totpAuthenticatorCheck(twoBack, BASE32_SECRET, { epoch })).toBe(false);
    expect(totpAuthenticatorCheck(next, BASE32_SECRET, { epoch })).toBe(false);
  });

  it("honours a window given by the caller", () => {
    const epoch = 1111111109;
    const next = totpAuthenticatorGenerate(BASE32_SECRET, { epoch: epoch + 30 });

    expect(totpAuthenticatorCheck(next, BASE32_SECRET, { epoch, window: [1, 1] })).toBe(true);
    expect(totpAuthenticatorCheck(next, BASE32_SECRET, { epoch, window: 1 })).toBe(true);
    expect(totpAuthenticatorCheck(next, BASE32_SECRET, { epoch, window: 0 })).toBe(false);
  });

  it("checks e-mail codes, which use a raw secret and a step of 15 minutes", () => {
    const secret = "5d41402abc4b2a76b9719d911017c592";
    const epoch = 1_700_000_000;
    const code = totpRawGenerate(secret, { step: 900, epoch });

    expect(code).toMatch(/^\d{6}$/);
    expect(totpRawCheck(code, secret, { step: 900, epoch })).toBe(true);
    // Still valid in the following step, not two steps later.
    expect(totpRawCheck(code, secret, { step: 900, epoch: epoch + 900 })).toBe(true);
    expect(totpRawCheck(code, secret, { step: 900, epoch: epoch + 1800 })).toBe(false);
    // The raw secret is not read as base32: the same characters as a base32 secret give another code.
    expect(totpRawCheck(code, "another-secret-of-enough-length!", { step: 900, epoch })).toBe(false);
  });

  it.each(["", "12345", "1234567", "abcdef", "12 456", "١٢٣٤٥٦"])("answers false for the malformed token %j", (token) => {
    expect(totpAuthenticatorCheck(token, BASE32_SECRET, { epoch: 59 })).toBe(false);
    expect(totpRawCheck(token, RAW_SECRET, { epoch: 59 })).toBe(false);
  });

  it("answers false for a secret that is not usable instead of throwing", () => {
    expect(totpAuthenticatorCheck("287082", "", { epoch: 59 })).toBe(false);
    expect(totpAuthenticatorCheck("287082", "not base32 !!", { epoch: 59 })).toBe(false);
  });
});
