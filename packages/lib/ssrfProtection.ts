import dns from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { IS_SELF_HOSTED } from "@calcom/lib/constants";
import logger from "@calcom/lib/logger";

const log: ReturnType<typeof logger.getSubLogger> = logger.getSubLogger({ prefix: ["ssrf-protection"] });

/**
 * SSRF protection helpers for server-side URL fetching
 *
 * Use when fetching user-controlled URLs (logos, avatars, webhooks) to prevent
 * access to internal networks and cloud metadata services
 */

const BLOCKED_IP_RANGES: readonly string[] = [
  "unspecified", // 0.0.0.0/8, ::/128
  "loopback", // 127.0.0.0/8, ::1/128
  "private", // 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
  "linkLocal", // 169.254.0.0/16, fe80::/10
  "uniqueLocal", // fc00::/7
  "carrierGradeNat", // 100.64.0.0/10 (RFC 6598)
  "reserved", // Documentation ranges (RFC 5737), etc.
  "benchmarking", // 198.18.0.0/15 (RFC 2544)
] as const;

// Cloud metadata endpoints (blocked even on self-hosted)
const CLOUD_METADATA_ENDPOINTS: string[] = [
  "169.254.169.254", // AWS/Azure/DigitalOcean/Oracle metadata
  "169.254.169.253", // Azure alternate
  "metadata.google.internal", // GCP metadata
  "metadata.google.com", // GCP alternate
];

const LOOPBACK_HOSTNAMES: string[] = ["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"];

// Hostnames blocked on Appoint SaaS (includes metadata + loopback)
const BLOCKED_HOSTNAMES: string[] = [...CLOUD_METADATA_ENDPOINTS, ...LOOPBACK_HOSTNAMES];

const CAL_AVATAR_PATH_REGEX = /^\/api\/avatar\/.+\.png$/;

const ERRORS = {
  HTTPS_ONLY: "Only HTTPS URLs are allowed",
  INVALID_PROTOCOL: "Only HTTP and HTTPS protocols are allowed",
  PRIVATE_IP: "Private IP address",
  PRIVATE_IP_DNS: "Hostname resolves to private IP",
  BLOCKED_HOSTNAME: "Blocked hostname",
  INVALID_URL: "Invalid URL format",
  NON_IMAGE_DATA_URL: "Non-image data URL",
} as const;

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

function stripIPv6Brackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

// Cloud metadata services by address. Blocked at connect time even when private networks are allowed.
const CLOUD_METADATA_ADDRESSES: readonly string[] = ["169.254.169.254", "169.254.169.253", "fd00:ec2::254"];

function embeddedIPv4(parts: number[], firstPartIndex: number): ipaddr.IPv4 {
  const high = parts[firstPartIndex];
  const low = parts[firstPartIndex + 1];
  return new ipaddr.IPv4([high >> 8, high & 0xff, low >> 8, low & 0xff]);
}

/**
 * True for every address the server must not connect to on behalf of a user: anything that is not
 * a public unicast address (loopback, private, link-local, CGNAT, multicast, broadcast, unspecified,
 * reserved, ...). IPv6 forms that carry an IPv4 address (mapped, IPv4-compatible, NAT64, 6to4) are
 * judged by the embedded address.
 */
export function isPrivateIP(ip: string): boolean {
  const cleanIp = stripIPv6Brackets(ip);

  if (!ipaddr.isValid(cleanIp)) {
    return true;
  }

  try {
    const addr = ipaddr.parse(cleanIp);

    if (addr.kind() === "ipv6") {
      const ipv6 = addr as ipaddr.IPv6;
      if (ipv6.isIPv4MappedAddress()) {
        return ipv6.toIPv4Address().range() !== "unicast";
      }
      const range = ipv6.range();
      const parts = ipv6.parts;
      // ::/96, the deprecated IPv4-compatible form (::127.0.0.1), includes :: and ::1
      if (parts.slice(0, 6).every((part) => part === 0)) {
        return true;
      }
      // NAT64 (64:ff9b::/96): the last 32 bits are the IPv4 destination
      if (range === "rfc6052") {
        return embeddedIPv4(parts, 6).range() !== "unicast";
      }
      // 6to4 (2002::/16): bits 16-48 are the IPv4 address of the relay target
      if (range === "6to4") {
        return embeddedIPv4(parts, 1).range() !== "unicast";
      }
      return range !== "unicast";
    }

    return addr.range() !== "unicast";
  } catch {
    // If parsing fails, treat as blocked for safety
    return true;
  }
}

function isCloudMetadataAddress(ip: string): boolean {
  try {
    let addr = ipaddr.parse(stripIPv6Brackets(ip));
    if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
      addr = (addr as ipaddr.IPv6).toIPv4Address();
    }
    return CLOUD_METADATA_ADDRESSES.some((blocked) => {
      const blockedAddr = ipaddr.parse(blocked);
      return blockedAddr.kind() === addr.kind() && blockedAddr.toNormalizedString() === addr.toNormalizedString();
    });
  } catch {
    return true;
  }
}

// E2E tests run their webhook and calendar receivers on the loopback interface.
export function isE2ELocalhostException(hostname: string): boolean {
  if (process.env.NEXT_PUBLIC_IS_E2E !== "1") return false;
  return hostname === "localhost" || hostname === "127.0.0.1";
}

// Operators of a self-hosted instance may allow private and loopback targets (internal webhooks).
export function arePrivateNetworksAllowed(): boolean {
  return IS_SELF_HOSTED && process.env.SSRF_ALLOW_PRIVATE_NETWORKS === "true";
}

/**
 * Decides whether the server may open a connection to `address`, the address a socket is about to
 * connect to. `hostname` is the name the address was resolved from (or the literal itself).
 */
