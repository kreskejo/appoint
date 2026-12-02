import process from "node:process";
import type { NextApiRequest } from "next";
import z from "zod";
import logger from "./logger";

export function parseIpFromHeaders(value: string | string[]) {
  const first = Array.isArray(value) ? value[0] : value;
  return first?.split(",")[0]?.trim() ?? "";
}

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

const FALLBACK_IP = "127.0.0.1";

function isHeadersObject(headers: HeaderBag): headers is Headers {
  return typeof (headers as Headers).get === "function";
}

function readHeader(headers: HeaderBag, name: string): string {
  const value = isHeadersObject(headers) ? headers.get(name) : headers[name];
  if (!value) return "";
  // Repeated headers arrive as an array in Node; together they form one list.
  return Array.isArray(value) ? value.join(",") : value;
}

function normalizeIp(value: string | undefined | null) {
  const ip = (value ?? "").trim();
  // IPv4 clients on a dual-stack socket
  return ip.toLowerCase().startsWith("::ffff:") && ip.includes(".") ? ip.slice(7) : ip;
}

/** Number of reverse proxies in front of the web app that append to `x-forwarded-for` (default 1). */
function trustedProxyHops() {
  const hops = Number.parseInt(process.env.WEB_TRUST_PROXY_HOPS ?? "", 10);
  return Number.isInteger(hops) && hops >= 1 ? hops : 1;
}

/** Header that the operator's proxy sets to the client address, e.g. `cf-connecting-ip`. */
function trustedClientIpHeader() {
  return (process.env.WEB_CLIENT_IP_HEADER ?? "").trim().toLowerCase();
}

/**
 * Client address of a request, for rate limits and the IP ban list.
 *
 * Request headers are sent by the client, so only what a trusted hop wrote may be used:
 *
 *  1. `WEB_CLIENT_IP_HEADER` names a header that the operator's proxy always overwrites
 *     (`cf-connecting-ip` behind Cloudflare, `x-real-ip` behind nginx, ...). If it is set and the
 *     request has that header, its value is the client address.
 *  2. Otherwise `x-forwarded-for` is read from the RIGHT. Every proxy appends the address it saw, and
 *     Next.js itself fills the header with the socket address when it is missing, so the last entry is
 *     written by the nearest hop and cannot be chosen by the client. `WEB_TRUST_PROXY_HOPS` (default 1)
 *     says how many entries from the right were written by trusted proxies; the client address is the
 *     entry at that position. Entries further left are whatever the client sent and are ignored.
 *  3. Without the header: the socket address where the request object has one.
 *
 * The headers `cf-connecting-ip`, `true-client-ip` and `x-real-ip` are NOT used unless configured in 1:
 * without a proxy that overwrites them, any client can send them and pick a fresh rate-limit bucket
 * per request.
 */
export function getIPFromHeaders(headers: HeaderBag, socketAddress?: string | null) {
  const configuredHeader = trustedClientIpHeader();
  if (configuredHeader) {
    const configured = normalizeIp(readHeader(headers, configuredHeader).split(",")[0]);
    if (configured) return configured;
  }

  const forwarded = readHeader(headers, "x-forwarded-for")
    .split(",")
    .map((entry) => normalizeIp(entry))
    .filter(Boolean);
  if (forwarded.length > 0) {
    const index = Math.max(0, forwarded.length - trustedProxyHops());
    return forwarded[index];
  }

  return normalizeIp(socketAddress) || FALLBACK_IP;
}

export default function getIP(request: Request | NextApiRequest) {
  if (request instanceof Request) return getIPFromHeaders(request.headers);
  return getIPFromHeaders(request.headers ?? {}, request.socket?.remoteAddress);
}

/**
 * Coarser key for limits that count attempts against somebody else (login): an IPv6 customer usually
 * owns a whole /64, so the limit is per /64 instead of per address.
 */
export function getIpRateLimitBucket(ip: string) {
  if (ip.indexOf(":") === -1) return ip;
  const halves = ip.toLowerCase().split("::");
  const headGroups = halves[0] ? halves[0].split(":") : [];
  const tailGroups = halves[1] ? halves[1].split(":") : [];
  const groups = headGroups.slice();
  if (halves.length > 1) {
    for (let i = headGroups.length + tailGroups.length; i < 8; i++) groups.push("0");
  }
  const network = groups
    .concat(tailGroups)
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""));
  return `${network.join(":")}::/64`;
}

const banlistSchema = z.array(z.string());

export function isIpInBanListString(identifer: string) {
  const rawBanListJson = process.env.IP_BANLIST || "[]";
  const banList = banlistSchema.parse(JSON.parse(rawBanListJson));
  if (banList.includes(identifer)) {
    logger.warn(`Found banned IP: ${identifer} in IP_BANLIST`);
    return true;
  }
  return false;
}