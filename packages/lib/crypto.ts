import crypto from "node:crypto";

export function timingSafeEqualStrings(
  actual: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (typeof actual !== "string" || typeof expected !== "string") return false;

  const actualBuffer = Buffer.from(actual, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const length = Math.max(actualBuffer.length, expectedBuffer.length);
  const paddedActual = Buffer.alloc(length);
  const paddedExpected = Buffer.alloc(length);

  actualBuffer.copy(paddedActual);
  expectedBuffer.copy(paddedExpected);

  const isEqual = crypto.timingSafeEqual(paddedActual, paddedExpected);
  return actualBuffer.length === expectedBuffer.length && isEqual;
}

const LEGACY_ALGORITHM = "aes256";
const INPUT_ENCODING = "utf8";
const OUTPUT_ENCODING = "hex";
const LEGACY_IV_LENGTH = 16; // AES blocksize

/**
 * Format of values written since the move to authenticated encryption:
 * `v2:<12 byte nonce>:<ciphertext>:<16 byte tag>`, all hex, AES-256-GCM.
 * The legacy format is `<16 byte iv>:<ciphertext>` (AES-256-CBC, no integrity protection). The first
 * component of a legacy value is always 32 hex characters, so the two cannot be confused.
 */
const AUTHENTICATED_PREFIX = "v2";
const GCM_ALGORITHM = "aes-256-gcm";
const GCM_NONCE_LENGTH = 12;
const GCM_TAG_LENGTH = 16;
const HEX = /^[0-9a-f]*$/i;

/**
 * Thrown for every way a request-supplied value can fail to decrypt. The message is the same in all
 * cases on purpose: a caller must not be able to tell a bad tag from a bad format (padding oracle).
 */
export class InvalidCiphertextError extends Error {
  constructor() {
    super("Invalid or expired token");
    this.name = "InvalidCiphertextError";
  }
}

function legacyKey(key: string) {
  return Buffer.from(key, "latin1");
}

/**
 * The GCM key is derived from the configured key instead of using it directly, so the key that still
 * decrypts legacy CBC values is never used with a second cipher.
 */
function authenticatedKey(key: string) {
  const raw = legacyKey(key);
  if (raw.length !== 32) throw new RangeError("Invalid key length");
  return crypto.createHmac("sha256", raw).update("symmetric-encryption:v2:aes-256-gcm").digest();
}

function isAuthenticatedFormat(text: string) {
  return text.startsWith(`${AUTHENTICATED_PREFIX}:`);
}

function decryptAuthenticated(text: string, key: string, context?: string) {
  const [prefix, nonceHex, cipherHex, tagHex, ...rest] = text.split(":");
  if (
    prefix !== AUTHENTICATED_PREFIX ||
    rest.length > 0 ||
    nonceHex?.length !== GCM_NONCE_LENGTH * 2 ||
    tagHex?.length !== GCM_TAG_LENGTH * 2 ||
    cipherHex === undefined ||
    cipherHex.length % 2 !== 0 ||
    !HEX.test(nonceHex) ||
    !HEX.test(cipherHex) ||
    !HEX.test(tagHex)
  ) {
    throw new InvalidCiphertextError();
  }
  const derivedKey = authenticatedKey(key);
  try {
    const nonce = Buffer.from(nonceHex, OUTPUT_ENCODING);
    const decipher = crypto.createDecipheriv(GCM_ALGORITHM, derivedKey, nonce, {
      authTagLength: GCM_TAG_LENGTH,
    });
    if (context !== undefined) decipher.setAAD(Buffer.from(context, INPUT_ENCODING));
    decipher.setAuthTag(Buffer.from(tagHex, OUTPUT_ENCODING));
    let deciphered = decipher.update(cipherHex, OUTPUT_ENCODING, INPUT_ENCODING);
    deciphered += decipher.final(INPUT_ENCODING);
    return deciphered;
  } catch {
    throw new InvalidCiphertextError();
  }
}

/**
 * Encrypts with AES-256-GCM (authenticated).
 *
 * @param text Value to be encrypted
 * @param key Key used to encrypt value must be 32 bytes for AES256 encryption algorithm
 * @param context Optional purpose of the value. It is authenticated, not stored: decryption only
 *   succeeds when the same context is given again, so a value made for one purpose is useless for another.
 *
 * @returns Encrypted value using key
 */
export const symmetricEncrypt = function (text: string, key: string, context?: string) {
  const nonce = crypto.randomBytes(GCM_NONCE_LENGTH);
  const cipher = crypto.createCipheriv(GCM_ALGORITHM, authenticatedKey(key), nonce, {
    authTagLength: GCM_TAG_LENGTH,
  });
  if (context !== undefined) cipher.setAAD(Buffer.from(context, INPUT_ENCODING));
  let ciphered = cipher.update(text, INPUT_ENCODING, OUTPUT_ENCODING);
  ciphered += cipher.final(OUTPUT_ENCODING);
  const tag = cipher.getAuthTag().toString(OUTPUT_ENCODING);

  return `${AUTHENTICATED_PREFIX}:${nonce.toString(OUTPUT_ENCODING)}:${ciphered}:${tag}`;
};

/**
 * Decrypts a value that this server stored itself (credentials, 2FA secrets, backup codes). Besides
 * the authenticated format it still reads the legacy AES-256-CBC format, because such values exist in
 * databases. Never pass a value that arrives with a request: use `symmetricDecryptAuthenticated`.
 *
 * @param text Value to decrypt
 * @param key Key used to decrypt value must be 32 bytes for AES256 encryption algorithm
 */
export const symmetricDecrypt = function (text: string, key: string, context?: string) {
  if (isAuthenticatedFormat(text)) return decryptAuthenticated(text, key, context);

  const _key = legacyKey(key);

  const components = text.split(":");
  const iv_from_ciphertext = Buffer.from(components.shift() || "", OUTPUT_ENCODING);
  if (iv_from_ciphertext.length !== LEGACY_IV_LENGTH) throw new RangeError("Invalid initialization vector");
  const decipher = crypto.createDecipheriv(LEGACY_ALGORITHM, _key, iv_from_ciphertext);
  let deciphered = decipher.update(components.join(":"), OUTPUT_ENCODING, INPUT_ENCODING);
  deciphered += decipher.final(INPUT_ENCODING);

  return deciphered;
};

/**
 * Decrypts a value that comes from a request (query string, body, header). Only the authenticated
 * format is accepted and every failure throws the same `InvalidCiphertextError`.
 */
export const symmetricDecryptAuthenticated = function (text: string, key: string, context?: string) {
  if (typeof text !== "string" || !isAuthenticatedFormat(text)) throw new InvalidCiphertextError();
  try {
    return decryptAuthenticated(text, key, context);
  } catch {
    throw new InvalidCiphertextError();
  }
};
