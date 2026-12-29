<#
.SYNOPSIS
  Zero-build Windows 10/11 release installer for agy-family-control (D-04).

.DESCRIPTION
  Downloads the pre-built `agy-family-control-win-x64.zip` and `SHA256SUMS.txt`
  from GitHub Releases, strictly verifies the SHA-256 digest, checks Node.js >= 22.5.0,
  extracts cleanly into `%USERPROFILE%\.gemini\config\plugins\agy-family-control`,
  runs official `agy.exe plugin validate --strict` (when available), and attempts
  best-effort MCP Server hot-reload.

  No Git, pnpm, or TypeScript build toolchain required — built for non-technical
  family members on Windows 10/11 x64.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Version v0.9.1 -Force
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$Repo = 'Cunningham520/agy-family-control',

    [Parameter()]
    [string]$Version = 'latest',

    [Parameter()]
    [string]$TargetDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'),

    [Parameter()]
    [string]$DataDir = (Join-Path -Path $(if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }) -ChildPath 'agy-family-control\state'),

    [Parameter()]
    [string]$JoinPackage = '',

    [Parameter()]
    [string]$AssetZipPath = '',

    [Parameter()]
    [string]$ChecksumsPath = '',

    [Parameter()]
    [string]$SignaturePath = '',

    [Parameter()]
    [switch]$VerifyAttestation,

    [Parameter()]
    [switch]$DryRun,

    [Parameter()]
    [switch]$Force,

    [Parameter()]
    [switch]$SkipHotReload
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Parse-NodeSemVer {
    param([string]$RawVersion)
    if ([string]::IsNullOrWhiteSpace($RawVersion)) { return $null }
    $clean = $RawVersion.Trim().TrimStart('v', 'V')
    if ($clean -match '^(\d+)\.(\d+)\.(\d+)') {
        return [pscustomobject]@{
            Raw   = "$($Matches[1]).$($Matches[2]).$($Matches[3])"
            Major = [int]$Matches[1]
            Minor = [int]$Matches[2]
            Patch = [int]$Matches[3]
        }
    }
    return $null
}

function Test-NodeMeetsMinimum {
    param([Parameter(Mandatory = $true)]$Ver)
    return ($Ver.Major -gt 22) -or ($Ver.Major -eq 22 -and $Ver.Minor -ge 5)
}

