#!/usr/bin/env bash
# Fails when a commit between two revisions lacks the sign-off that CONTRIBUTING.md asks for.
# Usage: check-dco.sh <base> <head>
set -euo pipefail

base="$1"
head="$2"
missing=0

for sha in $(git rev-list --no-merges "$base..$head"); do
  if ! git log -1 --format=%B "$sha" | grep -qE '^Signed-off-by: .+ <[^<> ]+@[^<> ]+>$'; then
    echo "::error::Commit $sha has no Signed-off-by line. Amend it with: git commit --amend -s"
    missing=1
  fi
done

if [ "$missing" -eq 0 ]; then
  echo "All commits are signed off."
fi
exit "$missing"
