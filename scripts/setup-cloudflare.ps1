<#
.SYNOPSIS
  Interactive Windows PowerShell wizard for self-hosting the agy-family-control v0.7.0
  Zero-Knowledge Cloudflare Hub (Worker + SQLite FamilyHubDO + D1 + Rate Limiters).

.DESCRIPTION
  Supports two deployment security modes:
    (A) lightweight  - Dual-Key E2EE + high-entropy DASHBOARD_ADMIN_TOKEN (Cloudflare Access optional)
    (B) enterprise   - Dual-Layer Zero Trust with mandatory Cloudflare Access Edge OIDC/OTP
                       (REQUIRE_CLOUDFLARE_ACCESS_EDGE=true)

  Safely executes:
    1. Verifies .gitignore protects private packages/cf-hub/wrangler.jsonc & discovers ALL D1 migrations (0001..latest)
    2. Runs `npx wrangler whoami` preflight check
    3. Collects dual-subdomain hostnames (DASHBOARD_HOST & AGENT_API_HOST) and mode settings
       (or explains optional single-origin workers.dev / Docker Node 22 self-hosting alternatives)
    4. Provisions or attaches Cloudflare D1 database
    5. Renders git-ignored wrangler.jsonc (with RL_DASHBOARD, AGENT_RATE_LIMITER, ENROLL_RATE_LIMITER)
       and applies all discovered D1 migrations
    6. Runs `npx wrangler deploy` BEFORE uploading secrets (prevents fresh-Worker secret failure!)
    7. Generates 256-bit CSPRNG secrets in RAM and injects via `npx wrangler secret put`
       (SERVER_ACCESS_PEPPER, EPHEMERAL_RL_SECRET, and DASHBOARD_ADMIN_TOKEN)
#>
[CmdletBinding()]
param(
  [ValidateSet('', 'lightweight', 'enterprise')]
  [string]$Mode = '',
  [string]$DashboardHost = '',
  [string]$AgentApiHost = '',
  [string]$AccessTeamDomain = '',
  [string]$AccessAud = '',
  [string]$DashboardAdminToken = '',
  [string]$DatabaseName = 'agy-family-control-db',
  [string]$DatabaseId = '',
  [switch]$DryRun,
  [switch]$SkipDeploy
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Step {
  param([string]$Message)
  Write-Host ''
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
    if ($null -eq $val) {
      throw "Missing required value in non-interactive mode: $Label"
    }
    if (-not [string]::IsNullOrWhiteSpace($val)) {
      return $val.Trim()
    }
    Write-Host 'Value cannot be empty. Please enter a valid value. / 不能为空，请重新输入。' -ForegroundColor Yellow
  }
}

