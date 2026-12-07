# Stage "deps" ends with the installed dependencies. CI builds it on its own (`--target deps`): it is
# quick and it is where a broken install shows.
FROM --platform=$BUILDPLATFORM node:24-bookworm AS deps

WORKDIR /calcom

## If we want to read any ENV variable from .env file, we need to first accept and pass it as an argument to the Dockerfile
ARG NEXT_PUBLIC_LICENSE_CONSENT
# Branding and legal links: Next.js compiles NEXT_PUBLIC_* into the static files. Without build arguments
# the image is built with the placeholders below, and scripts/start.sh puts the values of the container's
# environment (or the defaults) in their place when the container starts. A build argument, even an empty
# one, fixes the value in the image instead; the container's environment then no longer changes it.
# scripts/start.sh has the same list of placeholders, keep the two in step.
ARG NEXT_PUBLIC_WEBSITE_TERMS_URL=https://appoint-runtime-terms-url.invalid
ARG NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL=https://appoint-runtime-privacy-policy-url.invalid
ARG NEXT_PUBLIC_COMPANY_NAME=APPOINT_RUNTIME_COMPANY_NAME
ARG NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS=appoint-runtime-support-mail-address@example.invalid
ARG NEXT_PUBLIC_APP_NAME=APPOINT_RUNTIME_APP_NAME
ARG NEXT_PUBLIC_LOGO=/appoint-runtime-logo.svg
ARG NEXT_PUBLIC_LOGO_DARK=/appoint-runtime-logo-dark.svg
ARG NEXT_PUBLIC_LOGO_ICON=/appoint-runtime-logo-icon.svg
ARG NEXT_PUBLIC_HELP_URL=https://appoint-runtime-help-url.invalid
ARG NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS
ARG CALCOM_TELEMETRY_DISABLED
ARG DATABASE_URL
# `next build` needs some value for these two. The defaults are placeholders that only exist in the build
# stages (the runner stage has neither variable) and that the server refuses to start with: the real
# values are given to the container at run time. Do not pass real secrets as build arguments, they
# would stay readable in the image history.
ARG NEXTAUTH_SECRET=build-time-placeholder-do-not-use-at-run-time
ARG CALENDSO_ENCRYPTION_KEY=build-time-placeholder-do-not-use-at-run-time
ARG MAX_OLD_SPACE_SIZE=6144
ARG NEXT_PUBLIC_API_V2_URL
ARG CSP_POLICY

## We need these variables as required by Next.js build to create rewrites
ARG NEXT_PUBLIC_SINGLE_ORG_SLUG
ARG ORGANIZATIONS_ENABLED

ENV NEXT_PUBLIC_WEBAPP_URL=http://NEXT_PUBLIC_WEBAPP_URL_PLACEHOLDER \
  NEXT_PUBLIC_API_V2_URL=$NEXT_PUBLIC_API_V2_URL \
  NEXT_PUBLIC_LICENSE_CONSENT=$NEXT_PUBLIC_LICENSE_CONSENT \
  NEXT_PUBLIC_WEBSITE_TERMS_URL=$NEXT_PUBLIC_WEBSITE_TERMS_URL \
  NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL=$NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL \
  NEXT_PUBLIC_COMPANY_NAME=$NEXT_PUBLIC_COMPANY_NAME \
  NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS=$NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS \
  NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME \
  NEXT_PUBLIC_LOGO=$NEXT_PUBLIC_LOGO \
  NEXT_PUBLIC_LOGO_DARK=$NEXT_PUBLIC_LOGO_DARK \
  NEXT_PUBLIC_LOGO_ICON=$NEXT_PUBLIC_LOGO_ICON \
  NEXT_PUBLIC_HELP_URL=$NEXT_PUBLIC_HELP_URL \
  NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS=$NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS \
  CALCOM_TELEMETRY_DISABLED=$CALCOM_TELEMETRY_DISABLED \
  DATABASE_URL=$DATABASE_URL \
  DATABASE_DIRECT_URL=$DATABASE_URL \
  NEXTAUTH_SECRET=${NEXTAUTH_SECRET} \
  CALENDSO_ENCRYPTION_KEY=${CALENDSO_ENCRYPTION_KEY} \
  NEXT_PUBLIC_SINGLE_ORG_SLUG=$NEXT_PUBLIC_SINGLE_ORG_SLUG \
  ORGANIZATIONS_ENABLED=$ORGANIZATIONS_ENABLED \
  NODE_OPTIONS=--max-old-space-size=${MAX_OLD_SPACE_SIZE} \
  BUILD_STANDALONE=true \
  CSP_POLICY=$CSP_POLICY