export function isAddressAllowedForOutboundRequest(address: string, hostname?: string): boolean {
  if (hostname !== undefined && isE2ELocalhostException(hostname)) return true;
  if (!ipaddr.isValid(stripIPv6Brackets(address))) return false;
  if (isCloudMetadataAddress(address)) return false;
  if (arePrivateNetworksAllowed()) return true;
  return !isPrivateIP(address);
}

// Check if hostname is a blocked cloud metadata endpoint or localhost
export function isBlockedHostname(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);
  return BLOCKED_HOSTNAMES.includes(normalized);
}

// Check if hostname is a cloud metadata endpoint (blocked even on self-hosted)
function isCloudMetadataEndpoint(hostname: string): boolean {
  const normalized = normalizeHostname(hostname);
  return CLOUD_METADATA_ENDPOINTS.includes(normalized);
}

export interface SSRFValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Core validation logic shared by sync and async versions
 * Returns SSRFValidationResult if validation completes, or { url } if DNS check is needed
 */
function validateUrlCore(urlString: string): SSRFValidationResult | { url: URL } {
  // Data URLs with image/* are safe (no network fetch)
  if (urlString.startsWith("data:image/")) {
    return { isValid: true };
  }

  if (urlString.startsWith("data:")) {
    return { isValid: false, error: ERRORS.NON_IMAGE_DATA_URL };
  }

  if (CAL_AVATAR_PATH_REGEX.test(urlString)) {
    return { isValid: true };
  }

  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return { isValid: false, error: ERRORS.INVALID_URL };
  }

  // E2E tests: allow localhost only
  if (isE2ELocalhostException(url.hostname)) {
    return { isValid: true };
  }

  // Always block cloud metadata endpoints (even self-hosted may run on AWS/GCP/Azure)
  const literalHost = stripIPv6Brackets(url.hostname);
  if (isCloudMetadataEndpoint(url.hostname) || (ipaddr.isValid(literalHost) && isCloudMetadataAddress(literalHost))) {
    return { isValid: false, error: ERRORS.BLOCKED_HOSTNAME };
  }

  // Self-hosted: plain HTTP is allowed, since internal tools often have no certificate.
  // Still restrict to HTTP/HTTPS protocols only (no file://, ftp://, etc.)
  if (IS_SELF_HOSTED) {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { isValid: false, error: ERRORS.INVALID_PROTOCOL };
    }
    // Every user of the instance can make the server send requests (webhooks, calendar feeds,
    // CalDAV). Reaching private and loopback addresses is therefore something the operator has to
    // switch on, for example to deliver webhooks to a service in the same network.
    if (process.env.SSRF_ALLOW_PRIVATE_NETWORKS === "true") {
      return { isValid: true };
    }
  } else if (url.protocol !== "https:") {
    return { isValid: false, error: ERRORS.HTTPS_ONLY };
  }

  if (isBlockedHostname(url.hostname)) {
    return { isValid: false, error: ERRORS.BLOCKED_HOSTNAME };
  }

  // Check if hostname is an IP address and if it's private
  const hostnameForIPCheck = stripIPv6Brackets(url.hostname);
  if (ipaddr.isValid(hostnameForIPCheck) && isPrivateIP(hostnameForIPCheck)) {
    return { isValid: false, error: ERRORS.PRIVATE_IP };
  }

  return { url };
}

/**
 * Async SSRF validation: resolves the hostname and checks all IPs against private ranges.
 * On its own this does NOT stop DNS rebinding or redirects: whoever fetches the URL afterwards
 * resolves the name again. Make the request with `safeFetch` (ssrfSafeFetch.ts), which checks the
 * address the socket connects to.
 */
export async function validateUrlForSSRF(urlString: string): Promise<SSRFValidationResult> {
  const result = validateUrlCore(urlString);

  if ("isValid" in result) {
    return result;
  }

  // DNS rebinding protection: resolve IPs and check each one
  try {
    const addresses = await dns.lookup(result.url.hostname, { all: true });
    for (const { address } of addresses) {
      if (isPrivateIP(address)) {
        return { isValid: false, error: ERRORS.PRIVATE_IP_DNS };
      }
    }
  } catch {
    // A failed lookup is not treated as a refusal here. This check is an early, friendly answer
    // only: the name is resolved again when the request is made. The binding check is the one in
    // ssrfSafeFetch.ts, at the moment the connection is opened, and it fails closed.
  }

  return { isValid: true };
}

/**
 * Sync SSRF validation for Zod schemas (no DNS check)
 * Does not protect against DNS rebinding - use async version when possible
 */
export function validateUrlForSSRFSync(urlString: string): SSRFValidationResult {
  const result = validateUrlCore(urlString);

  if ("isValid" in result) {
    return result;
  }

  return { isValid: true };
}

// Check if URL belongs to the same origin as the webapp (trusted internal URL)
export function isTrustedInternalUrl(url: string, webappUrl: string): boolean {
  try {
    return new URL(url).origin === new URL(webappUrl).origin;
  } catch {
    return false;
  }
}

// Sanitize URL for logging - removes query params and credentials that may contain secrets
function sanitizeUrlForLog(urlString: string): string {
  try {
    const url = new URL(urlString);
    // Only log origin + pathname, exclude query params, hash, and credentials
    return `${url.origin}${url.pathname}`.substring(0, 100);
  } catch {
    // If URL parsing fails, truncate and redact potential secrets
    return `${urlString.substring(0, 50).replace(/[?#].*$/, "")}...`;
  }
}

// Log blocked SSRF attempts for security monitoring and incident response
export function logBlockedSSRFAttempt(url: string, reason: string, context?: Record<string, unknown>): void {
  log.warn("SSRF attempt blocked", {
    url: sanitizeUrlForLog(url),
    reason,
    ...context,
  });
}
