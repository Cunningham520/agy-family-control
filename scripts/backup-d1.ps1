<#
.SYNOPSIS
  Exports the self-hosted Cloudflare D1 database to a local SQL dump with SHA-256
  checksum and runs automated SQLite integrity & foreign-key verification.

.DESCRIPTION
  Parity operational script for agy-family-control v0.7.0.
  By default writes timestamped dumps into git-ignored `.local-ops/backups/`,
  redacts any signed object-storage URL query strings from terminal logs, writes
  a `<file>.sha256` checksum, and invokes `scripts/verify-backup.mjs` using Node's
  built-in `node:sqlite` (`DatabaseSync`) engine.
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$OutputFile = '',

    [Parameter()]
    [string]$DatabaseName = '',

    [Parameter()]
    [string]$ConfigPath = '',

    [Parameter()]
    [switch]$SkipVerify,

    [Parameter()]
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$CfHubDir = Join-Path -Path $RepoRoot -ChildPath 'packages\cf-hub'
$VerifyScript = Join-Path -Path $PSScriptRoot -ChildPath 'verify-backup.mjs'

if ([string]::IsNullOrWhiteSpace($ConfigPath)) {
    $ConfigPath = Join-Path -Path $CfHubDir -ChildPath 'wrangler.jsonc'
}
$resolvedConfig = [System.IO.Path]::GetFullPath($ConfigPath)

if ([string]::IsNullOrWhiteSpace($DatabaseName)) {
    if (Test-Path -LiteralPath $resolvedConfig -PathType Leaf) {
        $cfgRaw = Get-Content -LiteralPath $resolvedConfig -Raw -Encoding UTF8
        if ($cfgRaw -match '"database_name"\s*:\s*"([^"]+)"') {
            $DatabaseName = $Matches[1].Trim()
        }
    }
    if ([string]::IsNullOrWhiteSpace($DatabaseName)) {
        $DatabaseName = 'agy-family-control-db'
    }
}

if ([string]::IsNullOrWhiteSpace($OutputFile)) {
    $stamp = [DateTimeOffset]::UtcNow.ToString('yyyyMMdd-HHmmss')
    $OutputFile = Join-Path -Path $RepoRoot -ChildPath ".local-ops\backups\agy-fc-d1-$stamp.sql"
}
$resolvedOutput = [System.IO.Path]::GetFullPath($OutputFile)
$shaPath = "$resolvedOutput.sha256"

Write-Host '====================================================================' -ForegroundColor DarkCyan
Write-Host ' agy-family-control · Cloudflare D1 Backup & Verification (v0.7.0)' -ForegroundColor White
Write-Host '====================================================================' -ForegroundColor DarkCyan
Write-Host "  Database : $DatabaseName"
Write-Host "  Config   : $resolvedConfig"
Write-Host "  Output   : $resolvedOutput"

if ($DryRun) {
    Write-Host "[DryRun] Would run: npx wrangler d1 export $DatabaseName --config `"$resolvedConfig`" --remote --output `"$resolvedOutput`"" -ForegroundColor Yellow
    Write-Host "[DryRun] Would write SHA-256 checksum to: $shaPath" -ForegroundColor Yellow
    if (-not $SkipVerify) {
        Write-Host "[DryRun] Would verify backup via: node `"$VerifyScript`" `"$resolvedOutput`"" -ForegroundColor Yellow
    }
    exit 0
}

if (-not (Test-Path -LiteralPath $resolvedConfig -PathType Leaf)) {
    throw "Wrangler config not found at '$resolvedConfig'. Run .\scripts\setup-cloudflare.ps1 first or pass -ConfigPath."
}

$outParent = [System.IO.Path]::GetDirectoryName($resolvedOutput)
if (-not [string]::IsNullOrEmpty($outParent)) {
    [void][System.IO.Directory]::CreateDirectory($outParent)
}

Push-Location -LiteralPath $CfHubDir
try {
    Write-Host '[Backup] Exporting remote D1 database via Wrangler... / 正在导出云端 D1 备份...' -ForegroundColor Cyan
    $exportLog = & npx wrangler d1 export $DatabaseName --config $resolvedConfig --remote --output $resolvedOutput 2>&1
    $exportExit = $LASTEXITCODE
    foreach ($line in $exportLog) {
        $text = [string]$line
        if ($text -notmatch 'X-Amz-') {
            Write-Host "  $text"
        }
    }
    if ($exportExit -ne 0) {
        throw "Cloudflare D1 export failed with exit code $exportExit."
    }
} finally {
    Pop-Location
}

if (-not (Test-Path -LiteralPath $resolvedOutput -PathType Leaf)) {
    throw "Expected backup SQL file was not created: '$resolvedOutput'"
}

$hash = (Get-FileHash -LiteralPath $resolvedOutput -Algorithm SHA256).Hash.ToLowerInvariant()
$fileName = [System.IO.Path]::GetFileName($resolvedOutput)
[System.IO.File]::WriteAllText($shaPath, "$hash  $fileName`n", (New-Object System.Text.UTF8Encoding($false)))
Write-Host "[Backup] Wrote SHA-256 checksum ($hash) -> $shaPath" -ForegroundColor Green

if (-not $SkipVerify) {
    if (-not (Test-Path -LiteralPath $VerifyScript -PathType Leaf)) {
        throw "Verification script missing: '$VerifyScript'"
    }
    Write-Host '[Backup] Verifying SQL dump in isolated :memory: SQLite... / 正在内存 SQLite 中校验完整性与外键...' -ForegroundColor Cyan
    & node $VerifyScript $resolvedOutput
    if ($LASTEXITCODE -ne 0) {
        throw "Backup verification failed with exit code $LASTEXITCODE."
    }
}

Write-Host "[Backup] Completed successfully / 备份与校验完成: $resolvedOutput" -ForegroundColor Green
exit 0
