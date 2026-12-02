import { createHmac } from "node:crypto";
import process from "node:process";

import { timingSafeEqualStrings } from "./crypto";

/**
 * The key that signs recording links. There is deliberately no built-in default: a secret that
 * ships in the source lets anyone forge a link for any recording id. Without
 * CAL_VIDEO_RECORDING_TOKEN_SECRET the key is derived from CALENDSO_ENCRYPTION_KEY, which every
 * instance has to set anyway.
 */
function getSigningKey(): string | null {
  const dedicated = process.env.CAL_VIDEO_RECORDING_TOKEN_SECRET;
  if (dedicated) return dedicated;

  const encryptionKey = process.env.CALENDSO_ENCRYPTION_KEY;
  if (!encryptionKey) return null;

  return createHmac("sha256", encryptionKey).update("cal-video-recording-token").digest("hex");
}

// 262992 minutes is 6 months
export function generateVideoToken(recordingId: string, expiresInMinutes = 262992): string {
  const secret = getSigningKey();
  if (!secret) {
    throw new Error("Set CAL_VIDEO_RECORDING_TOKEN_SECRET or CALENDSO_ENCRYPTION_KEY to sign recording links");
  }
  const expires = Date.now() + expiresInMinutes * 60 * 1000;

  const payload = `${recordingId}:${expires}`;
  const hmac = createHmac("sha256", secret).update(payload).digest("hex");

  return `${payload}:${hmac}`;
}

export function verifyVideoToken(token: string): {
  valid: boolean;
  recordingId?: string;
} {
  try {
    const secret = getSigningKey();
    if (!secret) return { valid: false };

    const [recordingId, expires, receivedHmac] = token.split(":");
    const expiresAt = Number.parseInt(expires, 10);

    if (!recordingId || !Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      return { valid: false };
    }

    const payload = `${recordingId}:${expires}`;
    const expectedHmac = createHmac("sha256", secret).update(payload).digest("hex");

    if (!timingSafeEqualStrings(receivedHmac, expectedHmac)) {
      return { valid: false };
    }

    return { valid: true, recordingId };
  } catch {
    return { valid: false };
  }
}