function Resolve-BestNodeRuntime {
    $rawCandidates = [System.Collections.Generic.List[string]]::new()
    $pathCmds = @(Get-Command -Name 'node.exe' -All -CommandType Application -ErrorAction SilentlyContinue)
    foreach ($cmd in $pathCmds) {
        if ($null -ne $cmd -and -not [string]::IsNullOrWhiteSpace($cmd.Source)) {
            $rawCandidates.Add($cmd.Source)
        }
    }
    foreach ($extra in @(
        $(if (-not [string]::IsNullOrWhiteSpace($env:NVM_SYMLINK)) { Join-Path -Path $env:NVM_SYMLINK -ChildPath 'node.exe' }),
        $(if (-not [string]::IsNullOrWhiteSpace($env:FNM_MULTISHELL_PATH)) { Join-Path -Path $env:FNM_MULTISHELL_PATH -ChildPath 'node.exe' }),
        $(if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { Join-Path -Path $env:LOCALAPPDATA -ChildPath 'Programs\nodejs\node.exe' }),
        $(if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) { Join-Path -Path $env:ProgramFiles -ChildPath 'nodejs\node.exe' })
    )) {
        if (-not [string]::IsNullOrWhiteSpace($extra)) {
            $rawCandidates.Add($extra)
        }
    }

    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    $probed = @()
    $idx = 0
    foreach ($cand in $rawCandidates) {
        if (-not (Test-Path -LiteralPath $cand -PathType Leaf)) { continue }
        $full = [System.IO.Path]::GetFullPath($cand)
        if (-not $seen.Add($full)) { continue }
        try {
            $v = (& $full -p 'process.versions.node' 2>$null | Out-String).Trim()
            if ($LASTEXITCODE -eq 0) {
                $parsed = Parse-NodeSemVer -RawVersion $v
                if ($null -ne $parsed) {
                    $probed += [pscustomobject]@{
                        Path     = $full
                        Version  = $parsed
                        MeetsMin = (Test-NodeMeetsMinimum -Ver $parsed)
                        Order    = $idx
                    }
                    $idx++
                }
            }
        } catch {
            # Skip non-runnable binary
        }
    }

    if ($probed.Count -eq 0) {
        throw (
            "Node.js >= 22.5.0 (Windows x64) is required before installing agy-family-control.`n" +
            "安装前需要 Node.js >= 22.5.0（Windows x64）。`n`n" +
            "Quick install via winget / 一键安装命令:`n" +
            "  winget install OpenJS.NodeJS.LTS`n`n" +
            "Or download installer / 或手动下载安装包:`n" +
            "  https://nodejs.org/`n" +
            "After installing Node.js, re-open PowerShell and run this script again. / 安装后请重开 PowerShell 再次运行本脚本。"
        )
    }

    $valid = @($probed | Where-Object { $_.MeetsMin })
    if ($valid.Count -gt 0) {
        return ($valid | Sort-Object -Property @(
            @{ Expression = { $_.Version.Major }; Descending = $true },
            @{ Expression = { $_.Version.Minor }; Descending = $true },
            @{ Expression = { $_.Version.Patch }; Descending = $true },
            @{ Expression = { $_.Order }; Descending = $false }
        ) | Select-Object -First 1)
    }

    $highest = $probed | Sort-Object -Property @(
        @{ Expression = { $_.Version.Major }; Descending = $true },
        @{ Expression = { $_.Version.Minor }; Descending = $true },
        @{ Expression = { $_.Version.Patch }; Descending = $true }
    ) | Select-Object -First 1

    throw (
        "Node.js >= 22.5.0 is required (found v$($highest.Version.Raw) at '$($highest.Path)').`n" +
        "需要 Node.js >= 22.5.0（当前最高为 v$($highest.Version.Raw)）。`n" +
        "Upgrade via: winget install OpenJS.NodeJS.LTS  or  https://nodejs.org/"
    )
}

function Parse-ExpectedSha256 {
    param(
        [Parameter(Mandatory = $true)][string]$ChecksumsContent,
        [Parameter(Mandatory = $true)][string]$AssetFileName
    )
    $lines = $ChecksumsContent -split "`r?`n"
    foreach ($line in $lines) {
        $trimmed = $line.Trim()
        if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.StartsWith('#')) {
            continue
        }
        if ($trimmed -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') {
            $hash = $Matches[1].ToLowerInvariant()
            $name = $Matches[2].Trim()
            if ($name -ieq $AssetFileName -or ([System.IO.Path]::GetFileName($name) -ieq $AssetFileName)) {
                return $hash
            }
        }
    }
    return $null
}

