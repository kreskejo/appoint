#!/usr/bin/env bash
# Runs the checks of .github/workflows/ci.yml on this machine.
#
#   scripts/ci-local.sh                 audit, lint, types and unit tests
#   scripts/ci-local.sh all             the above and the API and browser tests
#   scripts/ci-local.sh lint unit       only the named stages
#
# Stages: audit lint types unit api browser
#
# The API and the browser tests get a database, Redis and a mail catcher of their own in Docker and
# remove them when they are done. Linux only: the containers use the network of the machine. Their
# settings are passed in the environment, which wins over `.env`; the file itself is never written.
# Whatever else your `.env` sets still reaches the build of the browser tests.
#
# The test runners start one process per processor by default, each of them a gigabyte or more. That
# has taken a machine with 24 processors down. So:
#   CI_LOCAL_MEMORY    total budget for a stage and its containers, e.g. 8G (default 70 % of
#                      available RAM). Requires systemd unless explicitly disabled with 0.
#   CI_LOCAL_WORKERS   concurrent workers (default one per 5 GiB of budget, between 1 and 4).
set -euo pipefail
cd "$(dirname "$0")/.."

available_kb=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
memory="${CI_LOCAL_MEMORY:-$((available_kb * 7 / 10))K}"
budget=$(numfmt --from=iec "$memory")
by_memory=$(( (budget > 0 ? budget : available_kb * 1024) / (5 * 1024 ** 3) ))
workers="${CI_LOCAL_WORKERS:-$((by_memory < 1 ? 1 : by_memory > 4 ? 4 : by_memory))}"
[[ "$workers" =~ ^[1-9][0-9]*$ ]] || { echo "CI_LOCAL_WORKERS must be a positive integer" >&2; exit 1; }
export CI_LOCAL_MEMORY="$memory" CI_LOCAL_WORKERS="$workers"
export RAYON_NUM_THREADS="$workers" GOMAXPROCS="$workers" TURBO_CONCURRENCY="$workers"

# Fixed service ports are local to this machine. Another invocation owns its own containers.
cleanup() {
  local ids
  ids=$(docker ps -aq --filter "label=appoint.ci.run=$CI_LOCAL_RUN" 2>/dev/null || true)
  [ -z "$ids" ] || docker rm -fv $ids >/dev/null 2>&1 || true
}

# The services use the network of this machine and listen on 127.0.0.1 only. Published ports of a
# Docker bridge would be open to the local network, with a database that asks for no password, and
# they are out of reach where a VPN takes the route to Docker's network.
start() { # name memory-limit [arguments of docker run] image [arguments of the image]
  local name="appoint-ci-$1" limit="$2"
  shift 2
  docker run -d --rm --name "$name" --label "appoint.ci.run=$CI_LOCAL_RUN" --network host \
    --memory="$limit" --memory-swap="$limit" --cpus=1 "$@" >/dev/null
}

# On its own port, so that a development database on 5450 can keep running.
database() {
  local port=5460
  start postgres 640m -e POSTGRES_USER=postgres -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=calendso \
    postgres:16 -c listen_addresses=127.0.0.1 -c port=$port
  # Asked over TCP: while the image sets itself up, a first server answers on the socket only and is
  # stopped again.
  local deadline=$((SECONDS + 60))
  until docker exec appoint-ci-postgres pg_isready -h 127.0.0.1 -p $port -U postgres >/dev/null 2>&1; do
    (( SECONDS < deadline )) || { echo "CI database did not become ready" >&2; return 1; }
    sleep 1
  done
  export DATABASE_URL=postgresql://postgres:@127.0.0.1:$port/calendso
  export DATABASE_DIRECT_URL=$DATABASE_URL DATABASE_READ_URL=$DATABASE_URL DATABASE_WRITE_URL=$DATABASE_URL
  export INSIGHTS_DATABASE_URL=$DATABASE_URL
  yarn workspace @calcom/prisma db-deploy
  yarn db-seed
}

# The compiler and the builds are one process each and need the room; the tests are many processes.
big_heap() { export NODE_OPTIONS="--max-old-space-size=8192"; }
small_heap() { export NODE_OPTIONS="--max-old-space-size=4096"; }

audit() {
  yarn npm audit --all --recursive --severity high --ignore 1243066
}

lint() {
  yarn lint
}

types() {
  big_heap
  yarn prisma generate
  (cd packages/trpc && yarn tsc --project tsconfig.server.json)
  (cd apps/web && yarn tsc --noEmit)
  (cd packages/app-store && yarn run -T tsc --noEmit)
}

