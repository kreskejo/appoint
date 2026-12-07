import { createHmac } from "node:crypto";

/**
 * The secret behind the six-digit code that proves an e-mail address. It is derived from the address and
 * `CALENDSO_ENCRYPTION_KEY`, so nothing is stored and only this instance can work out the code.
 *
 * Without the key the code would follow from the address alone, so a missing key is an error.
 */
export function emailVerificationSecret(email: string): string {
  const key = process.env.CALENDSO_ENCRYPTION_KEY;
  if (!key) {
    throw new Error("CALENDSO_ENCRYPTION_KEY is not set; cannot derive an e-mail verification code.");
  }
  return createHmac("sha256", key).update(`email-verification-code:${email}`).digest("hex");
}
