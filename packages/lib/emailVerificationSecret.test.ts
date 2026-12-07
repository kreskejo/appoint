import { createHash } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { emailVerificationSecret } from "./emailVerificationSecret";
import { totpRawCheck, totpRawGenerate } from "./totp";

describe("emailVerificationSecret", () => {
  const before = process.env.CALENDSO_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.CALENDSO_ENCRYPTION_KEY = "test-key-0123456789abcdef0123456";
  });

  afterEach(() => {
    if (before === undefined) delete process.env.CALENDSO_ENCRYPTION_KEY;
    else process.env.CALENDSO_ENCRYPTION_KEY = before;
  });

  it("is a SHA-256 HMAC, not the MD5 digest used before", () => {
    const secret = emailVerificationSecret("booker@example.com");
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    const md5 = createHash("md5")
      .update(`booker@example.com${process.env.CALENDSO_ENCRYPTION_KEY}`)
      .digest("hex");
    expect(secret).not.toBe(md5);
  });

  it("differs by address and by key", () => {
    const first = emailVerificationSecret("a@example.com");
    expect(emailVerificationSecret("b@example.com")).not.toBe(first);
    process.env.CALENDSO_ENCRYPTION_KEY = "another-key-0123456789abcdef01234";
    expect(emailVerificationSecret("a@example.com")).not.toBe(first);
  });

  it("does not let key and address run into each other", () => {
    // md5(email + key) gave the same value for these two pairs.
    process.env.CALENDSO_ENCRYPTION_KEY = "Xkey";
    const first = emailVerificationSecret("a@example.com");
    process.env.CALENDSO_ENCRYPTION_KEY = "key";
    expect(emailVerificationSecret("a@example.comX")).not.toBe(first);
  });

  it("refuses to work without the key", () => {
    delete process.env.CALENDSO_ENCRYPTION_KEY;
    expect(() => emailVerificationSecret("a@example.com")).toThrow(/CALENDSO_ENCRYPTION_KEY/);
    process.env.CALENDSO_ENCRYPTION_KEY = "";
    expect(() => emailVerificationSecret("a@example.com")).toThrow(/CALENDSO_ENCRYPTION_KEY/);
  });

  it("gives a code that the check accepts for the same address only", () => {
    const code = totpRawGenerate(emailVerificationSecret("a@example.com"), { step: 900 });
    expect(code).toMatch(/^\d{6}$/);
    expect(totpRawCheck(code, emailVerificationSecret("a@example.com"), { step: 900 })).toBe(true);
    expect(totpRawCheck(code, emailVerificationSecret("b@example.com"), { step: 900 })).toBe(false);
  });
});
