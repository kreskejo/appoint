import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { BadRequestException, InternalServerErrorException } from "@nestjs/common";

/**
 * The OAuth connect flows hand the provider a `state` value and get it back on the callback. It
 * holds the caller's access token and the address to return to. Sent as plain text, the provider
 * and the browser history see the token, and anyone can write a state of their own.
 *
 * The state is therefore encrypted and authenticated with a key only this server has, and it
 * expires. A callback accepts nothing else.
 */
const VERSION = "v1";
const TTL_MS = 15 * 60 * 1000;

type KeySource = { CALENDSO_ENCRYPTION_KEY?: string };

/**
 * What a sealed value is for. Each purpose has a key of its own, so a value sealed for one purpose
 * cannot be handed in for another.
 */
type Purpose = "oauth-state" | "oauth-ticket" | "oauth-confirm";

function key(env: KeySource, purpose: Purpose): Buffer {
  const secret = env.CALENDSO_ENCRYPTION_KEY;
  if (!secret) {
    throw new InternalServerErrorException("CALENDSO_ENCRYPTION_KEY environment variable is not set.");
  }
  return createHash("sha256").update(`${purpose}:${secret}`).digest();
}

const processEnv = (): KeySource => process.env as unknown as KeySource;

function seal(purpose: Purpose, plain: string, now: number, env: KeySource): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(env, purpose), iv);
  const body = JSON.stringify({ s: plain, e: now + TTL_MS });
  const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
}

function open(
  purpose: Purpose,
  sealed: string | undefined | null,
  now: number,
  env: KeySource,
  invalid: () => Error
): string {
  if (!sealed || !sealed.startsWith(`${VERSION}.`)) throw invalid();

  let parsed: { s?: unknown; e?: unknown };
  try {
    const raw = Buffer.from(sealed.slice(VERSION.length + 1), "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(env, purpose), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    parsed = JSON.parse(body);
  } catch (error) {
    if (error instanceof InternalServerErrorException) throw error;
    throw invalid();
  }

  if (typeof parsed.s !== "string" || typeof parsed.e !== "number" || parsed.e < now) throw invalid();
  return parsed.s;
}

export function sealOAuthState(
  plainState: string,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string {
  return seal("oauth-state", plainState, now, env);
}

export function openOAuthState(
  sealedState: string | undefined | null,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string {
  return open(
    "oauth-state",
    sealedState,
    now,
    env,
    () => new BadRequestException("Invalid or expired `state` query param")
  );
}

/**
 * A ticket holds what the provider sent to a callback (the `code` and the `state`) and the address of
 * that callback, while the browser is sent to the web app to show which account is signed in there.
 * See `OAuthSessionBindingService`.
 */
export type OAuthTicket = { r: string; q: Record<string, string> };

export function sealOAuthTicket(
  ticket: OAuthTicket,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string {
  return seal("oauth-ticket", JSON.stringify(ticket), now, env);
}

export function openOAuthTicket(
  sealedTicket: string | undefined | null,
  now: number = Date.now(),
  env: KeySource = processEnv()
): OAuthTicket {
  const invalid = () => new BadRequestException("Invalid or expired connection attempt. Start it again.");
  const ticket = JSON.parse(open("oauth-ticket", sealedTicket, now, env, invalid)) as Partial<OAuthTicket>;
  if (typeof ticket.r !== "string" || !ticket.q || typeof ticket.q !== "object") throw invalid();
  return { r: ticket.r, q: ticket.q };
}

/**
 * The web app's statement "the browser holding this ticket is signed in as user N". It is sealed by the
 * web app with the same secret and names the ticket it was made for, so it confirms nothing else.
 */
export function openOAuthConfirmation(
  sealedConfirmation: string | undefined | null,
  sealedTicket: string,
  now: number = Date.now(),
  env: KeySource = processEnv()
): number {
  const invalid = () => new BadRequestException("Invalid or expired sign-in confirmation. Start the connection again.");
  const confirmation = JSON.parse(open("oauth-confirm", sealedConfirmation, now, env, invalid)) as {
    u?: unknown;
    h?: unknown;
  };
  const ticketHash = createHash("sha256").update(sealedTicket).digest("base64url");
  if (typeof confirmation.u !== "number" || confirmation.h !== ticketHash) throw invalid();
  return confirmation.u;
}

/** Only for tests and for the web app's counterpart of this file, which must produce the same format. */
export function sealOAuthConfirmation(
  userId: number,
  sealedTicket: string,
  now: number = Date.now(),
  env: KeySource = processEnv()
): string {
  const h = createHash("sha256").update(sealedTicket).digest("base64url");
  return seal("oauth-confirm", JSON.stringify({ u: userId, h }), now, env);
}
