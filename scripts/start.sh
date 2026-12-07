#!/bin/sh
set -x

# Refuse to start with placeholder or short secrets: NEXTAUTH_SECRET signs the session cookie,
# CALENDSO_ENCRYPTION_KEY protects stored credentials and tokens. (The image is built with
# placeholders; real values have to be given to the container.) The server checks again on start.
check_secret() {
  name=$1
  value=$2
  howto=$3
  lower=$(printf '%s' "$value" | tr '[:upper:]' '[:lower:]')
  case "$lower" in
    ""|secret|changeme|change-me|placeholder|password|build-time-placeholder-do-not-use-at-run-time)
      echo "SECURITY: $name is not set or is a placeholder. Create one with: $howto" >&2
      exit 1
      ;;
  esac
  if [ "${#value}" -lt 32 ]; then
    echo "SECURITY: $name is too short (at least 32 characters). Create one with: $howto" >&2
    exit 1
  fi
}
# xtrace would print the secrets
set +x
check_secret NEXTAUTH_SECRET "$NEXTAUTH_SECRET" "openssl rand -base64 32"
check_secret CALENDSO_ENCRYPTION_KEY "$CALENDSO_ENCRYPTION_KEY" "openssl rand -base64 24"
set -x

# Replace the statically built BUILT_NEXT_PUBLIC_WEBAPP_URL with run-time NEXT_PUBLIC_WEBAPP_URL
# NOTE: if these values are the same, this will be skipped.
scripts/replace-placeholder.sh "$BUILT_NEXT_PUBLIC_WEBAPP_URL" "$NEXT_PUBLIC_WEBAPP_URL"

# Branding and legal links. An image built without build arguments for them carries the placeholders of
# the Dockerfile (keep the two lists in step); they are replaced by the container's environment or, when
# a variable is not set, by the default of packages/lib/constants.ts. An unset link becomes empty, which
# hides it. An image built with fixed values has no placeholders, and nothing is replaced.
set +x
brand() {
  scripts/replace-placeholder.sh "$1" "$2" --strict || exit 1
}
brand https://appoint-runtime-terms-url.invalid "$NEXT_PUBLIC_WEBSITE_TERMS_URL"
brand https://appoint-runtime-privacy-policy-url.invalid "$NEXT_PUBLIC_WEBSITE_PRIVACY_POLICY_URL"
brand https://appoint-runtime-help-url.invalid "$NEXT_PUBLIC_HELP_URL"
brand APPOINT_RUNTIME_COMPANY_NAME "${NEXT_PUBLIC_COMPANY_NAME:-kreskejo GmbH}"
brand appoint-runtime-support-mail-address@example.invalid "${NEXT_PUBLIC_SUPPORT_MAIL_ADDRESS:-support@example.com}"
brand APPOINT_RUNTIME_APP_NAME "${NEXT_PUBLIC_APP_NAME:-Appoint}"
brand /appoint-runtime-logo.svg "${NEXT_PUBLIC_LOGO:-/appoint-logo-word.svg}"
brand /appoint-runtime-logo-dark.svg "${NEXT_PUBLIC_LOGO_DARK:-/appoint-logo-word-black.svg}"
brand /appoint-runtime-logo-icon.svg "${NEXT_PUBLIC_LOGO_ICON:-/appoint-icon-white.svg}"
set -x

# No npx in the image (see the runner stage of the Dockerfile), so the hoisted binaries are called directly.
scripts/wait-for-it.sh ${DATABASE_HOST} -- echo "database is up"
# Prisma 7 takes the schema path and the database URL from its config file.
node_modules/.bin/prisma migrate deploy --config /calcom/packages/prisma/prisma.config.ts
node_modules/.bin/ts-node --transpile-only /calcom/scripts/seed-app-store.ts
yarn start
