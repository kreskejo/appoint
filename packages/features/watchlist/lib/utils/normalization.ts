import { emailRegex } from "@calcom/lib/emailSchema";

/**
 * Centralized normalization utilities for emails and domains
 *
 */

/**
 * Normalizes an email address for consistent comparison
 *
 * Rules applied:
 * 1. Convert to lowercase
 * 2. Trim whitespace
 * 3. Validate basic email format
 *
 * @param email - Raw email address
 * @returns Normalized email address
 * @throws Error if email format is invalid
 */
export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();

  if (!emailRegex.test(normalized)) {
    throw new Error(`Invalid email format: ${email}`);
  }
  return normalized;
}

/**
 * Normalizes a domain for consistent comparison
 *
 * Rules applied:
 * 1. Convert to lowercase
 * 2. Trim whitespace
 * 3. Remove @ prefix if present
 * 4. Preserve *. prefix for wildcard domains
 *
 * Note: Domains are stored without @ prefix (e.g., mail.google.com, example.co.uk)
 * Wildcard matching is configurable:
 * - `*.cal.com` blocks all subdomains (app.cal.com, sub.app.cal.com, etc.)
 * - `cal.com` only blocks exact matches
 *
 * @param domain - Raw domain (with or without @ prefix, with or without *. prefix)
 * @returns Normalized domain without @ prefix
 */
export function normalizeDomain(domain: string): string {
  let normalized = domain.trim().toLowerCase();

  if (normalized.startsWith("@")) {
    normalized = normalized.slice(1);
  }

  // Check for wildcard prefix and validate the domain part separately
  let isWildcard = false;
  let domainToValidate = normalized;

  if (normalized.startsWith("*.")) {
    isWildcard = true;
    domainToValidate = normalized.slice(2); // Remove "*." for validation
  }

  const domainRegex =
    /^[a-zA-Z0-9\u00a1-\uffff]([a-zA-Z0-9\u00a1-\uffff-]*[a-zA-Z0-9\u00a1-\uffff])?(\.[a-zA-Z0-9\u00a1-\uffff]([a-zA-Z0-9\u00a1-\uffff-]*[a-zA-Z0-9\u00a1-\uffff])?)*$/;
  if (!domainRegex.test(domainToValidate)) {
    throw new Error(`Invalid domain format: ${domain}`);
  }

  return isWildcard ? `*.${domainToValidate}` : domainToValidate;
}

/**
 * Extracts and normalizes domain from an email address
 *
 * @param email - Email address
 * @returns Normalized domain without @ prefix
 */
export function extractDomainFromEmail(email: string): string {
  const normalizedEmail = normalizeEmail(email);
  const domain = normalizedEmail.split("@")[1];

  if (!domain) {
    throw new Error(`Could not extract domain from email: ${email}`);
  }

  return normalizeDomain(domain);
}

/**
 * Normalizes a username for consistent comparison
 *
 * Rules applied:
 * 1. Convert to lowercase
 * 2. Trim whitespace
 *
 * @param username - Raw username
 * @returns Normalized username
 */
export function normalizeUsername(username: string): string {
  if (!username || typeof username !== "string") {
    throw new Error("Invalid username: must be a non-empty string");
  }

  return username.trim().toLowerCase();
}

/**
 * Gets the wildcard pattern that could match a given domain.
 * Used to check if a wildcard entry (*.domain.com) would block this domain.
 *
 * Every parent domain gets a pattern, so that an entry for a domain also covers sub-domains of any
 * depth (the entry `*.bad.example` has to be found for `x.y.bad.example` too). Parents that are a
 * single label (`*.com`) are left out.
 *
 * Example:
 * - Input: "app.cal.com" -> Output: ["*.cal.com"]
 * - Input: "x.y.cal.com" -> Output: ["*.y.cal.com", "*.cal.com"]
 * - Input: "cal.com" -> Output: [] (parent would be just "com")
 * - Input: "example.co.uk" -> Output: ["*.co.uk"]
 *
 * @param domain - Normalized domain (without @ prefix)
 * @returns Wildcard patterns from the closest parent to the furthest, or empty if no valid parent domain
 */
export function getWildcardPatternsForDomain(domain: string): string[] {
  const patterns: string[] = [];
  let rest = domain;
  // 10 levels are far more than any real mail domain has; the loop is bounded for odd input
  for (let depth = 0; depth < 10; depth++) {
    const firstDotIndex = rest.indexOf(".");
    if (firstDotIndex === -1 || firstDotIndex === rest.length - 1) break;
    rest = rest.slice(firstDotIndex + 1);
    // Only parents with at least one dot (e.g., "cal.com" not "com")
    if (!rest.includes(".")) break;
    patterns.push(`*.${rest}`);
  }
  return patterns;
}

/**
 * The address without a "+tag" in its local part (user+anything@example.com -> user@example.com).
 * A blocked address must not get around the block by adding a tag.
 */
export function stripEmailPlusTag(normalizedEmail: string): string {
  const atIndex = normalizedEmail.lastIndexOf("@");
  if (atIndex <= 0) return normalizedEmail;
  const local = normalizedEmail.slice(0, atIndex);
  const plusIndex = local.indexOf("+");
  if (plusIndex <= 0) return normalizedEmail;
  return `${local.slice(0, plusIndex)}${normalizedEmail.slice(atIndex)}`;
}

/** The values an EMAIL entry may have to block this address: the address itself and its tag-less form. */
export function getEmailLookupVariants(normalizedEmail: string): string[] {
  const withoutTag = stripEmailPlusTag(normalizedEmail);
  return withoutTag === normalizedEmail ? [normalizedEmail] : [normalizedEmail, withoutTag];
}

/**
 * Checks if a domain matches a watchlist entry value.
 * Supports both exact matching and wildcard matching.
 *
 * - Exact match: "cal.com" only matches "cal.com"
 * - Wildcard match: "*.cal.com" matches "app.cal.com", "sub.app.cal.com", etc.
 *
 * @param emailDomain - The domain extracted from an email (e.g., "app.cal.com")
 * @param watchlistValue - The value from the watchlist entry (e.g., "cal.com" or "*.cal.com")
 * @returns true if the domain matches the watchlist entry
 */
export function domainMatchesWatchlistEntry(emailDomain: string, watchlistValue: string): boolean {
  const normalizedEmailDomain = emailDomain.toLowerCase();
  const normalizedWatchlistValue = watchlistValue.toLowerCase();

  // Check for wildcard pattern
  if (normalizedWatchlistValue.startsWith("*.")) {
    const baseDomain = normalizedWatchlistValue.slice(2); // Remove "*." prefix
    // Check if emailDomain is a subdomain of baseDomain
    // e.g., "app.cal.com" ends with ".cal.com" (subdomain of cal.com)
    return normalizedEmailDomain.endsWith(`.${baseDomain}`);
  }

  // Exact match
  return normalizedEmailDomain === normalizedWatchlistValue;
}
