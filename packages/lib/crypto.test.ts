import { describe, expect, it } from "vitest";

import crypto from "node:crypto";

import {
  InvalidCiphertextError,
  symmetricDecrypt,
  symmetricDecryptAuthenticated,
  symmetricEncrypt,
  timingSafeEqualStrings,
} from "./crypto";

/** What symmetricEncrypt produced before it was authenticated: `ivhex:cipherhex`, AES-256-CBC. */
function legacyEncrypt(text: string, key: string) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes256", Buffer.from(key, "latin1"), iv);
  return `${iv.toString("hex")}:${cipher.update(text, "utf8", "hex") + cipher.final("hex")}`;
}

describe("crypto", () => {
  describe("timingSafeEqualStrings", () => {
    it("compares equal strings", () => {
      expect(timingSafeEqualStrings("secret", "secret")).toBe(true);
    });

    it("rejects different strings and lengths", () => {
      expect(timingSafeEqualStrings("secret", "secrex")).toBe(false);
      expect(timingSafeEqualStrings("secret", "secret-longer")).toBe(false);
    });

    it("rejects missing values without throwing", () => {
      expect(timingSafeEqualStrings(null, "secret")).toBe(false);
      expect(timingSafeEqualStrings("secret", undefined)).toBe(false);
    });

    it("supports empty strings", () => {
      expect(timingSafeEqualStrings("", "")).toBe(true);
      expect(timingSafeEqualStrings("", "secret")).toBe(false);
    });
  });

  const testKey = "12345678901234567890123456789012"; // 32 bytes key
  const testText = "Hello, World!";

  describe("symmetricEncrypt", () => {
    it("should encrypt text with a valid key", () => {
      const encrypted = symmetricEncrypt(testText, testKey);

      // The format is "v2:nonce:ciphertext:tag" (AES-256-GCM). This assertion used to expect the
      // unauthenticated "iv:ciphertext" format.
      const [version, nonce, ciphertext, tag] = encrypted.split(":");

      expect(version).toBe("v2");
      // 12 byte nonce and 16 byte tag in hex
      expect(nonce).toHaveLength(24);
      expect(tag).toHaveLength(32);
      expect(ciphertext.length).toBeGreaterThan(0);
      expect(encrypted.split(":")).toHaveLength(4);
    });

    it("should produce different ciphertexts for the same input due to random IV", () => {
      const encrypted1 = symmetricEncrypt(testText, testKey);
      const encrypted2 = symmetricEncrypt(testText, testKey);

      expect(encrypted1).not.toBe(encrypted2);
    });

    it("should throw error if key is not 32 bytes", () => {
      const shortKey = "short";
      expect(() => symmetricEncrypt(testText, shortKey)).toThrow();
    });
  });

  describe("symmetricDecrypt", () => {
    it("should correctly decrypt encrypted text", () => {
      const encrypted = symmetricEncrypt(testText, testKey);
      const decrypted = symmetricDecrypt(encrypted, testKey);

      expect(decrypted).toBe(testText);
    });

    it("should throw error for malformed encrypted text", () => {
      // Test with invalid IV:ciphertext format
      expect(() => symmetricDecrypt("invalid", testKey)).toThrow();
      expect(() => symmetricDecrypt("invalid:data", testKey)).toThrow();
      expect(() => symmetricDecrypt(":", testKey)).toThrow();
    });

    it("should fail to decrypt correctly if wrong key is used", () => {
      const encrypted = symmetricEncrypt(testText, testKey);
      const wrongKey = "12345678901234567890123456789013"; // Different 32 bytes key

      // AES-256-CBC doesn't guarantee throwing on wrong key - it depends on whether
      // the decrypted bytes happen to have valid PKCS#7 padding. The test verifies
      // that decryption either throws OR returns a value different from the original.
      let decryptedWithWrongKey: string | null = null;
      let threwError = false;

      try {
        decryptedWithWrongKey = symmetricDecrypt(encrypted, wrongKey);
      } catch {
        threwError = true;
      }

      // Either it threw an error, or the decrypted value is not the original text
      expect(threwError || decryptedWithWrongKey !== testText).toBe(true);
    });

    it("should handle empty string encryption/decryption", () => {
      const emptyText = "";
      const encrypted = symmetricEncrypt(emptyText, testKey);
      const decrypted = symmetricDecrypt(encrypted, testKey);

      expect(decrypted).toBe(emptyText);
    });

    it("should handle long text encryption/decryption", () => {
      const longText = "a".repeat(1000);
      const encrypted = symmetricEncrypt(longText, testKey);
      const decrypted = symmetricDecrypt(encrypted, testKey);

      expect(decrypted).toBe(longText);
    });

    it("should handle special characters", () => {
      const specialChars = "!@#$%^&*()_+-=[]{}|;:'\",.<>?/\\`~";
      const encrypted = symmetricEncrypt(specialChars, testKey);
      const decrypted = symmetricDecrypt(encrypted, testKey);

      expect(decrypted).toBe(specialChars);
    });

    it("should handle unicode characters", () => {
      const unicodeText = "Hello, 世界! 👋 🌍";
      const encrypted = symmetricEncrypt(unicodeText, testKey);
      const decrypted = symmetricDecrypt(encrypted, testKey);

      expect(decrypted).toBe(unicodeText);
    });
  });

  describe("authenticated encryption", () => {
    const flipLastHexDigit = (hex: string) => hex.slice(0, -1) + (hex.endsWith("0") ? "1" : "0");

    it("still decrypts values stored in the legacy CBC format", () => {
      const stored = legacyEncrypt(JSON.stringify({ username: "u", password: "p" }), testKey);

      expect(JSON.parse(symmetricDecrypt(stored, testKey))).toEqual({ username: "u", password: "p" });
    });

    it("rejects a modified ciphertext, nonce or tag instead of returning other plaintext", () => {
      const [version, nonce, ciphertext, tag] = symmetricEncrypt(testText, testKey).split(":");

      for (const tampered of [
        [version, nonce, flipLastHexDigit(ciphertext), tag],
        [version, flipLastHexDigit(nonce), ciphertext, tag],
        [version, nonce, ciphertext, flipLastHexDigit(tag)],
      ]) {
        expect(() => symmetricDecrypt(tampered.join(":"), testKey)).toThrow(InvalidCiphertextError);
      }
    });

    it("binds a value to its context", () => {
      const encrypted = symmetricEncrypt(testText, testKey, "purpose-a");

      expect(symmetricDecrypt(encrypted, testKey, "purpose-a")).toBe(testText);
      expect(() => symmetricDecrypt(encrypted, testKey, "purpose-b")).toThrow(InvalidCiphertextError);
      expect(() => symmetricDecrypt(encrypted, testKey)).toThrow(InvalidCiphertextError);
    });

    it("does not accept the legacy format for request-supplied values", () => {
      const legacy = legacyEncrypt(testText, testKey);

      expect(symmetricDecrypt(legacy, testKey)).toBe(testText);
      expect(() => symmetricDecryptAuthenticated(legacy, testKey)).toThrow(InvalidCiphertextError);
    });

    it("answers every bad request-supplied value with the same error (no padding oracle)", () => {
      const valid = symmetricEncrypt(testText, testKey);
      const [version, nonce, ciphertext, tag] = valid.split(":");
      const zeroBlock = "0".repeat(32);
      const inputs = [
        "",
        "invalid",
        ":",
        `${zeroBlock}:${zeroBlock}`, // legacy shape, bad padding
        legacyEncrypt(testText, testKey), // legacy shape, valid padding
        `v2:${nonce}:${ciphertext}`,
        `v2:${nonce}:${ciphertext}:${tag}:00`,
        `v2:zz${nonce.slice(2)}:${ciphertext}:${tag}`,
        [version, nonce, flipLastHexDigit(ciphertext), tag].join(":"),
        symmetricEncrypt(testText, "12345678901234567890123456789013"),
      ];

      const messages = inputs.map((input) => {
        try {
          symmetricDecryptAuthenticated(input, testKey);
          return "decrypted";
        } catch (error) {
          expect(error).toBeInstanceOf(InvalidCiphertextError);
          return (error as Error).message;
        }
      });

      expect(new Set(messages).size).toBe(1);
      expect(messages[0]).not.toBe("decrypted");
      expect(symmetricDecryptAuthenticated(valid, testKey)).toBe(testText);
    });
  });
});
