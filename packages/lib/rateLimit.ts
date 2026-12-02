import { Ratelimit, type LimitOptions, type RatelimitResponse } from "@unkey/ratelimit";

import { isIpInBanListString } from "./getIP";
import logger from "./logger";

const log = logger.getSubLogger({ prefix: ["RateLimit"] });

export { type RatelimitResponse };

export type RateLimitHelper = {
  rateLimitingType?:
    | "core"
    | "forcedSlowMode"
    | "common"
    | "api"
    | "ai"
    | "sms"
    | "smsMonth"
    | "instantMeeting";
  identifier: string;
  opts?: LimitOptions;
  /**
   * Using a callback instead of a regular return to provide headers even
   * when the rate limit is reached and an error is thrown.
   **/
  onRateLimiterResponse?: (response: RatelimitResponse) => void;
};

export const API_KEY_RATE_LIMIT = 30;

let warned = false;

type RateLimitingType = NonNullable<RateLimitHelper["rateLimitingType"]>;

/** Same budgets as the Unkey namespaces below. */
const LOCAL_LIMITS: Record<RateLimitingType, { limit: number; windowMs: number }> = {
  core: { limit: 10, windowMs: 60_000 },
  instantMeeting: { limit: 1, windowMs: 10 * 60_000 },
  common: { limit: 200, windowMs: 60_000 },
  forcedSlowMode: { limit: 1, windowMs: 30_000 },
  api: { limit: API_KEY_RATE_LIMIT, windowMs: 60_000 },
  ai: { limit: 20, windowMs: 24 * 60 * 60_000 },
  sms: { limit: 50, windowMs: 5 * 60_000 },
  smsMonth: { limit: 250, windowMs: 30 * 24 * 60 * 60_000 },
};

const LOCAL_MAX_ENTRIES = 50_000;
/** Room made in one go when the map is full of live windows, so that not every new key pays for a scan. */
const LOCAL_EVICTION_BATCH = 5_000;
const localWindows = new Map<string, { count: number; limit: number; reset: number }>();

/**
 * Makes room for a new window and says whether there is any.
 *
 * Expired windows go first. If the map is still full, the least used live windows are dropped, and
 * never one that has reached its limit: whoever floods the map with new keys (a fresh address or
 * e-mail per request) only pushes out their own filler, not the window that is blocking a brute-force
 * run. Dropping the oldest windows instead would let 50 000 throw-away requests reset any counter.
 */
function pruneLocalWindows(now: number): boolean {
  // Array.from instead of for..of: the shared tsconfig targets es5, which cannot iterate a Map.
  Array.from(localWindows.entries()).forEach(([key, entry]) => {
    if (entry.reset <= now) localWindows.delete(key);
  });
  if (localWindows.size < LOCAL_MAX_ENTRIES) return true;

  Array.from(localWindows.entries())
    .filter(([, entry]) => entry.count < entry.limit)
    .sort(([, a], [, b]) => a.count / a.limit - b.count / b.limit)
    .slice(0, LOCAL_EVICTION_BATCH)
    .forEach(([key]) => localWindows.delete(key));

  return localWindows.size < LOCAL_MAX_ENTRIES;
}

/**
 * Fixed-window limiter kept in process memory. It is the fallback for instances without Unkey,
 * which otherwise run with no limit at all on login, 2FA codes, email verification codes and
 * password resets. It counts per process, which is exact on a single instance and still bounds
 * each instance when several run behind a load balancer.
 */
export function localRateLimit({
  rateLimitingType = "core",
  identifier,
}: Pick<RateLimitHelper, "rateLimitingType" | "identifier">): RatelimitResponse {
  const type: RateLimitingType = isIpInBanListString(identifier) ? "forcedSlowMode" : rateLimitingType;
  const { limit, windowMs } = LOCAL_LIMITS[type];
  const now = Date.now();
  const key = `${type}:${identifier}`;

  let entry = localWindows.get(key);
  if (!entry || entry.reset <= now) {
    if (localWindows.size >= LOCAL_MAX_ENTRIES && !pruneLocalWindows(now)) {
      // Every window is live and exhausted. Refuse instead of forgetting one of them.
      return { success: false, limit, remaining: 0, reset: now + windowMs } as RatelimitResponse;
    }
    entry = { count: 0, limit, reset: now + windowMs };
    localWindows.set(key, entry);
  }
  entry.count += 1;

  return {
    success: entry.count <= limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    reset: entry.reset,
  } as RatelimitResponse;
}

export function resetLocalRateLimit() {
  localWindows.clear();
}

export function rateLimiter() {
  const { UNKEY_ROOT_KEY } = process.env;

  if (!UNKEY_ROOT_KEY) {
    // Automated tests and E2E runs repeat the same request far more often than a person would.
    if (process.env.NODE_ENV === "test" || process.env.NEXT_PUBLIC_IS_E2E === "1") {
      return () => ({ success: true, limit: 10, remaining: 999, reset: 0 }) as RatelimitResponse;
    }
    if (!warned) {
      log.warn("UNKEY_ROOT_KEY is not set, rate limits are counted in process memory.");
      warned = true;
    }
    return ({ rateLimitingType, identifier }: RateLimitHelper) =>
      localRateLimit({ rateLimitingType, identifier });
  }
  const timeout = {
    fallback: { success: true, limit: 10, remaining: 999, reset: 0 },
    ms: 5000,
  };

  const onError = (err: Error, identifier: string) => {
    log.error("Unkey rate limiter encountered unknown error", {
      error: err.message,
      stack: err.stack,
      identifier,
      timestamp: new Date().toISOString(),
    });
    return { success: true, limit: 10, remaining: 999, reset: 0 };
  };

  const limiter = {
    core: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "core",
      limit: 10,
      duration: "60s",
      timeout,
      onError,
    }),
    instantMeeting: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "instantMeeting",
      limit: 1,
      duration: "10m",
      timeout,
      onError,
    }),
    common: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "common",
      limit: 200,
      duration: "60s",
      timeout,
      onError,
    }),
    forcedSlowMode: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "forcedSlowMode",
      limit: 1,
      duration: "30s",
      timeout,
      onError,
    }),
    api: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "api",
      limit: API_KEY_RATE_LIMIT,
      duration: "60s",
      timeout,
      onError,
    }),
    ai: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "ai",
      limit: 20,
      duration: "1d",
      timeout,
      onError,
    }),
    sms: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "sms",
      limit: 50,
      duration: "5m",
      timeout,
      onError,
    }),
    smsMonth: new Ratelimit({
      rootKey: UNKEY_ROOT_KEY,
      namespace: "smsMonth",
      limit: 250,
      duration: "30d",
      timeout,
      onError,
    }),
  };

  async function rateLimit({ rateLimitingType = "core", identifier, opts }: RateLimitHelper) {
    if (isIpInBanListString(identifier)) {
      return await limiter.forcedSlowMode.limit(identifier, opts);
    }

    return await limiter[rateLimitingType].limit(identifier, opts);
  }

  return rateLimit;
}
