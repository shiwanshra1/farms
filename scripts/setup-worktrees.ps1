# Creates one folder per agent next to this repo, each on its own track branch.
# Run from the repo folder:  powershell -ExecutionPolicy Bypass -File scripts\setup-worktrees.ps1
$ErrorActionPreference = 'Stop'
$repo = (git rev-parse --show-toplevel).Trim()
$parent = Split-Path $repo -Parent
git -C $repo fetch origin

$agents = @(
  @{ Folder = 'farms-claude';      Branch = 'track/app' },
  @{ Folder = 'farms-codex';       Branch = 'track/api' },
  @{ Folder = 'farms-antigravity'; Branch = 'track/console' }
)

foreach ($a in $agents) {
  $path = Join-Path $parent $a.Folder
  if (Test-Path $path) { Write-Host "$path already exists, skipping."; continue }
  git -C $repo show-ref --verify --quiet "refs/heads/$($a.Branch)"
  if ($LASTEXITCODE -eq 0) {
    git -C $repo worktree add $path $a.Branch
  } else {
    git -C $repo worktree add --track -b $a.Branch $path "origin/$($a.Branch)"
  }
  Write-Host "Installing packages in $path ..."
  Push-Location $path; pnpm install; Pop-Location
}

git -C $repo worktree list
Write-Host "`nDone. Open farms-claude in VS Code (Claude Code), farms-codex in VS Code (Codex), farms-antigravity in Antigravity."
