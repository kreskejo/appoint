/**
 * NEXTAUTH_SECRET signs the session cookie, CALENDSO_ENCRYPTION_KEY encrypts stored credentials and
 * is the key of several HMACs and tokens. With a placeholder or a short value anyone can forge a
 * session or a token. The Docker image is BUILT with placeholders (the build needs some value), so
 * the check belongs to the start of the server, not to the build.
 */
export const BUILD_TIME_SECRET_PLACEHOLDER = "build-time-placeholder-do-not-use-at-run-time";
export const MIN_SECRET_LENGTH = 32;

const PLACEHOLDERS: readonly string[] = [
  "secret",
  "changeme",
  "change-me",
  "placeholder",
  "password",
  "nextauth_secret",
  "calendso_encryption_key",
  BUILD_TIME_SECRET_PLACEHOLDER,
];

export type StartupSecretsVerdict = { ok: true } | { ok: false; problems: string[] };

function problemOf(name: string, value: string | undefined, howTo: string): string | null {
  const secret = (value ?? "").trim();
  if (!secret) return `${name} is not set. Create one with: ${howTo}`;
  if (PLACEHOLDERS.includes(secret.toLowerCase())) {
    return `${name} is a placeholder value. Create a real one with: ${howTo}`;
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    return `${name} is too short (${secret.length} characters, at least ${MIN_SECRET_LENGTH} are required). Create one with: ${howTo}`;
  }
  if (new Set(secret).size < 8) {
    return `${name} consists of only a few different characters. Create a random one with: ${howTo}`;
  }
  return null;
}

export function checkStartupSecrets({
  nodeEnv,
  nextPhase,
  nextAuthSecret,
  encryptionKey,
}: {
  nodeEnv: string | undefined;
  /** NEXT_PHASE: "phase-production-build" while `next build` runs */
  nextPhase: string | undefined;
  nextAuthSecret: string | undefined;
  encryptionKey: string | undefined;
}): StartupSecretsVerdict {
  if (nodeEnv !== "production") return { ok: true };
  if (nextPhase === "phase-production-build") return { ok: true };

  const problems = [
    problemOf("NEXTAUTH_SECRET", nextAuthSecret, "openssl rand -base64 32"),
    problemOf("CALENDSO_ENCRYPTION_KEY", encryptionKey, "openssl rand -base64 24"),
  ].filter((problem): problem is string => problem !== null);

  return problems.length === 0 ? { ok: true } : { ok: false, problems };
}
