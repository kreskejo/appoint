/**
 * Redaction for everything API v2 writes to its log: request and response bodies, headers, URLs.
 *
 * The decision is made by key name, case-insensitively and without regard to `-` and `_`, at any depth,
 * and also inside strings that hold JSON. packages/lib/redactSensitiveData.ts does the same for the web
 * app with an exact key list; API v2 cannot import it and its bodies carry more spellings (headers,
 * OAuth form fields, DTO names), so the match here is by part of the key.
 */
export const REDACTED = "[REDACTED]";

/** A key is sensitive when its normalized name contains one of these … */
const SENSITIVE_KEY_PARTS = [
  "password",
  "passwd",
  "secret",
  "token",
  "authorization",
  "cookie",
  "apikey",
  "privatekey",
  "credential",
  "signature",
  "codeverifier",
];
/** … or is exactly one of these. */
const SENSITIVE_KEYS = new Set([
  "key",
  "code",
  "auth",
  "hash",
  "state",
  "sid",
  "jwt",
  "bearer",
  "otp",
  "totp",
]);

const MAX_DEPTH = 12;
const MAX_LOGGED_STRING = 8192;

export function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-_\s]/g, "");
  if (SENSITIVE_KEYS.has(normalized)) return true;
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part));
}

function redactString(value: string, depth: number): string {
  const trimmed = value.trimStart();
  if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && value.length <= 1_000_000) {
    try {
      return JSON.stringify(redactDeep(JSON.parse(value), depth + 1));
    } catch {
      // not JSON, treated as text below
    }
  }
  return value.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${REDACTED}`);
}

/** A copy of `value` in which the value of every sensitive key is replaced. The input is not changed. */
export function redactDeep(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactString(value, depth);
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[Truncated]";
  if (seen.has(value)) return "[Circular]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((entry) => redactDeep(entry, depth + 1, seen));
  }
  if (value instanceof Date) return value;
  if (Buffer.isBuffer(value)) return "[Buffer]";
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message, depth),
      stack: value.stack ? redactString(value.stack, depth) : undefined,
    };
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    result[key] =
      isSensitiveKey(key) && entry !== undefined && entry !== null
        ? REDACTED
        : redactDeep(entry, depth + 1, seen);
  }
  return result;
}

/** JSON of the redacted value for a log line, cut to a bounded length. */
export function redactedJson(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(redactDeep(value)) ?? "{}";
  } catch {
    return "[Unserializable]";
  }
  return text.length > MAX_LOGGED_STRING
    ? `${text.slice(0, MAX_LOGGED_STRING)}… [${text.length - MAX_LOGGED_STRING} more characters]`
    : text;
}

/** Keeps the scheme of an Authorization header ("Bearer", "Basic") and drops the credential. */
export function redactAuthorizationHeader(value: string | string[] | undefined): string | undefined {
  const header = Array.isArray(value) ? value[0] : value;
  if (!header) return undefined;
  const scheme = /^(\S+)\s+\S/.exec(header)?.[1];
  return scheme ? `${scheme} ${REDACTED}` : REDACTED;
}

/** Redacts the values of sensitive query parameters (OAuth `code` and `state`, tokens) in a URL. */
export function redactUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return url;
  const query = url
    .slice(queryStart + 1)
    .split("&")
    .map((pair) => {
      const separator = pair.indexOf("=");
      if (separator === -1) return pair;
      let name = pair.slice(0, separator);
      try {
        name = decodeURIComponent(name);
      } catch {
        // keep the raw name
      }
      return isSensitiveKey(name.replace(/\[.*$/, "")) ? `${pair.slice(0, separator)}=${REDACTED}` : pair;
    })
    .join("&");
  return `${url.slice(0, queryStart)}?${query}`;
}
