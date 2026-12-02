import { generateSync, verifySync } from "otplib";

/** Past and future time steps that still count. A single number means the same in both directions. */
type TotpWindow = number | [number, number];

type TotpCheckOptions = {
  /** Default: `[1, 0]`, the current step and the one before it. */
  window?: TotpWindow;
  /** Length of a time step in seconds. Default: 30. */
  step?: number;
  /** Unix time in seconds to check against. Default: now. */
  epoch?: number;
};

const DEFAULT_STEP_SECONDS = 30;

/** otplib takes its tolerance in seconds, the callers think in time steps. */
const toEpochTolerance = (window: TotpWindow, step: number): [number, number] => {
  const [past, future] = Array.isArray(window) ? window : [window, window];
  return [past * step, future * step];
};

/** A raw secret is used byte for byte as the HMAC key. otplib would read a string as Base32. */
const rawSecret = (secret: string): Uint8Array => new TextEncoder().encode(secret);

const check = (token: string, secret: string | Uint8Array, opts: TotpCheckOptions): boolean => {
  const { window = [1, 0], step = DEFAULT_STEP_SECONDS, epoch } = opts;
  try {
    return verifySync({
      token,
      secret,
      period: step,
      epochTolerance: toEpochTolerance(window, step),
      ...(epoch === undefined ? {} : { epoch }),
    }).valid;
  } catch {
    // A token or secret that is not well-formed is a wrong token, not a server error.
    return false;
  }
};

/**
 * Checks the validity of a TOTP token using a base32-encoded secret, the kind an authenticator app holds.
 *
 * @param token - The token.
 * @param secret - The base32-encoded shared secret.
 * @param opts.window - The amount of past and future tokens considered valid. Default: `[1, 0]`
 */
export const totpAuthenticatorCheck = (token: string, secret: string, opts: TotpCheckOptions = {}): boolean =>
  check(token, secret, opts);

/**
 * Checks the validity of a TOTP token using a raw secret.
 *
 * @param token - The token.
 * @param secret - The raw shared secret; its characters are the key.
 * @param opts.window - The amount of past and future tokens considered valid. Default: `[1, 0]`
 */
export const totpRawCheck = (token: string, secret: string, opts: TotpCheckOptions = {}): boolean =>
  check(token, rawSecret(secret), opts);

/** The current token for a base32-encoded secret. */
export const totpAuthenticatorGenerate = (secret: string, opts: Pick<TotpCheckOptions, "step" | "epoch"> = {}) =>
  generateSync({
    secret,
    period: opts.step ?? DEFAULT_STEP_SECONDS,
    ...(opts.epoch === undefined ? {} : { epoch: opts.epoch }),
  });

/** The current token for a raw secret. */
export const totpRawGenerate = (secret: string, opts: Pick<TotpCheckOptions, "step" | "epoch"> = {}) =>
  generateSync({
    secret: rawSecret(secret),
    period: opts.step ?? DEFAULT_STEP_SECONDS,
    ...(opts.epoch === undefined ? {} : { epoch: opts.epoch }),
  });