COPY package.json yarn.lock .yarnrc.yml playwright.config.ts turbo.json i18n.json ./
COPY .yarn ./.yarn
COPY apps/web ./apps/web
COPY apps/api/v2 ./apps/api/v2
COPY packages ./packages

RUN yarn config set httpTimeout 1200000
ENV TURBO_TELEMETRY_DISABLED=1
RUN npx turbo@2.11.11 prune --scope=@calcom/web --scope=@calcom/trpc --docker
# yarn only names the file with the output of a failed install script; print it, so the build log shows why.
RUN yarn install || { cat /tmp/xfs-*/build.log 2>/dev/null; exit 1; }

FROM deps AS builder
# Build and make embed servable from web/public/embed folder
RUN yarn workspace @calcom/trpc run build
RUN yarn --cwd packages/embeds/embed-core workspace @calcom/embed-core run build
RUN yarn --cwd apps/web workspace @calcom/web run copy-app-store-static
RUN yarn --cwd apps/web workspace @calcom/web run build
RUN rm -rf node_modules/.cache .yarn/cache apps/web/.next/cache

FROM node:24-bookworm AS builder-two

WORKDIR /calcom
ARG NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000

ENV NODE_ENV=production

COPY package.json .yarnrc.yml turbo.json i18n.json ./
COPY .yarn ./.yarn
COPY --from=builder /calcom/yarn.lock ./yarn.lock
COPY --from=builder /calcom/node_modules ./node_modules
# dev-only CLIs out of the runtime image (here, so the bytes never reach a runner layer):
# trigger.dev (CLI, devDependency of @calcom/features) with its bundled @depot/cli + esbuild, and
# the top-level esbuild binary — Go binaries with old toolchains (docker/grpc/stdlib CVEs), never
# executed by `next start`/start.sh.
RUN rm -rf node_modules/trigger.dev node_modules/@depot node_modules/@esbuild node_modules/esbuild
COPY --from=builder /calcom/packages ./packages
COPY --from=builder /calcom/apps/web ./apps/web
# seed/test/codegen-only packages out of the runtime image (HIGH CVEs fixed only in the next
# major): @faker-js/faker (imported only by *.test.ts / packages/lib/test), @snaplet/copycat (seed),
# @graphql-tools + @graphql-codegen + graphql-config (salesforce codegen.ts). Nothing at runtime imports them.
RUN find ./node_modules ./packages ./apps -type d \( -path '*/node_modules/@faker-js' -o -path '*/node_modules/@snaplet' \
    -o -path '*/node_modules/@graphql-tools' -o -path '*/node_modules/@graphql-codegen' -o -path '*/node_modules/graphql-config' \) \
    -prune -exec rm -rf {} +
COPY --from=builder /calcom/packages/prisma/schema.prisma ./prisma/schema.prisma
COPY scripts scripts
RUN chmod +x scripts/*

# Save value used during this build stage. If NEXT_PUBLIC_WEBAPP_URL and BUILT_NEXT_PUBLIC_WEBAPP_URL differ at
# run-time, then start.sh will find/replace static values again.
ENV NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  BUILT_NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL

RUN scripts/replace-placeholder.sh http://NEXT_PUBLIC_WEBAPP_URL_PLACEHOLDER ${NEXT_PUBLIC_WEBAPP_URL}

FROM node:24-bookworm-slim AS runner

WORKDIR /calcom

# slim runner + apt-get upgrade — the full node image ships ~414 Debian packages (ImageMagick,
# -dev headers, perl, openexr …) the app never loads; the native modules need only libc/libstdc++
# and libssl3 (Prisma engines). openssl/ca-certificates are therefore explicit.
# no npm/npx in the runtime image — start.sh calls node_modules/.bin directly. The bundled npm
# carried its own HIGH CVEs (tar, undici, brace-expansion) that only an npm release could fix.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends netcat-openbsd wget openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm

COPY --from=builder-two /calcom ./
ARG NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000
ENV NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL \
  BUILT_NEXT_PUBLIC_WEBAPP_URL=$NEXT_PUBLIC_WEBAPP_URL

# `yarn start` runs through Turborepo, which reports usage to its maker unless told not to.
ENV NODE_ENV=production \
  TURBO_TELEMETRY_DISABLED=1
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=30s --retries=5 \
  CMD wget --spider http://localhost:3000 || exit 1

CMD ["/calcom/scripts/start.sh"]
