import { logBlockedSSRFAttempt, validateUrlForSSRF } from "@calcom/lib/ssrfProtection";

/**
 * Checked right before a webhook is delivered, in addition to the check when the URL is saved.
 * The saved URL is only looked at as text. What its host name resolves to can be a private address,
 * and it can change after saving, so the resolved addresses are checked at the moment of sending.
 */
export async function assertWebhookTargetAllowed(subscriberUrl: string): Promise<void> {
  const validation = await validateUrlForSSRF(subscriberUrl);
  if (!validation.isValid) {
    logBlockedSSRFAttempt(subscriberUrl, validation.error ?? "not allowed", { context: "webhook delivery" });
    throw new Error(`Webhook target is not allowed: ${validation.error ?? "blocked"}`);
  }
}
