/**
 * NEXT_PUBLIC_IS_E2E exists for the browser tests. It switches off rate limiting, the Turnstile check,
 * the admin password/2FA requirement and the loopback block of the outbound-request guard. A server
 * that real users reach must never run with it, and because the value is compiled into the bundle at
 * build time, an image built with the flag keeps it no matter what the run-time environment says.
 *
 * The browser tests themselves run a production build (`next start`) with the flag, against
 * http://localhost:3000. So the rule is:
 *  - flag set, production mode, public URL on this machine (localhost, loopback, *.localhost, *.local):
 *    start, with a loud warning;
 *  - flag set, production mode, any other public URL: refuse to start, unless the operator sets
 *    ALLOW_E2E_FLAG_IN_PRODUCTION=1 on purpose.
 */
export type E2EFlagVerdict = { action: "ok" } | { action: "warn" | "refuse"; message: string };

function isLocalUrl(value: string | undefined) {
  if (!value) return false;
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return (
      host === "localhost" ||
      host === "::1" ||
      /^127(\.\d{1,3}){3}$/.test(host) ||
      host.endsWith(".localhost") ||
      host.endsWith(".local")
    );
  } catch {
    return false;
  }
}

export function checkE2EFlag({
  nodeEnv,
  buildTimeFlag,
  runTimeFlag,
  webappUrl,
  allowInProduction,
}: {
  nodeEnv: string | undefined;
  /** The value compiled into the bundle */
  buildTimeFlag: string | undefined;
  /** The value in the environment of the running process */
  runTimeFlag: string | undefined;
  webappUrl: string | undefined;
  allowInProduction: string | undefined;
}): E2EFlagVerdict {
  if (nodeEnv !== "production") return { action: "ok" };
  if (!buildTimeFlag && !runTimeFlag) return { action: "ok" };

  const where = buildTimeFlag ? "compiled into this build" : "set in the environment of this process";
  const consequences =
    "Rate limits (login, 2FA codes, password reset, sign-up, booking), the Turnstile check, the admin " +
    "password/2FA requirement and the loopback block for outbound requests are SWITCHED OFF.";

  if (isLocalUrl(webappUrl) || allowInProduction === "1" || allowInProduction === "true") {
    return {
      action: "warn",
      message: `NEXT_PUBLIC_IS_E2E is ${where}. ${consequences} This is only acceptable for the browser tests. Never expose this server to users.`,
    };
  }

  return {
    action: "refuse",
    message:
      `NEXT_PUBLIC_IS_E2E is ${where} and the public URL (${webappUrl || "unset"}) is not a local address. ` +
      `${consequences} Refusing to start. ` +
      (buildTimeFlag
        ? "Rebuild without NEXT_PUBLIC_IS_E2E (the value is fixed at build time)."
        : "Remove NEXT_PUBLIC_IS_E2E from the environment.") +
      " To run the browser tests against a non-local URL set ALLOW_E2E_FLAG_IN_PRODUCTION=1.",
  };
}
