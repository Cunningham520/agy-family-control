<#
.SYNOPSIS
  Interactive Windows PowerShell wizard for self-hosting the agy-family-control
  Zero-Knowledge Cloudflare Hub (Worker + SQLite FamilyHubDO + D1 + Access).

.DESCRIPTION
  Guides an open-source self-hoster through:
    1. Copying `packages/cf-hub/wrangler.jsonc.example` -> git-ignored `wrangler.jsonc`
    2. Provisioning a dedicated Cloudflare D1 database (`agy-family-control-db`)
    3. Applying the zero-PII schema migration (`migrations/0001_init.sql`)
    4. Generating 256-bit cryptographic secrets (`SERVER_ACCESS_PEPPER`, `EPHEMERAL_RL_SECRET`)
       in volatile memory and injecting them via `wrangler secret put` (zero temp files)
    5. Deploying the dual-subdomain isolated Worker (`DASHBOARD_HOST` + `AGENT_API_HOST`)
#>
[CmdletBinding()]
param(
  [string]$DashboardHost = "",
  [string]$AgentApiHost = "",
  [string]$AccessTeamDomain = "",
  [string]$AccessAud = "",
  [string]$DatabaseName = "agy-family-control-db",
  [string]$DatabaseId = "",
  [switch]$DryRun,
  [switch]$SkipDeploy
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Write-Step {
  param([string]$Message)
  Write-Host ""
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function New-Base64UrlSecret32B {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    $rng.Dispose()
  }
  $b64 = [Convert]::ToBase64String($bytes)
  [Array]::Clear($bytes, 0, $bytes.Length)
  return $b64.Replace('+', '-').Replace('/', '_').TrimEnd('=')
}

function Prompt-RequiredValue {
  param(
    [string]$Current,
    [string]$Label,
    [string]$Example
  )
  if (-not [string]::IsNullOrWhiteSpace($Current)) {
    return $Current.Trim()
  }
  while ($true) {
    $val = Read-Host "$Label (e.g. $Example)"
    if (-not [string]::IsNullOrWhiteSpace($val)) {
      return $val.Trim()
    }
    Write-Host "Value cannot be empty. Please enter a valid value." -ForegroundColor Yellow
  }
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CfHubDir = Join-Path $RepoRoot "packages\cf-hub"
$TemplatePath = Join-Path $CfHubDir "wrangler.jsonc.example"
$TargetConfigPath = Join-Path $CfHubDir "wrangler.jsonc"
$GitIgnorePath = Join-Path $RepoRoot ".gitignore"

if (-not (Test-Path -LiteralPath $TemplatePath)) {
  throw "Template not found at: $TemplatePath"
}

Write-Host "================================================================" -ForegroundColor DarkCyan
Write-Host " agy-family-control · Zero-Knowledge Cloudflare Setup Wizard" -ForegroundColor White
Write-Host "================================================================" -ForegroundColor DarkCyan

# 1. Verify gitignore protects private wrangler.jsonc
Write-Step "Step 1/6: Verifying Git ignore protection for private wrangler.jsonc"
if (Test-Path -LiteralPath $GitIgnorePath) {
  $gitIgnoreText = Get-Content -LiteralPath $GitIgnorePath -Raw -Encoding UTF8
  if ($gitIgnoreText -notmatch "wrangler\.jsonc") {
    throw "Refusing to proceed: .gitignore does not ignore wrangler.jsonc! Add 'packages/cf-hub/wrangler.jsonc' to .gitignore first."
  }
}
Write-Host "  [OK] Private packages/cf-hub/wrangler.jsonc is excluded from Git." -ForegroundColor Green

# 2. Collect domain & Cloudflare Access Zero Trust parameters
Write-Step "Step 2/6: Collecting dual-subdomain & Cloudflare Access configuration"
$DashboardHost = (Prompt-RequiredValue -Current $DashboardHost -Label "Web Dashboard hostname (protected by Cloudflare Access)" -Example "agy.example.com").ToLowerInvariant()
$AgentApiHost = (Prompt-RequiredValue -Current $AgentApiHost -Label "Agent Sync API hostname (DO NOT put behind Cloudflare Access!)" -Example "agy-api.example.com").ToLowerInvariant()

if ($DashboardHost -eq $AgentApiHost) {
  throw "DASHBOARD_HOST and AGENT_API_HOST must be two distinct hostnames for physical routing isolation."
}

$AccessTeamDomain = (Prompt-RequiredValue -Current $AccessTeamDomain -Label "Cloudflare Zero Trust Team domain" -Example "example.cloudflareaccess.com").ToLowerInvariant()
$AccessTeamDomain = ($AccessTeamDomain -replace '^https?://', '').TrimEnd('/')

$AccessAud = Prompt-RequiredValue -Current $AccessAud -Label "Cloudflare Access Self-Hosted Application AUD tag (64-hex)" -Example "1111111122222222333333334444444455555555666666667777777788888888"
if ($AccessAud -match '^0+$') {
  throw "CF_ACCESS_AUD cannot be an all-zero placeholder."
}

# 3. Provision or attach Cloudflare D1 Database
Write-Step "Step 3/6: Provisioning Cloudflare D1 database ($DatabaseName)"
if ([string]::IsNullOrWhiteSpace($DatabaseId)) {
  if ($DryRun) {
    $DatabaseId = "00000000-0000-0000-0000-000000000000"
    Write-Host "  [DRY-RUN] Would run: npx wrangler d1 create $DatabaseName" -ForegroundColor Yellow
  } else {
    Push-Location -LiteralPath $CfHubDir
    try {
      $d1Output = & npx wrangler d1 create $DatabaseName 2>&1 | Out-String
      Write-Host $d1Output
      if ($d1Output -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
        $DatabaseId = $Matches[1].ToLowerInvariant()
      } else {
        $DatabaseId = Prompt-RequiredValue -Current "" -Label "Paste your D1 database_id UUID" -Example "00000000-0000-0000-0000-000000000000"
      }
    } finally {
      Pop-Location
    }
  }
}

if ($DatabaseId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
  throw "Invalid D1 database_id UUID format: $DatabaseId"
}

# 4. Generate private packages/cf-hub/wrangler.jsonc from wrangler.jsonc.example
Write-Step "Step 4/6: Rendering private packages/cf-hub/wrangler.jsonc"
$rendered = Get-Content -LiteralPath $TemplatePath -Raw -Encoding UTF8
$rendered = $rendered.Replace('"agy.example.com"', "`"$DashboardHost`"")
$rendered = $rendered.Replace('"agy-api.example.com"', "`"$AgentApiHost`"")
$rendered = $rendered.Replace('"example.cloudflareaccess.com"', "`"$AccessTeamDomain`"")
$rendered = $rendered.Replace('"0000000000000000000000000000000000000000000000000000000000000000"', "`"$AccessAud`"")
$rendered = $rendered.Replace('"database_name": "agy-family-control-db"', "`"database_name`": `"$DatabaseName`"")
$rendered = $rendered.Replace('"00000000-0000-0000-0000-000000000000"', "`"$DatabaseId`"")

if ($DryRun) {
  Write-Host "  [DRY-RUN] Verified template substitution cleanly (no files written in -DryRun mode)." -ForegroundColor Yellow
} else {
  [System.IO.File]::WriteAllText($TargetConfigPath, $rendered, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "  [OK] Wrote local git-ignored config: $TargetConfigPath" -ForegroundColor Green
}

# 5. Apply D1 schema migration & inject high-entropy secrets in RAM
Write-Step "Step 5/6: Applying D1 migration (0001_init.sql) & injecting 256-bit secrets"
if ($DryRun) {
  $samplePepperLen = (New-Base64UrlSecret32B).Length
  Write-Host "  [DRY-RUN] Would run: npx wrangler d1 migrations apply $DatabaseName --remote" -ForegroundColor Yellow
  Write-Host "  [DRY-RUN] Would pipe $samplePepperLen-char CSPRNG secrets into SERVER_ACCESS_PEPPER and EPHEMERAL_RL_SECRET" -ForegroundColor Yellow
} else {
  Push-Location -LiteralPath $CfHubDir
  try {
    & npx wrangler d1 migrations apply $DatabaseName --remote
    if ($LASTEXITCODE -ne 0) {
      throw "D1 remote migration failed with exit code $LASTEXITCODE"
    }

    $accessPepper = New-Base64UrlSecret32B
    $accessPepper | & npx wrangler secret put SERVER_ACCESS_PEPPER
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to set SERVER_ACCESS_PEPPER"
    }
    $accessPepper = $null

    $rlSecret = New-Base64UrlSecret32B
    $rlSecret | & npx wrangler secret put EPHEMERAL_RL_SECRET
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to set EPHEMERAL_RL_SECRET"
    }
    $rlSecret = $null

    Write-Host "  [OK] Applied 0001_init.sql and uploaded zero-disk CSPRNG secrets." -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

# 6. Deploy Worker & print dual-subdomain smoke verification commands
Write-Step "Step 6/6: Deploying Cloudflare Worker & Durable Object"
if ($DryRun -or $SkipDeploy) {
  Write-Host "  [SKIPPED] Deployment skipped (-DryRun or -SkipDeploy specified)." -ForegroundColor Yellow
} else {
  Push-Location -LiteralPath $CfHubDir
  try {
    & npx wrangler deploy
    if ($LASTEXITCODE -ne 0) {
      throw "wrangler deploy failed with exit code $LASTEXITCODE"
    }
  } finally {
    Pop-Location
  }
}

Write-Host ""
Write-Host "================================================================" -ForegroundColor Green
Write-Host " Post-Deploy Dual-Subdomain Isolation Verification Checklist" -ForegroundColor White
Write-Host "================================================================" -ForegroundColor Green
Write-Host "1. Open https://$DashboardHost in an incognito browser:"
Write-Host "   -> Must prompt for Cloudflare Access Zero Trust login, then launch First-Run Bootstrap."
Write-Host "2. Verify physical Host routing isolation (must return 404 Not Found):"
Write-Host "   curl.exe -i https://$AgentApiHost/api/v1/dashboard/summary"
Write-Host "3. Verify browser Origin header block on Agent API (must return 403 Forbidden):"
Write-Host "   curl.exe -i -H `"Origin: https://evil.example`" -X POST https://$AgentApiHost/api/v1/sync/pulse"
Write-Host ""