function Select-DeploymentMode {
  param(
    [string]$CurrentMode,
    [string]$ProvidedAccessTeamDomain,
    [string]$ProvidedAccessAud,
    [bool]$IsDryRun
  )
  if (-not [string]::IsNullOrWhiteSpace($CurrentMode)) {
    return $CurrentMode.Trim().ToLowerInvariant()
  }
  # Auto-infer enterprise mode when caller explicitly passes non-zero Cloudflare Access AUD & team domain
  $hasNonZeroAud = (-not [string]::IsNullOrWhiteSpace($ProvidedAccessAud)) -and ($ProvidedAccessAud.Trim() -notmatch '^0+$')
  if ($hasNonZeroAud -and (-not [string]::IsNullOrWhiteSpace($ProvidedAccessTeamDomain))) {
    return 'enterprise'
  }
  if ($IsDryRun) {
    return 'lightweight'
  }
  Write-Host 'Select Dashboard Authentication Mode / 请选择 Web 控制台鉴权部署模式:' -ForegroundColor White
  Write-Host '  [A] lightweight (Recommended for families / 家庭推荐)'
  Write-Host '      Dual-Key E2EE + high-entropy DASHBOARD_ADMIN_TOKEN (Cloudflare Access optional)'
  Write-Host '      双密钥 E2EE + 高熵管理员令牌（无需配置 Cloudflare Access 即可开箱使用）'
  Write-Host '  [B] enterprise (Zero Trust Dual-Layer / 企业双层零信任)'
  Write-Host '      Mandatory Cloudflare Access Edge OIDC/OTP (REQUIRE_CLOUDFLARE_ACCESS_EDGE=true)'
  Write-Host '      强制前置 Cloudflare Access 边缘鉴权 + Worker RS256 二次验签'
  while ($true) {
    $rawChoice = Read-Host 'Enter A (lightweight) or B (enterprise) [default: A]'
    if ($null -eq $rawChoice) {
      return 'lightweight'
    }
    $choice = $rawChoice.Trim().ToLowerInvariant()
    if ([string]::IsNullOrEmpty($choice) -or $choice -eq 'a' -or $choice -eq 'lightweight') {
      return 'lightweight'
    }
    if ($choice -eq 'b' -or $choice -eq 'enterprise') {
      return 'enterprise'
    }
    Write-Host 'Please enter A or B. / 请输入 A 或 B。' -ForegroundColor Yellow
  }
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CfHubDir = Join-Path $RepoRoot 'packages\cf-hub'
$TemplatePath = Join-Path $CfHubDir 'wrangler.jsonc.example'
$TargetConfigPath = Join-Path $CfHubDir 'wrangler.jsonc'
$GitIgnorePath = Join-Path $RepoRoot '.gitignore'
$MigrationsDir = Join-Path $CfHubDir 'migrations'

if (-not (Test-Path -LiteralPath $TemplatePath -PathType Leaf)) {
  throw "Template not found at: $TemplatePath"
}

Write-Host '========================================================================' -ForegroundColor DarkCyan
Write-Host ' agy-family-control v0.7.0 · Zero-Knowledge Cloudflare Setup Wizard' -ForegroundColor White
Write-Host ' 零知识 Cloudflare 家庭中枢自托管向导（支持轻量双密钥 / Access 双层模式）' -ForegroundColor Gray
Write-Host '========================================================================' -ForegroundColor DarkCyan

# 1. Verify gitignore protects private wrangler.jsonc & dynamically discover ALL D1 migrations (0001..latest)
if (-not (Test-Path -LiteralPath $MigrationsDir -PathType Container)) {
  throw "D1 migrations directory not found: $MigrationsDir"
}
$discoveredMigrationFiles = @(Get-ChildItem -LiteralPath $MigrationsDir -Filter '*.sql' -File |
  Where-Object { $_.Name -match '^\d{4}_.+\.sql$' } |
  Sort-Object -Property Name)
if ($discoveredMigrationFiles.Count -lt 5) {
  throw "Expected at least 5 numbered D1 migrations (0001..0005+) in '$MigrationsDir', found $($discoveredMigrationFiles.Count)."
}
$migrationNames = @($discoveredMigrationFiles | ForEach-Object { $_.Name })
$firstMigTag = $migrationNames[0].Substring(0, 4)
$lastMigTag = $migrationNames[$migrationNames.Count - 1].Substring(0, 4)
$migrationRangeLabel = "$firstMigTag..$lastMigTag"
$migrationSummaryList = ($migrationNames -join ' + ')

Write-Step "Step 1/7: Verifying .gitignore protection and D1 migrations ($migrationRangeLabel)"
if (Test-Path -LiteralPath $GitIgnorePath -PathType Leaf) {
  $gitIgnoreText = Get-Content -LiteralPath $GitIgnorePath -Raw -Encoding UTF8
  if ($gitIgnoreText -notmatch 'wrangler\.jsonc') {
    throw "Refusing to proceed: .gitignore does not ignore wrangler.jsonc! Add 'packages/cf-hub/wrangler.jsonc' to .gitignore first."
  }
}
foreach ($migFile in $discoveredMigrationFiles) {
  if ((Get-Item -LiteralPath $migFile.FullName).Length -le 0) {
    throw "D1 migration file is empty: $($migFile.FullName)"
  }
}
Write-Host "  [OK] Private packages/cf-hub/wrangler.jsonc is git-ignored; $($discoveredMigrationFiles.Count) migrations verified ($migrationSummaryList)." -ForegroundColor Green

# 2. Preflight `wrangler whoami` check
Write-Step 'Step 2/7: Running Cloudflare Wrangler authentication preflight (wrangler whoami)'
if ($DryRun) {
  Write-Host '  [DRY-RUN] Would run: npx wrangler whoami' -ForegroundColor Yellow
} else {
  Push-Location -LiteralPath $CfHubDir
  try {
    $whoamiOut = (& npx wrangler whoami 2>&1 | Out-String)
    if ($LASTEXITCODE -ne 0) {
      Write-Host $whoamiOut -ForegroundColor Red
      throw "Cloudflare Wrangler is not authenticated. Run 'npx wrangler login' first. / Wrangler 尚未登录，请先执行 npx wrangler login。"
    }
    Write-Host '  [OK] Authenticated with Cloudflare Wrangler.' -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

# 3. Select deployment mode & collect hostnames
Write-Step 'Step 3/7: Selecting deployment mode & collecting dual-subdomain configuration'
$Mode = Select-DeploymentMode -CurrentMode $Mode -ProvidedAccessTeamDomain $AccessTeamDomain -ProvidedAccessAud $AccessAud -IsDryRun ([bool]$DryRun)
Write-Host "  [Mode] Selected: $Mode" -ForegroundColor Cyan

$DashboardHost = (Prompt-RequiredValue -Current $DashboardHost -Label 'Web Dashboard hostname / 网页控制台域名' -Example 'agy.example.com').ToLowerInvariant()
$AgentApiHost = (Prompt-RequiredValue -Current $AgentApiHost -Label 'Agent Sync API hostname (DO NOT put behind Cloudflare Access!) / 设备同步域名' -Example 'agy-api.example.com').ToLowerInvariant()

if ($DashboardHost -eq $AgentApiHost) {
  throw 'DASHBOARD_HOST and AGENT_API_HOST must be two distinct hostnames for physical routing isolation.'
}

$requireAccessEdge = 'false'
if ($Mode -eq 'enterprise') {
  $requireAccessEdge = 'true'
  $AccessTeamDomain = (Prompt-RequiredValue -Current $AccessTeamDomain -Label 'Cloudflare Zero Trust Team domain' -Example 'example.cloudflareaccess.com').ToLowerInvariant()
  $AccessTeamDomain = ($AccessTeamDomain -replace '^https?://', '').TrimEnd('/')

  $AccessAud = Prompt-RequiredValue -Current $AccessAud -Label 'Cloudflare Access Self-Hosted Application AUD tag (64-hex)' -Example '1111111122222222333333334444444455555555666666667777777788888888'
  if ($AccessAud -match '^0+$' -or $AccessAud -notmatch '^[0-9a-fA-F]{64}$') {
    throw 'CF_ACCESS_AUD must be a valid non-zero 64-character hex AUD tag in enterprise mode.'
  }
} else {
  if ([string]::IsNullOrWhiteSpace($AccessTeamDomain)) {
    $AccessTeamDomain = 'example.cloudflareaccess.com'
  } else {
    $AccessTeamDomain = ($AccessTeamDomain.Trim().ToLowerInvariant() -replace '^https?://', '').TrimEnd('/')
  }
  if ([string]::IsNullOrWhiteSpace($AccessAud)) {
    $AccessAud = '0000000000000000000000000000000000000000000000000000000000000000'
  }
}

# 4. Provision or attach Cloudflare D1 Database
Write-Step "Step 4/7: Provisioning Cloudflare D1 database ($DatabaseName)"
if ([string]::IsNullOrWhiteSpace($DatabaseId)) {
  if ($DryRun) {
    $DatabaseId = '00000000-0000-0000-0000-000000000000'
    Write-Host "  [DRY-RUN] Would run: npx wrangler d1 create $DatabaseName" -ForegroundColor Yellow
  } else {
    Push-Location -LiteralPath $CfHubDir
    try {
      $d1Output = (& npx wrangler d1 create $DatabaseName 2>&1 | Out-String)
      Write-Host $d1Output
      if ($d1Output -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
        $DatabaseId = $Matches[1].ToLowerInvariant()
      } else {
        $DatabaseId = Prompt-RequiredValue -Current '' -Label 'Paste your D1 database_id UUID' -Example '00000000-0000-0000-0000-000000000000'
      }
    } finally {
      Pop-Location
    }
  }
}

if ($DatabaseId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') {
  throw "Invalid D1 database_id UUID format: $DatabaseId"
}

# 5. Render private packages/cf-hub/wrangler.jsonc & apply ALL discovered D1 migrations
Write-Step "Step 5/7: Rendering private wrangler.jsonc (with RL_DASHBOARD) & applying D1 migrations ($migrationRangeLabel)"
$rendered = Get-Content -LiteralPath $TemplatePath -Raw -Encoding UTF8
$rendered = $rendered.Replace('"agy.example.com"', "`"$DashboardHost`"")
$rendered = $rendered.Replace('"agy-api.example.com"', "`"$AgentApiHost`"")
$rendered = $rendered.Replace('"example.cloudflareaccess.com"', "`"$AccessTeamDomain`"")
$rendered = $rendered.Replace('"0000000000000000000000000000000000000000000000000000000000000000"', "`"$AccessAud`"")
$rendered = $rendered.Replace('"database_name": "agy-family-control-db"', "`"database_name`": `"$DatabaseName`"")
$rendered = $rendered.Replace('"00000000-0000-0000-0000-000000000000"', "`"$DatabaseId`"")

# Ensure REQUIRE_CLOUDFLARE_ACCESS_EDGE is explicitly wired in vars
if ($rendered -match '"REQUIRE_CLOUDFLARE_ACCESS_EDGE"\s*:') {
  $rendered = [regex]::Replace($rendered, '"REQUIRE_CLOUDFLARE_ACCESS_EDGE"\s*:\s*"[^"]*"', "`"REQUIRE_CLOUDFLARE_ACCESS_EDGE`": `"$requireAccessEdge`"")
} else {
  $rendered = $rendered.Replace(
    "`"CF_ACCESS_AUD`": `"$AccessAud`"",
    "`"CF_ACCESS_AUD`": `"$AccessAud`",`n    `"REQUIRE_CLOUDFLARE_ACCESS_EDGE`": `"$requireAccessEdge`""
  )
}

# Verify all 3 rate limiter bindings (incl. RL_DASHBOARD) exist in rendered config
foreach ($rlName in @('AGENT_RATE_LIMITER', 'ENROLL_RATE_LIMITER', 'RL_DASHBOARD')) {
  if ($rendered -notmatch """$rlName""") {
    throw "Rendered wrangler.jsonc is missing required rate limiter binding '$rlName'. Please update wrangler.jsonc.example."
  }
}

if ($DryRun) {
  Write-Host "  [DRY-RUN] Verified template substitution cleanly (Mode=$Mode, REQUIRE_CLOUDFLARE_ACCESS_EDGE=$requireAccessEdge, RL_DASHBOARD bound)." -ForegroundColor Yellow
  Write-Host "  [DRY-RUN] Would run: npx wrangler d1 migrations apply $DatabaseName --remote ($migrationSummaryList)" -ForegroundColor Yellow
} else {
  [System.IO.File]::WriteAllText($TargetConfigPath, $rendered, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "  [OK] Wrote local git-ignored config: $TargetConfigPath" -ForegroundColor Green

  Push-Location -LiteralPath $CfHubDir
  try {
    & npx wrangler d1 migrations apply $DatabaseName --remote
    if ($LASTEXITCODE -ne 0) {
      throw "D1 remote migration ($migrationRangeLabel) failed with exit code $LASTEXITCODE"
    }
    Write-Host "  [OK] Applied $($discoveredMigrationFiles.Count) D1 migrations ($migrationSummaryList)." -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

# 6. Deploy Worker & Durable Object BEFORE setting secrets (so fresh Worker creation never fails!)
Write-Step 'Step 6/7: Deploying Cloudflare Worker & FamilyHubDO (before secret upload)'
if ($DryRun -or $SkipDeploy) {
  Write-Host '  [DRY-RUN/SKIPPED] Would run: npx wrangler deploy (before secret upload so new Workers exist first).' -ForegroundColor Yellow
} else {
  Push-Location -LiteralPath $CfHubDir
  try {
    & npx wrangler deploy
    if ($LASTEXITCODE -ne 0) {
      throw "wrangler deploy failed with exit code $LASTEXITCODE"
    }
    Write-Host '  [OK] Worker & FamilyHubDO deployed cleanly.' -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

# 7. Generate 256-bit CSPRNG secrets in RAM and upload via `wrangler secret put`
Write-Step 'Step 7/7: Injecting 256-bit CSPRNG secrets in RAM (zero temp files)'
$generatedAdminTokenForDisplay = $null
if ($DryRun) {
  $sampleLen = (New-Base64UrlSecret32B).Length
  Write-Host "  [DRY-RUN] Would pipe $sampleLen-char CSPRNG secrets into SERVER_ACCESS_PEPPER and EPHEMERAL_RL_SECRET" -ForegroundColor Yellow
  if ($Mode -eq 'lightweight' -or -not [string]::IsNullOrWhiteSpace($DashboardAdminToken)) {
    Write-Host "  [DRY-RUN] Would configure $sampleLen-char DASHBOARD_ADMIN_TOKEN via wrangler secret put" -ForegroundColor Yellow
  }
} elseif ($SkipDeploy) {
  Write-Host '  [SKIPPED] Skipped secret upload because -SkipDeploy was specified (run wrangler deploy first, then upload secrets).' -ForegroundColor Yellow
} else {
  Push-Location -LiteralPath $CfHubDir
  try {
    $accessPepper = New-Base64UrlSecret32B
    $accessPepper | & npx wrangler secret put SERVER_ACCESS_PEPPER
    if ($LASTEXITCODE -ne 0) { throw 'Failed to set SERVER_ACCESS_PEPPER' }
    $accessPepper = $null

    $rlSecret = New-Base64UrlSecret32B
    $rlSecret | & npx wrangler secret put EPHEMERAL_RL_SECRET
    if ($LASTEXITCODE -ne 0) { throw 'Failed to set EPHEMERAL_RL_SECRET' }
    $rlSecret = $null

    if ($Mode -eq 'lightweight' -or -not [string]::IsNullOrWhiteSpace($DashboardAdminToken)) {
      $adminToken = if (-not [string]::IsNullOrWhiteSpace($DashboardAdminToken)) {
        $DashboardAdminToken.Trim()
      } else {
        $generatedAdminTokenForDisplay = New-Base64UrlSecret32B
        $generatedAdminTokenForDisplay
      }
      if ($adminToken.Length -lt 24) {
        throw 'DASHBOARD_ADMIN_TOKEN must be at least 24 characters long.'
      }
      $adminToken | & npx wrangler secret put DASHBOARD_ADMIN_TOKEN
      if ($LASTEXITCODE -ne 0) { throw 'Failed to set DASHBOARD_ADMIN_TOKEN' }
      $adminToken = $null
    }

    Write-Host '  [OK] Uploaded zero-disk CSPRNG secrets to deployed Worker.' -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

Write-Host ''
Write-Host '========================================================================' -ForegroundColor Green
Write-Host ' Post-Deploy Verification Checklist / 部署后核验清单' -ForegroundColor White
Write-Host '========================================================================' -ForegroundColor Green
if ($null -ne $generatedAdminTokenForDisplay) {
  Write-Host 'IMPORTANT: Save this generated DASHBOARD_ADMIN_TOKEN in your password manager NOW (shown once, never written to disk):' -ForegroundColor Yellow
  Write-Host "  DASHBOARD_ADMIN_TOKEN = $generatedAdminTokenForDisplay" -ForegroundColor White
  Write-Host ''
  $generatedAdminTokenForDisplay = $null
}
Write-Host "1. Open https://$DashboardHost in an incognito browser:"
if ($Mode -eq 'enterprise') {
  Write-Host '   -> Must prompt for Cloudflare Access Zero Trust login, then launch First-Run Bootstrap.'
} else {
  Write-Host '   -> Enter DASHBOARD_ADMIN_TOKEN to run First-Run Bootstrap and generate your offline Family & Admin keys.'
}
Write-Host '2. Verify physical Host routing isolation (must return 404 Not Found):'
Write-Host "   curl.exe -i https://$AgentApiHost/api/v1/dashboard/summary"
Write-Host '3. Verify browser Origin header block on Agent API (must return 403 Forbidden):'
Write-Host "   curl.exe -i -H `"Origin: https://evil.example`" -X POST https://$AgentApiHost/api/v1/sync/pulse"
Write-Host '4. Enroll your own machine right after bootstrap (avoid staying in Local-Only mode!):' -ForegroundColor Cyan
Write-Host '   -> In the Web Console, generate an enrollment code / one-click agy-join://v1/... string.'
Write-Host '   -> Open Antigravity MCP App ("Family Quota Control") -> "Sync & Safety" (绑定与安全) tab'
Write-Host '      and paste the join string + Family Passkey, OR run: agy-family-control join "<agy-join://v1/...>"'
Write-Host '5. Optional zero-domain / self-hosted notes:'
Write-Host '   -> Prefer no custom domain? Copy packages/cf-hub/wrangler.workers-dev.jsonc.example for optional single-origin workers.dev mode,'
Write-Host '      or self-host on Docker / Node 22 SQLite via `docker compose up -d` (packages/server-node).'
Write-Host '6. Schedule regular D1 backups & integrity checks:'
Write-Host '   .\scripts\backup-d1.ps1'
Write-Host ''
