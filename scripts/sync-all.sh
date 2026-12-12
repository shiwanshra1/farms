#!/usr/bin/env bash
# After you merge a step into main: brings the latest main into all three agent folders.
set -uo pipefail
repo="$(git rev-parse --show-toplevel)"; parent="$(dirname "$repo")"
git -C "$repo" checkout main && git -C "$repo" pull origin main
for folder in farms-claude farms-codex farms-antigravity; do
  path="$parent/$folder"; [ -d "$path" ] || continue
  echo "=== $folder ==="
  if [ -n "$(git -C "$path" status --porcelain)" ]; then echo "Uncommitted changes, skipped."; continue; fi
  git -C "$path" fetch origin
  if ! git -C "$path" merge --no-edit origin/main; then echo "MERGE CONFLICT in $folder: ask that agent to resolve it."; continue; fi
  git -C "$path" push origin HEAD
  (cd "$path" && pnpm install)
done
