import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * The web app's part in tying an OAuth callback of the API to the browser that started the flow.
 *
 * The API cannot tell who sits at a browser that returns from a provider: it has no session with it.
 * It therefore sends the browser here with a sealed ticket, and the web app answers with a sealed
 * confirmation that names the signed-in user and the ticket. The API goes on only when that user owns
 * the access token the flow was started with. The format matches `oauth-state.ts` of the API; both
 * sides derive their keys from CALENDSO_ENCRYPTION_KEY.
 */
const VERSION = "v1";
const CONFIRMATION_TTL_MS = 15 * 60 * 1000;

type KeySource = { CALENDSO_ENCRYPTION_KEY?: string };
type Purpose = "oauth-ticket" | "oauth-confirm";

function key(env: KeySource, purpose: Purpose): Buffer {
  const secret = env.CALENDSO_ENCRYPTION_KEY;
  if (!secret) throw new Error("CALENDSO_ENCRYPTION_KEY environment variable is not set.");
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

const processEnv = (): KeySource => process.env as unknown as KeySource;

/**
 * Returns the callback address the API sealed into the ticket, or null when the ticket is not one the
 * API issued or has expired. The address can be trusted for a redirect because only the API can seal it.
 */
export function readOAuthTicketReturnUrl(
  sealedTicket: string | null | undefined,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string | null {
  if (!sealedTicket || !sealedTicket.startsWith(`${VERSION}.`)) return null;
  try {
    const raw = Buffer.from(sealedTicket.slice(VERSION.length + 1), "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(env, "oauth-ticket"), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(body) as { s?: unknown; e?: unknown };
    if (typeof parsed.s !== "string" || typeof parsed.e !== "number" || parsed.e < now) return null;
    const ticket = JSON.parse(parsed.s) as { r?: unknown };
    if (typeof ticket.r !== "string") return null;
    const url = new URL(ticket.r);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch (error) {
    if (error instanceof Error && error.message.includes("CALENDSO_ENCRYPTION_KEY")) throw error;
    return null;
  }
}

/** "The browser holding this ticket is signed in as this user." */
export function sealOAuthConfirmation(
  userId: number,
  sealedTicket: string,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string {
  const h = createHash("sha256").update(sealedTicket).digest("base64url");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(env, "oauth-confirm"), iv);
  const body = JSON.stringify({ s: JSON.stringify({ u: userId, h }), e: now + CONFIRMATION_TTL_MS });
  const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
}
