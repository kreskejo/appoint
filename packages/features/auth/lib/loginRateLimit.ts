import { checkRateLimitAndThrowError } from "@calcom/lib/checkRateLimitAndThrowError";
import { getIPFromHeaders, getIpRateLimitBucket } from "@calcom/lib/getIP";
import { hashEmail, piiHasher } from "@calcom/lib/server/PiiHasher";

type RequestHeaders = Record<string, string | string[] | undefined>;

/**
 * Limits password and second-factor guessing.
 *
 * Two counters, checked in this order:
 *  1. e-mail + client address, 10 a minute ("core"). This is the limit a single guesser runs into.
 *     Requests it refuses do not reach the second counter.
 *  2. e-mail alone, 30 a minute ("api"). It bounds guessing that is spread over many addresses.
 *
 * With only an e-mail counter, ten wrong passwords a minute from anywhere kept the owner of the address
 * from logging in. Now that takes several client networks at once, while one account still cannot be
 * tried more than 30 times a minute in total.
 *
 * The counters are keyed on the submitted address and are checked before the account is looked up, so
 * a refusal does not tell whether the account exists.
 */
export async function checkLoginRateLimit({
  email,
  headers,
}: {
  email: string;
  headers?: RequestHeaders | null;
}) {
  const emailKey = hashEmail(email.trim().toLowerCase());

  if (headers) {
    const clientBucket = getIpRateLimitBucket(getIPFromHeaders(headers));
    await checkRateLimitAndThrowError({
      rateLimitingType: "core",
      identifier: `login:${emailKey}:${piiHasher.hash(clientBucket)}`,
    });
    await checkRateLimitAndThrowError({
      rateLimitingType: "api",
      identifier: `login:${emailKey}`,
    });
    return;
  }

  // No request at hand (not the case for the sign-in route): keep the strict per-account limit.
  await checkRateLimitAndThrowError({
    rateLimitingType: "core",
    identifier: `login:${emailKey}`,
  });
}