function Expand-ZipArchiveSafely {
    param(
        [Parameter(Mandatory = $true)][string]$ZipPath,
        [Parameter(Mandatory = $true)][string]$DestinationDir
    )
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [void][System.IO.Directory]::CreateDirectory($DestinationDir)
    $destFull = [System.IO.Path]::GetFullPath($DestinationDir).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar

    $archive = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
        foreach ($entry in $archive.Entries) {
            if ([string]::IsNullOrEmpty($entry.FullName)) {
                continue
            }
            $rel = $entry.FullName.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $outPath = [System.IO.Path]::GetFullPath((Join-Path -Path $DestinationDir -ChildPath $rel))
            if (-not $outPath.StartsWith($destFull, [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "Refusing unsafe zip archive entry (path traversal detected): $($entry.FullName)"
            }
            if ($entry.FullName.EndsWith('/') -or $entry.FullName.EndsWith('\')) {
                [void][System.IO.Directory]::CreateDirectory($outPath)
            } else {
                $parent = [System.IO.Path]::GetDirectoryName($outPath)
                if (-not [string]::IsNullOrEmpty($parent)) {
                    [void][System.IO.Directory]::CreateDirectory($parent)
                }
                [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $outPath, $true)
            }
        }
    } finally {
        $archive.Dispose()
    }
}

function Remove-TempDirQuietly {
    param([string]$Path)
    if (-not [string]::IsNullOrWhiteSpace($Path) -and (Test-Path -LiteralPath $Path)) {
        Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue
    }
}

function Remove-StaleEmptyStageDirsBestEffort {
    param(
        [Parameter(Mandatory = $true)][string[]]$SearchRoots,
        [Parameter()][string[]]$ExcludePaths = @(),
        [Parameter()][int]$StalePluginDirMinutes = 15
    )
    $excludeSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($ex in $ExcludePaths) {
        if (-not [string]::IsNullOrWhiteSpace($ex)) {
            try {
                [void]$excludeSet.Add([System.IO.Path]::GetFullPath($ex).TrimEnd('\', '/'))
            } catch {}
        }
    }
    $seenRoots = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    $pluginMarkers = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($m in @('plugin.json', 'integrity-manifest.json', 'dist', 'sidecars', '_pruned')) {
        [void]$pluginMarkers.Add($m)
    }
    $cutoffUtc = [DateTime]::UtcNow.AddMinutes(-[Math]::Abs($StalePluginDirMinutes))
    foreach ($root in $SearchRoots) {
        if ([string]::IsNullOrWhiteSpace($root) -or -not (Test-Path -LiteralPath $root -PathType Container)) {
            continue
        }
        $normRoot = [System.IO.Path]::GetFullPath($root).TrimEnd('\', '/')
        if (-not $seenRoots.Add($normRoot)) {
            continue
        }
        $stageDirs = @()
        foreach ($pattern in @('.agy-stage-*', '.agy-previous-*', '.agy-prev-*')) {
            $stageDirs += @(Get-ChildItem -LiteralPath $normRoot -Directory -Force -Filter $pattern -ErrorAction SilentlyContinue)
        }
        foreach ($sd in $stageDirs) {
            try {
                $fullSd = [System.IO.Path]::GetFullPath($sd.FullName).TrimEnd('\', '/')
                if ($excludeSet.Contains($fullSd)) { continue }
                if (($sd.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
                $descendants = @(Get-ChildItem -LiteralPath $fullSd -Force -Recurse -ErrorAction SilentlyContinue)
                $hasFile = $false
                $hasReparse = $false
                foreach ($d in $descendants) {
                    if (($d.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                        $hasReparse = $true
                        break
                    }
                    if (-not $d.PSIsContainer) {
                        $hasFile = $true
                    }
                }
                if ($hasReparse) { continue }
                if (-not $hasFile) {
                    foreach ($sub in @($descendants | Sort-Object { $_.FullName.Length } -Descending)) {
                        try { [System.IO.Directory]::Delete($sub.FullName, $false) } catch {}
                    }
                    [System.IO.Directory]::Delete($fullSd, $false)
                    continue
                }
                if ($sd.LastWriteTimeUtc -le $cutoffUtc) {
                    $topEntries = @(Get-ChildItem -LiteralPath $fullSd -Force -ErrorAction SilentlyContinue)
                    $looksLikePlugin = $false
                    foreach ($te in $topEntries) {
                        if ($pluginMarkers.Contains($te.Name)) {
                            $looksLikePlugin = $true
                            break
                        }
                    }
                    if ($looksLikePlugin) {
                        Remove-Item -LiteralPath $fullSd -Recurse -Force -ErrorAction SilentlyContinue
                    }
                }
            } catch {
                # Best-effort only: never fail if a stale stage/previous directory is locked
            }
        }
    }
}

# Validate Repo slug format strictly (owner/repo)
if ($Repo -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
    throw "Invalid GitHub repository slug '$Repo'. Expected '<owner>/<repo>'."
}

$assetName = 'agy-family-control-win-x64.zip'
$checksumFileName = 'SHA256SUMS.txt'

if ($Version -ieq 'latest') {
    $baseReleaseUrl = "https://github.com/$Repo/releases/latest/download"
} else {
    $normalizedTag = if ($Version.StartsWith('v')) { $Version } else { "v$Version" }
    if ($normalizedTag -notmatch '^v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9_.-]+)?$') {
        throw "Invalid release version tag '$Version'. Expected 'latest' or semver tag like 'v0.9.1'."
    }
    $baseReleaseUrl = "https://github.com/$Repo/releases/download/$normalizedTag"
}

$zipUrl = "$baseReleaseUrl/$assetName"
$checksumsUrl = "$baseReleaseUrl/$checksumFileName"

Write-Host "==================================================================" -ForegroundColor DarkCyan
Write-Host " agy-family-control · Windows Zero-Build Release Installer (v0.9.1)" -ForegroundColor White
Write-Host " Windows 免编译发行包安装器（SHA-256 严格校验 · 零管理员权限）" -ForegroundColor Gray
Write-Host "==================================================================" -ForegroundColor DarkCyan

# 1. Verify Node.js >= 22.5.0
$nodeInfo = Resolve-BestNodeRuntime
Write-Host "[Release] Verified Node.js v$($nodeInfo.Version.Raw) ($($nodeInfo.Path))" -ForegroundColor Green

$resolvedTarget = [System.IO.Path]::GetFullPath($TargetDir)
$resolvedData = [System.IO.Path]::GetFullPath($DataDir)

if ($DryRun) {
    if (-not [string]::IsNullOrWhiteSpace($AssetZipPath)) {
        Write-Host "[DryRun] Local archive : $AssetZipPath"
        Write-Host "[DryRun] Local checksums: $ChecksumsPath"
    } else {
        Write-Host "[DryRun] Download ZIP  : $zipUrl"
        Write-Host "[DryRun] Download SHA  : $checksumsUrl"
    }
    Write-Host "[DryRun] TargetDir     : $resolvedTarget"
    Write-Host "[DryRun] DataDir       : $resolvedData"
    Write-Host "[DryRun] Would verify SHA-256 strictly, extract safely, install plugin bundle, validate with agy.exe --strict, and attempt best-effort MCP hot-reload."
    exit 0
}

$stageRoot = Join-Path -Path ([System.IO.Path]::GetTempPath()) -ChildPath ("agy-fc-release-" + [System.Guid]::NewGuid().ToString('N').Substring(0, 12))
$extractDir = Join-Path -Path $stageRoot -ChildPath 'extracted'
[void][System.IO.Directory]::CreateDirectory($stageRoot)

try {
    $localZip = ''
    $localSha = ''

    if (-not [string]::IsNullOrWhiteSpace($AssetZipPath)) {
        if (-not (Test-Path -LiteralPath $AssetZipPath -PathType Leaf)) {
            throw "Local archive not found / 本地压缩包不存在: '$AssetZipPath'"
        }
        $localZip = [System.IO.Path]::GetFullPath($AssetZipPath)
        $localSha = if (-not [string]::IsNullOrWhiteSpace($ChecksumsPath)) {
            [System.IO.Path]::GetFullPath($ChecksumsPath)
        } else {
            Join-Path -Path ([System.IO.Path]::GetDirectoryName($localZip)) -ChildPath $checksumFileName
        }
        if (-not (Test-Path -LiteralPath $localSha -PathType Leaf)) {
            throw "SHA256SUMS.txt not found / 未找到 SHA256SUMS.txt 校验文件: '$localSha'"
        }
        $localSig = if (-not [string]::IsNullOrWhiteSpace($SignaturePath)) {
            [System.IO.Path]::GetFullPath($SignaturePath)
        } else {
            "$localSha.sig"
        }
        Write-Host "[Release] Using local archive / 使用本地离线发行包: $localZip"
    } else {
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        } catch {
            # Modern .NET / PowerShell 7 negotiates TLS 1.2/1.3 automatically
        }
        $localZip = Join-Path -Path $stageRoot -ChildPath $assetName
        $localSha = Join-Path -Path $stageRoot -ChildPath $checksumFileName
        $localSig = "$localSha.sig"

        Write-Host "[Release] Downloading $checksumFileName from GitHub Releases... / 正在下载校验清单..."
        Invoke-WebRequest -Uri $checksumsUrl -OutFile $localSha -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 30

        if (-not [string]::IsNullOrWhiteSpace($env:AGY_FC_RELEASE_PUBKEY_SPKI_B64)) {
            Write-Host "[Release] Downloading $checksumFileName.sig from GitHub Releases... / 正在下载 Ed25519 签名..."
            Invoke-WebRequest -Uri "$checksumsUrl.sig" -OutFile $localSig -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 30
        }

        Write-Host "[Release] Downloading $assetName from GitHub Releases... / 正在下载 Windows 插件包..."
        Invoke-WebRequest -Uri $zipUrl -OutFile $localZip -UseBasicParsing -MaximumRedirection 5 -TimeoutSec 120
    }

    # 1b. Optional Ed25519 signature verification when AGY_FC_RELEASE_PUBKEY_SPKI_B64 is set
    if (-not [string]::IsNullOrWhiteSpace($env:AGY_FC_RELEASE_PUBKEY_SPKI_B64)) {
        if (-not (Test-Path -LiteralPath $localSig -PathType Leaf)) {
            throw "AGY_FC_RELEASE_PUBKEY_SPKI_B64 is set but signature file was not found: '$localSig'."
        }
        $verifySigJs = 'const fs=require("node:fs"),c=require("node:crypto");const [sf,gf,pk]=process.argv.slice(1);const pub=c.createPublicKey({key:Buffer.from(pk.trim(),"base64"),format:"der",type:"spki"});if(!c.verify(null,fs.readFileSync(sf),pub,Buffer.from(fs.readFileSync(gf,"utf8").trim(),"base64")))process.exit(1);'
        & $nodeInfo.Path -e $verifySigJs $localSha $localSig $env:AGY_FC_RELEASE_PUBKEY_SPKI_B64
        if ($LASTEXITCODE -ne 0) {
            throw "Ed25519 signature verification FAILED for '$localSha'! Aborting installation."
        }
        Write-Host "[Release] Ed25519 signature verified OK / Ed25519 签名校验通过" -ForegroundColor Green
    }

    # 1c. Optional GitHub Actions SLSA build provenance attestation check
    if ($VerifyAttestation) {
        $ghCmd = Get-Command -Name 'gh' -CommandType Application -ErrorAction SilentlyContinue
        if ($null -eq $ghCmd) {
            throw "'gh' CLI is required when -VerifyAttestation is enabled."
        }
        Write-Host "[Release] Verifying SLSA build attestation via gh attestation verify..."
        & $ghCmd.Source attestation verify $localZip --repo $Repo
        if ($LASTEXITCODE -ne 0) {
            throw "SLSA attestation verification FAILED for '$localZip'! Aborting installation."
        }
        Write-Host "[Release] SLSA attestation verified OK / SLSA 构建证明校验通过" -ForegroundColor Green
    }

    # 2. Strict SHA-256 verification
    $checksumsText = Get-Content -LiteralPath $localSha -Raw -Encoding UTF8
    $expectedHash = Parse-ExpectedSha256 -ChecksumsContent $checksumsText -AssetFileName $assetName
    if ([string]::IsNullOrWhiteSpace($expectedHash)) {
        throw "Could not find a valid SHA-256 entry for '$assetName' in '$localSha'. / 校验清单中未找到 $assetName 的 SHA-256 摘要。"
    }
    $actualHash = (Get-FileHash -LiteralPath $localZip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) {
        throw (
            "SHA-256 verification FAILED! Aborting installation.`n" +
            "SHA-256 完整性校验失败！已中止安装。`n" +
            "  Expected: $expectedHash`n" +
            "  Actual  : $actualHash"
        )
    }
    Write-Host "[Release] SHA-256 verified OK ($actualHash) / SHA-256 校验通过" -ForegroundColor Green

    # 3. Safe extraction (Zip Slip protected)
    Expand-ZipArchiveSafely -ZipPath $localZip -DestinationDir $extractDir

    # Locate bundle root (either extractDir directly or single nested directory)
    $bundleRoot = $extractDir
    if (-not (Test-Path -LiteralPath (Join-Path -Path $bundleRoot -ChildPath 'plugin.json') -PathType Leaf)) {
        $subDirs = @(Get-ChildItem -LiteralPath $extractDir -Directory)
        if ($subDirs.Count -eq 1 -and (Test-Path -LiteralPath (Join-Path -Path $subDirs[0].FullName -ChildPath 'plugin.json') -PathType Leaf)) {
            $bundleRoot = $subDirs[0].FullName
        } else {
            throw "Extracted release archive does not contain plugin.json. / 解压后的发行包缺少 plugin.json。"
        }
    }

    # 4. Delegate installation to bundled install.ps1 (ensuring identical allowlist, preview-*.png exclusion, agy validate --strict, and hot-reload)
    $bundledInstaller = Join-Path -Path $bundleRoot -ChildPath 'install.ps1'
    if (-not (Test-Path -LiteralPath $bundledInstaller -PathType Leaf)) {
        throw "Release archive is missing bundled install.ps1. / 发行包缺少内置 install.ps1。"
    }

    $installParams = @{
        SourceDir = $bundleRoot
        TargetDir = $resolvedTarget
        DataDir   = $resolvedData
    }
    if (-not [string]::IsNullOrWhiteSpace($JoinPackage)) { $installParams['JoinPackage'] = $JoinPackage }
    if ($Force) { $installParams['Force'] = $true }
    if ($SkipHotReload) { $installParams['SkipHotReload'] = $true }

    & $bundledInstaller @installParams
    if ($LASTEXITCODE -ne 0) {
        throw "Bundled install.ps1 exited with code $LASTEXITCODE."
    }

    $targetParent = Split-Path -Parent $resolvedTarget
    $targetGrandParent = Split-Path -Parent $targetParent
    $cleanupRoots = if (((Split-Path -Leaf $targetParent) -ieq 'plugins') -and (-not [string]::IsNullOrWhiteSpace($targetGrandParent))) {
        @($targetParent, $targetGrandParent)
    } else {
        @($targetParent)
    }
    Remove-StaleEmptyStageDirsBestEffort -SearchRoots $cleanupRoots -ExcludePaths @($resolvedTarget)

    Write-Host ""
    Write-Host "==================================================================" -ForegroundColor Green
    Write-Host " Next Steps / 下一步上手指引" -ForegroundColor White
    Write-Host "==================================================================" -ForegroundColor Green
    Write-Host "1. Open Antigravity -> Plugins Manager -> verify 'agy-family-control' is enabled."
    Write-Host "   打开 Antigravity -> Plugins Manager，确认 'agy-family-control' 已启用。"
    Write-Host "2. Offline mode works immediately! To join a family hub, open the MCP App panel"
    Write-Host "   ('Family Quota Control' / '家庭配额控制') -> 'Sync & Safety' (绑定与安全) tab"
    Write-Host "   and paste the admin's one-click join string (agy-join://v1/...) + Family Passkey,"
    Write-Host "   or run in terminal: agy-family-control join `"agy-join://v1/...`""
    Write-Host "   离线单机模式立即可用！如需加入家庭组，打开「家庭配额控制」面板 ->「绑定与安全」标签页，粘贴加入串与家庭口令即可。"
    Write-Host "3. To uninstall later, run:"
    Write-Host "   如需卸载，请运行：powershell -ExecutionPolicy Bypass -File `"$resolvedTarget\uninstall.ps1`""
    Write-Host ""
} finally {
    Remove-TempDirQuietly -Path $stageRoot
}

exit 0
