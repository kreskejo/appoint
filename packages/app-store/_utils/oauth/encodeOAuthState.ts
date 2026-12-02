import { createHmac, randomUUID } from "node:crypto";
import process from "node:process";
import type { NextApiRequest } from "next";
import type { IntegrationOAuthCallbackState } from "../../types";

/**
 * Signs an OAuth callback state with an HMAC nonce bound to the user session so
 * that decodeOAuthState can verify the state was created by us for this user.
 */
export function signOAuthState(state: IntegrationOAuthCallbackState, userId?: number): string {
  const signedState = { ...state };

  if (userId && process.env.NEXTAUTH_SECRET) {
    signedState.nonce = randomUUID();
    signedState.nonceHash = createHmac("sha256", process.env.NEXTAUTH_SECRET)
      .update(`${signedState.nonce}:${userId}`)
      .digest("hex");
  }

  return JSON.stringify(signedState);
}

export function encodeOAuthState(req: NextApiRequest) {
  // Callbacks reject a missing state, so an install started without one still gets a signed default.
  let state: IntegrationOAuthCallbackState = { fromApp: false };
  if (typeof req.query.state === "string") {
    try {
      const parsed = JSON.parse(req.query.state);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) state = parsed;
    } catch {
      // keep the default state
    }
  }

  return signOAuthState(state, req.session?.user?.id);
}
