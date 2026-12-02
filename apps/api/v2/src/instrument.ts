import { getEnv } from "@/env";
import * as Sentry from "@sentry/nestjs";
import { nodeProfilingIntegration } from "@sentry/profiling-node";

if (process.env.SENTRY_DSN) {
  // Ensure to call this before requiring any other modules!
  Sentry.init({
    dsn: getEnv("SENTRY_DSN"),
    integrations: [nodeProfilingIntegration(), Sentry.prismaIntegration()],
    // Performance Monitoring
    tracesSampleRate: getEnv("SENTRY_TRACES_SAMPLE_RATE") ?? 1.0, //  Capture 100% of the transactions
    // Profiles are taken for sampled traces; the rate decides per process whether profiling is on.
    profileSessionSampleRate: getEnv("SENTRY_PROFILES_SAMPLE_RATE") ?? 1.0,
    profileLifecycle: "trace",
  });
}
