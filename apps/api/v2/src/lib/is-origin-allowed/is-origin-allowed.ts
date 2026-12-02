/** Longer values are no origin or redirect URI anybody registered; they are refused without matching. */
export const MAX_ORIGIN_LENGTH = 2048;

export function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  if (typeof origin !== "string" || origin.length > MAX_ORIGIN_LENGTH) {
    return false;
  }
  return allowedOrigins.some((allowedOrigin) => {
    if (allowedOrigin.includes("*")) {
      return matchesWildcard(origin, allowedOrigin);
    }
    return origin === allowedOrigin;
  });
}

/**
 * `*` stands for any run of characters, as before. The pattern used to be turned into a regular
 * expression with one `.*` per wildcard, and a pattern with several wildcards made the regex engine
 * backtrack for minutes on a long caller-supplied value. Here the literal parts are located one after
 * the other from left to right, which gives the same answer and takes time linear in the input per part.
 */
function matchesWildcard(value: string, pattern: string): boolean {
  const parts = pattern.split("*");
  const first = parts[0];
  const last = parts[parts.length - 1];

  if (!value.startsWith(first)) return false;
  let position = first.length;
  const end = value.length - last.length;
  if (end < position || !value.endsWith(last)) return false;

  for (const part of parts.slice(1, -1)) {
    if (!part) continue;
    const found = value.indexOf(part, position);
    if (found === -1 || found + part.length > end) return false;
    position = found + part.length;
  }
  return true;
}
