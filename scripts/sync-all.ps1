# After you merge a step into main on GitHub: brings the latest main into all three agent folders.
# Run only when all three agents are idle (between steps).
# Run from the main repo folder:  powershell -ExecutionPolicy Bypass -File scripts\sync-all.ps1
$ErrorActionPreference = 'Stop'
$repo = (git rev-parse --show-toplevel).Trim()
$parent = Split-Path $repo -Parent
git -C $repo checkout main
git -C $repo pull origin main
foreach ($folder in 'farms-claude', 'farms-codex', 'farms-antigravity') {
  $path = Join-Path $parent $folder
  if (-not (Test-Path $path)) { continue }
  Write-Host "`n=== $folder ==="
  $dirty = git -C $path status --porcelain
  if ($dirty) { Write-Host "Has uncommitted changes, skipped. Ask that agent to commit first."; continue }
  git -C $path fetch origin
  git -C $path merge --no-edit origin/main
  if ($LASTEXITCODE -ne 0) { Write-Host "MERGE CONFLICT in $folder. Ask that agent: 'Resolve the merge conflict with main, keep both sides' work.'"; continue }
  git -C $path push origin HEAD
  Push-Location $path; pnpm install; Pop-Location
}
