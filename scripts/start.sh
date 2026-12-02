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

# No npx in the image (see the runner stage of the Dockerfile), so the hoisted binaries are called directly.
scripts/wait-for-it.sh ${DATABASE_HOST} -- echo "database is up"
# Prisma 7 takes the schema path and the database URL from its config file.
node_modules/.bin/prisma migrate deploy --config /calcom/packages/prisma/prisma.config.ts
node_modules/.bin/ts-node --transpile-only /calcom/scripts/seed-app-store.ts
yarn start
