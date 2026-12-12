#!/usr/bin/env bash
# Creates one folder per agent next to this repo, each on its own track branch.
# Run from the repo folder:  bash scripts/setup-worktrees.sh
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
parent="$(dirname "$repo")"
git -C "$repo" fetch origin
for pair in "farms-claude:track/app" "farms-codex:track/api" "farms-antigravity:track/console"; do
  folder="${pair%%:*}"; branch="${pair#*:}"; path="$parent/$folder"
  if [ -e "$path" ]; then echo "$path already exists, skipping."; continue; fi
  if git -C "$repo" show-ref --verify --quiet "refs/heads/$branch"; then
    git -C "$repo" worktree add "$path" "$branch"
  else
    git -C "$repo" worktree add --track -b "$branch" "$path" "origin/$branch"
  fi
  (cd "$path" && pnpm install)
done
git -C "$repo" worktree list
