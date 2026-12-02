import { timingSafeEqual } from "node:crypto";
import process from "node:process";

type CronAuthOptions = {
  /** Accept the raw `CRON_API_KEY` value (header or `apiKey` query parameter). Default: true. */
  apiKey?: boolean;
  /** Accept `Bearer <CRON_SECRET>`. Default: true. */
  secret?: boolean;
};

const safeEqual = (a: string, b: string): boolean => {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
};

/**
 * Decides whether a cron or task request carries a valid credential.
 *
 * Fails closed: a credential that is not configured is never accepted. Without this, an unset
 * `CRON_SECRET` made the literal header `Authorization: Bearer undefined` a valid credential,
 * because the expected value was built with a template string.
 */
export const isAuthorizedCronRequest = (
  provided: string | null | undefined,
  { apiKey = true, secret = true }: CronAuthOptions = {}
): boolean => {
  if (!provided) return false;

  const accepted: string[] = [];
  const cronApiKey = process.env.CRON_API_KEY;
  if (apiKey && cronApiKey) accepted.push(cronApiKey);
  const cronSecret = process.env.CRON_SECRET;
  if (secret && cronSecret) accepted.push(`Bearer ${cronSecret}`);

  return accepted.some((candidate) => safeEqual(provided, candidate));
};