unit() {
  small_heap
  yarn prisma generate
  TZ=UTC yarn test --maxWorkers="$workers"
}

api() {
  start redis 128m redis:7-alpine redis-server --bind 127.0.0.1 --port 6389
  export REDIS_URL=redis://127.0.0.1:6389
  database
  small_heap
  VITEST_MODE=integration yarn vitest run --maxWorkers="$workers"
  big_heap
  yarn workspace @calcom/api-v2 dev:build
  small_heap
  (cd apps/api/v2 && yarn jest --maxWorkers="$workers")
  (cd apps/api/v2 && NODE_OPTIONS="$NODE_OPTIONS --experimental-vm-modules" \
    yarn jest --ci --forceExit --config ./jest-e2e.ts --maxWorkers="$workers")
}

browser() {
  start mailhog 128m -e MH_SMTP_BIND_ADDR=127.0.0.1:1025 -e MH_API_BIND_ADDR=127.0.0.1:8025 \
    -e MH_UI_BIND_ADDR=127.0.0.1:8025 mailhog/mailhog:latest
  database
  export NEXT_PUBLIC_WEBAPP_URL=http://localhost:3000 NEXTAUTH_URL=http://localhost:3000
  # Throwaway values for the test instance only. The key has exactly 32 characters, as AES-256 needs.
  export NEXTAUTH_SECRET=ci-only-nextauth-secret-not-used-anywhere-else
  export CALENDSO_ENCRYPTION_KEY=ci-only-encryption-key-012345678
  export EMAIL_FROM=notifications@example.com EMAIL_SERVER_HOST=localhost EMAIL_SERVER_PORT=1025
  export NEXT_PUBLIC_IS_E2E=1 E2E_TEST_MAILHOG_ENABLED=1 PLAYWRIGHT_HEADLESS=1
  big_heap
  yarn playwright install chromium
  CIRCLE_NODE_TOTAL=$((workers + 1)) yarn build --concurrency="$workers"
  # CI=true gives every test two retries and makes Playwright start its own server.
  CI=true yarn playwright test --project=@calcom/web --max-failures=0 --workers="$workers"
}

is_stage() {
  case "$1" in
    audit | lint | types | unit | api | browser) return 0 ;;
    *) return 1 ;;
  esac
}

# The script calls itself with `--stage` for every stage: a process of its own can be given a memory
# limit, a failing step ends it, and what it exports (the test database above all) stays with it.
if [ "${1:-}" = --stage ]; then
  "$2"
  exit 0
fi

stages=("$@")
[ ${#stages[@]} -eq 0 ] && stages=(audit lint types unit)
[ "${stages[0]}" = all ] && stages=(audit lint types unit api browser)
for stage in "${stages[@]}"; do
  is_stage "$stage" || {
    echo "Unknown stage: $stage" >&2
    exit 2
  }
done

export CI_LOCAL_RUN="$$-$(date +%s)"
run=()
if (( budget > 0 )); then
  systemd-run --user --scope -q true || { echo "Cannot enforce CI_LOCAL_MEMORY without a user systemd scope" >&2; exit 1; }
  run=(systemd-run --user --scope -q -p MemorySwapMax=0)
fi
echo "Up to $workers workers per test runner. Stage memory budget: $memory (0 disables the stage limit)."

trap cleanup EXIT
results=()
failed=0
for stage in "${stages[@]}"; do
  echo
  echo "=== $stage"
  started=$(date +%s)
  stage_run=("${run[@]}")
  if (( budget > 0 )); then
    stage_memory=$budget
    if [[ "$stage" == api || "$stage" == browser ]]; then
      # PostgreSQL (640 MiB) plus Redis or MailHog (128 MiB) live outside the systemd scope.
      stage_memory=$((budget - 768 * 1024 ** 2))
      (( stage_memory > 0 )) || { echo "Budget too small for CI containers" >&2; exit 1; }
    fi
    stage_run+=(-p "MemoryMax=$stage_memory")
  fi
  if "${stage_run[@]}" "$0" --stage "$stage"; then
    results+=("ok      $stage ($(($(date +%s) - started)) s)")
  else
    results+=("FAILED  $stage ($(($(date +%s) - started)) s)")
    failed=1
  fi
  cleanup
done

echo
echo "=== Result"
printf '%s\n' "${results[@]}"
exit $failed
