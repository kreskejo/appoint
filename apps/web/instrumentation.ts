import * as Sentry from "@sentry/nextjs";
import { type Instrumentation } from "next";

import { checkE2EFlag } from "./lib/e2eFlagGuard";
import { checkStartupSecrets } from "./lib/startupSecretsGuard";

function guardAgainstE2EFlag() {
  // The first read is replaced by the bundler with the build-time value; the computed key is not.
  const runTimeKey = ["NEXT_PUBLIC", "IS", "E2E"].join("_");
  const verdict = checkE2EFlag({
    nodeEnv: process.env.NODE_ENV,
    buildTimeFlag: process.env.NEXT_PUBLIC_IS_E2E,
    runTimeFlag: process.env[runTimeKey],
    // run-time value first: the image is built with a placeholder URL
    webappUrl: process.env[["NEXT_PUBLIC", "WEBAPP", "URL"].join("_")] || process.env.NEXT_PUBLIC_WEBAPP_URL,
    allowInProduction: process.env.ALLOW_E2E_FLAG_IN_PRODUCTION,
  });
  if (verdict.action === "ok") return;

  const banner = "=".repeat(100);
  console.error(`\n${banner}\nSECURITY WARNING: ${verdict.message}\n${banner}\n`);
  if (verdict.action === "refuse") {
    // Throwing alone leaves the decision to the framework; a server in this state must not serve.
    // Read indirectly: this file is also compiled for the edge runtime, which has no process.exit.
    const exit: unknown = process.env.NEXT_RUNTIME === "nodejs" ? Reflect.get(process, "exit") : undefined;
    if (typeof exit === "function") exit.call(process, 1);
    throw new Error(verdict.message);
  }
}

function guardAgainstWeakSecrets() {
  // Only the Node.js server holds the secrets; the edge bundle of this file has nothing to check.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const verdict = checkStartupSecrets({
    nodeEnv: process.env.NODE_ENV,
    nextPhase: process.env.NEXT_PHASE,
    // read with computed keys, so that the values of the build are never compiled in
    nextAuthSecret: process.env[["NEXTAUTH", "SECRET"].join("_")],
    encryptionKey: process.env[["CALENDSO", "ENCRYPTION", "KEY"].join("_")],
  });
  if (verdict.ok) return;

  const banner = "=".repeat(100);
  const message = `Refusing to start: ${verdict.problems.join(" ")}`;
  console.error(`\n${banner}\nSECURITY: ${message}\n${banner}\n`);
  const exit: unknown = Reflect.get(process, "exit");
  if (typeof exit === "function") exit.call(process, 1);
  throw new Error(message);
}

export async function register() {
  guardAgainstE2EFlag();
  guardAgainstWeakSecrets();
  if (process.env.NODE_ENV === "production") {
    if (process.env.NEXT_PUBLIC_SENTRY_DSN && process.env.NEXT_RUNTIME === "nodejs") {
      await import("./sentry.server.config");
    }
    if (process.env.NEXT_PUBLIC_SENTRY_DSN && process.env.NEXT_RUNTIME === "edge") {
      await import("./sentry.edge.config");
    }
  }
}

export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
  if (process.env.NODE_ENV === "production") {
    Sentry.captureRequestError(err, request, context);
  }
};
