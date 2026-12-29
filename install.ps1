<#
.SYNOPSIS
  Zero-privilege Windows 10/11 installer for the agy-family-control Antigravity plugin (v0.9.1).

.DESCRIPTION
  Installs agy-family-control as a standard user-space Antigravity plugin without
  administrator elevation, .lnk shortcut tampering, Windows Services, or WFP network
  drivers. Safe across non-ASCII / Unicode Windows user profile paths.

  Architecture disclosure:
  - Core plugin (MCP App, Monitor Sidecar, Lifecycle Hooks, local LS Connect RPC)
    is 100% native and zero-CDP with zero Google OAuth/cookie contact.
  - Optional Composer HUD enhancement (sidecars/monitor/composer-hud-bridge.mjs)
    passively attaches ONLY to verified Antigravity workbench targets on an already-open
    local loopback DevToolsActivePort solely for inline UI overlay when available;
    all core features work natively without it.
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$TargetDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'),

    [Parameter()]
    [string]$SourceDir = '',

    [Parameter()]
    [string]$DataDir = (Join-Path -Path $(if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }) -ChildPath 'agy-family-control\state'),

    [Parameter()]
    [string]$JoinPackage = '',

    [Parameter()]
    [switch]$DryRun,

    [Parameter()]
    [switch]$Force,

    [Parameter()]
    [switch]$SkipHotReload
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-FsWithRetry {
    param(
        [Parameter(Mandatory = $true)]
        [scriptblock]$Action,

        [Parameter()]
        [string]$OperationName = 'filesystem operation'
    )

    $delaysMs = @(15, 30, 60, 120, 240)
    $attempt = 0
    while ($true) {
        try {
            & $Action
            return
        } catch [System.IO.IOException], [System.UnauthorizedAccessException] {
            if ($attempt -ge $delaysMs.Count) {
                throw "Failed $OperationName after $($delaysMs.Count + 1) attempts: $($_.Exception.Message)"
            }
            Start-Sleep -Milliseconds $delaysMs[$attempt]
            $attempt++
        }
    }
}

function New-DirectorySafe {
    param([Parameter(Mandatory = $true)][string]$Path)
    Invoke-FsWithRetry -OperationName "create directory '$Path'" -Action {
        [void][System.IO.Directory]::CreateDirectory($Path)
    }
}

function Copy-FileSafe {
    param(
        [Parameter(Mandatory = $true)][string]$SourcePath,
        [Parameter(Mandatory = $true)][string]$DestinationPath
    )
    $parent = [System.IO.Path]::GetDirectoryName($DestinationPath)
    if (-not [string]::IsNullOrEmpty($parent)) {
        New-DirectorySafe -Path $parent
    }
    Invoke-FsWithRetry -OperationName "copy '$SourcePath' -> '$DestinationPath'" -Action {
        [System.IO.File]::Copy($SourcePath, $DestinationPath, $true)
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
            } catch {
                # Ignore malformed exclusion path
            }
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
                if ($excludeSet.Contains($fullSd)) {
                    continue
                }
                if (($sd.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                    continue
                }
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
                if ($hasReparse) {
                    continue
                }
                if (-not $hasFile) {
                    foreach ($sub in @($descendants | Sort-Object { $_.FullName.Length } -Descending)) {
                        try { [System.IO.Directory]::Delete($sub.FullName, $false) } catch {}
                    }
                    [System.IO.Directory]::Delete($fullSd, $false)
                    continue
                }
                # Only remove non-empty leftover temp dirs when they are clearly stale plugin upgrade bundles (>15m old)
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
                        Remove-TreeSafe -DirectoryPath $fullSd
                    }
                }
            } catch {
                # Best-effort only: never fail installation if a stale stage/previous dir is temporarily locked
            }
        }
    }
}

function Remove-TempDirWithRetry {
    param([Parameter(Mandatory = $true)][string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path) -or -not (Test-Path -LiteralPath $Path)) {
        return
    }
    for ($rmTry = 1; $rmTry -le 6; $rmTry++) {
        try {
            Remove-TreeSafe -DirectoryPath $Path
        } catch {
            Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue
        }
        if (-not (Test-Path -LiteralPath $Path)) { break }
        Start-Sleep -Milliseconds (120 * $rmTry)
    }
}

function Get-UpgradeFileCommitRank {
    param([Parameter(Mandatory = $true)][string]$RelativePath)
    $norm = $RelativePath.Replace('\', '/').ToLowerInvariant()
    if ($norm -eq 'plugin.json') { return 3 }
    if ($norm -eq 'integrity-manifest.json') { return 2 }
    if ($norm -eq 'hooks.json' -or $norm -eq 'mcp_config.json' -or $norm -eq 'sidecars/monitor/sidecar.json') { return 1 }
    return 0
}

function Remove-TreeSafe {
    param([Parameter(Mandatory = $true)][string]$DirectoryPath)
    if (-not (Test-Path -LiteralPath $DirectoryPath)) {
        return
    }
    $item = Get-Item -LiteralPath $DirectoryPath -Force
    $isReparse = (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
    if ($isReparse) {
        Invoke-FsWithRetry -OperationName "remove junction '$DirectoryPath'" -Action {
            [System.IO.Directory]::Delete($item.FullName, $false)
        }
        return
    }
    $children = @(Get-ChildItem -LiteralPath $DirectoryPath -Force)
    foreach ($child in $children) {
        if ($child.PSIsContainer) {
            Remove-TreeSafe -DirectoryPath $child.FullName
        } else {
            Invoke-FsWithRetry -OperationName "delete file '$($child.FullName)'" -Action {
                [System.IO.File]::SetAttributes($child.FullName, [System.IO.FileAttributes]::Normal)
                [System.IO.File]::Delete($child.FullName)
            }
        }
    }
    Invoke-FsWithRetry -OperationName "remove directory '$DirectoryPath'" -Action {
        [System.IO.Directory]::Delete($item.FullName, $false)
    }
}

function Test-ExcludedBundleEntry {
    param(
        [Parameter(Mandatory = $true)][string]$EntryName,
        [Parameter()][string]$RelativeDir = ''
    )
    if ($EntryName -ieq '.DS_Store' -or $EntryName -ieq 'Thumbs.db' -or $EntryName -ieq 'Desktop.ini') {
        return $true
    }
    if ($EntryName.EndsWith('.map', [System.StringComparison]::OrdinalIgnoreCase)) {
        return $true
    }
    # Exclude ~816 KB README showcase screenshots from installed plugin bundle (keep assets/logo.svg)
    if ($RelativeDir -ieq 'assets' -and $EntryName -ilike 'preview-*.png') {
        return $true
    }
    return $false
}

function Sync-TreeSafe {
    param(
        [Parameter(Mandatory = $true)][string]$SourceRoot,
        [Parameter(Mandatory = $true)][string]$DestinationRoot,
        [Parameter()][string]$RelativeDir = ''
    )
    New-DirectorySafe -Path $DestinationRoot

    $srcEntries = @(Get-ChildItem -LiteralPath $SourceRoot -Force)
    $expectedNames = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)

    foreach ($entry in $srcEntries) {
        $name = $entry.Name
        if (Test-ExcludedBundleEntry -EntryName $name -RelativeDir $RelativeDir) {
            continue
        }
        $isReparse = (($entry.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
        if ($isReparse) {
            throw "Refusing to copy symlink or reparse point inside runtime bundle: $($entry.FullName)"
        }
        [void]$expectedNames.Add($name)
    }

    # Prune stale files/subdirs inside destination directory (e.g. legacy preview-*.png or removed artifacts)
    $existingDestEntries = @(Get-ChildItem -LiteralPath $DestinationRoot -Force -ErrorAction SilentlyContinue)
    foreach ($destEntry in $existingDestEntries) {
        if (-not $expectedNames.Contains($destEntry.Name)) {
            if ($destEntry.PSIsContainer) {
                Remove-TreeSafe -DirectoryPath $destEntry.FullName
            } else {
                Invoke-FsWithRetry -OperationName "remove stale file '$($destEntry.FullName)'" -Action {
                    [System.IO.File]::SetAttributes($destEntry.FullName, [System.IO.FileAttributes]::Normal)
                    [System.IO.File]::Delete($destEntry.FullName)
                }
            }
        }
    }

    foreach ($entry in $srcEntries) {
        $name = $entry.Name
        if (-not $expectedNames.Contains($name)) {
            continue
        }
        $destChild = Join-Path -Path $DestinationRoot -ChildPath $name
        $childRel = if ([string]::IsNullOrEmpty($RelativeDir)) { $name } else { "$RelativeDir/$name" }
        if ($entry.PSIsContainer) {
            Sync-TreeSafe -SourceRoot $entry.FullName -DestinationRoot $destChild -RelativeDir $childRel
        } else {
            Copy-FileSafe -SourcePath $entry.FullName -DestinationPath $destChild
        }
    }
}

function Assert-SafeTargetPath {
    param(
        [Parameter(Mandatory = $true)][string]$CandidatePath,
        [Parameter(Mandatory = $true)][string]$RepoSourcePath
    )
    $fullCandidate = [System.IO.Path]::GetFullPath($CandidatePath).TrimEnd('\', '/')
    $fullSource = [System.IO.Path]::GetFullPath($RepoSourcePath).TrimEnd('\', '/')
    $rootDrive = [System.IO.Path]::GetPathRoot($fullCandidate).TrimEnd('\', '/')

    if ($fullCandidate.Length -lt 12 -or $fullCandidate -ieq $rootDrive) {
        throw "Unsafe TargetDir '$CandidatePath': refuses drive root or short system path."
    }
    foreach ($protected in @($env:USERPROFILE, $env:LOCALAPPDATA, $env:APPDATA, $env:SystemRoot, $env:ProgramFiles)) {
        if (-not [string]::IsNullOrWhiteSpace($protected)) {
            $normProtected = [System.IO.Path]::GetFullPath($protected).TrimEnd('\', '/')
            if ($fullCandidate -ieq $normProtected) {
                throw "Unsafe TargetDir '$CandidatePath': matches protected user/system root '$normProtected'."
            }
        }
    }
    $separator = [System.IO.Path]::DirectorySeparatorChar
    if ($fullCandidate -ieq $fullSource -or
        $fullCandidate.StartsWith($fullSource + $separator, [StringComparison]::OrdinalIgnoreCase) -or
        $fullSource.StartsWith($fullCandidate + $separator, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Unsafe TargetDir '$CandidatePath': TargetDir cannot be the source repository itself."
    }
}

function Parse-NodeSemVer {
    param([string]$RawVersion)
    if ([string]::IsNullOrWhiteSpace($RawVersion)) {
        return $null
    }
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

function Compare-SemVerDesc {
    param($A, $B)
    if ($A.Major -ne $B.Major) { return $B.Major - $A.Major }
    if ($A.Minor -ne $B.Minor) { return $B.Minor - $A.Minor }
    return $B.Patch - $A.Patch
}

function Resolve-BestNodeRuntime {
    $rawCandidates = [System.Collections.Generic.List[string]]::new()

    # 1. Search PATH first (all node.exe binary candidates, never .cmd wrappers)
    $pathCmds = @(Get-Command -Name 'node.exe' -All -CommandType Application -ErrorAction SilentlyContinue)
    foreach ($cmd in $pathCmds) {
        if ($null -ne $cmd -and -not [string]::IsNullOrWhiteSpace($cmd.Source)) {
            $rawCandidates.Add($cmd.Source)
        }
    }

    # 2. Check common Windows version-manager & standard install locations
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
    $orderIdx = 0

    foreach ($cand in $rawCandidates) {
        if (-not (Test-Path -LiteralPath $cand -PathType Leaf)) {
            continue
        }
        $fullPath = [System.IO.Path]::GetFullPath($cand)
        if (-not $seen.Add($fullPath)) {
            continue
        }
        try {
            $verStr = (& $fullPath -p 'process.versions.node' 2>$null | Out-String).Trim()
            if ($LASTEXITCODE -eq 0) {
                $parsed = Parse-NodeSemVer -RawVersion $verStr
                if ($null -ne $parsed) {
                    $probed += [pscustomobject]@{
                        Path     = $fullPath
                        Version  = $parsed
                        MeetsMin = (Test-NodeMeetsMinimum -Ver $parsed)
                        Order    = $orderIdx
                    }
                    $orderIdx++
                }
            }
        } catch {
            # Ignore non-runnable candidate
        }
    }

    if ($probed.Count -eq 0) {
        throw (
            "Node.js >= 22.5.0 (x64) was not found. / 未检测到 Node.js >= 22.5.0。`n" +
            "Install via winget / 可使用 winget 安装: winget install OpenJS.NodeJS.LTS`n" +
            "Or download from / 或前往官网下载: https://nodejs.org/"
        )
    }

    $valid = @($probed | Where-Object { $_.MeetsMin })
    if ($valid.Count -gt 0) {
        $best = $valid | Sort-Object -Property @(
            @{ Expression = { $_.Version.Major }; Descending = $true },
            @{ Expression = { $_.Version.Minor }; Descending = $true },
            @{ Expression = { $_.Version.Patch }; Descending = $true },
            @{ Expression = { $_.Order }; Descending = $false }
        ) | Select-Object -First 1
        return $best
    }

    $highest = $probed | Sort-Object -Property @(
        @{ Expression = { $_.Version.Major }; Descending = $true },
        @{ Expression = { $_.Version.Minor }; Descending = $true },
        @{ Expression = { $_.Version.Patch }; Descending = $true }
    ) | Select-Object -First 1

    throw (
        "Node.js >= 22.5.0 is required for agy-family-control (found v$($highest.Version.Raw) at '$($highest.Path)'). / " +
        "需要 Node.js >= 22.5.0（当前最高版本为 v$($highest.Version.Raw)，路径 '$($highest.Path)'）。`n" +
        "Upgrade via / 请升级: winget install OpenJS.NodeJS.LTS  or  https://nodejs.org/"
    )
}

function Resolve-AgyCliExecutable {
    $pathAgy = Get-Command -Name 'agy.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -ne $pathAgy -and (Test-Path -LiteralPath $pathAgy.Source -PathType Leaf)) {
        return $pathAgy.Source
    }
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        foreach ($relCandidate in @(
            'agy\bin\agy.exe',
            'Programs\Antigravity IDE\resources\app\bin\agy.exe',
            'Programs\Antigravity\resources\app\bin\agy.exe'
        )) {
            $cand = Join-Path -Path $env:LOCALAPPDATA -ChildPath $relCandidate
            if (Test-Path -LiteralPath $cand -PathType Leaf) {
                return $cand
            }
        }
    }
    return $null
}

function Get-LatestWriteUtc {
    param(
        [Parameter(Mandatory = $true)][string[]]$Roots,
        [Parameter()][string[]]$ExcludeDirs = @('node_modules', 'dist', '.wrangler')
    )
    $latest = [DateTime]::MinValue
    foreach ($root in $Roots) {
        if (-not (Test-Path -LiteralPath $root)) {
            continue
        }
        $files = @(Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue)
        foreach ($f in $files) {
            $skip = $false
            foreach ($ex in $ExcludeDirs) {
                if ($f.FullName -match "(?:\\|/)$([regex]::Escape($ex))(?:\\|/|$)") {
                    $skip = $true
                    break
                }
            }
            if (-not $skip -and $f.LastWriteTimeUtc -gt $latest) {
                $latest = $f.LastWriteTimeUtc
            }
        }
    }
    return $latest
}

function Invoke-BestEffortMcpHotReload {
    param(
        [Parameter()][string]$ServerName = 'agy-family-control_fc'
    )

    $endpoints = @()
    if (-not [string]::IsNullOrWhiteSpace($env:ANTIGRAVITY_LS_ADDRESS) -and -not [string]::IsNullOrWhiteSpace($env:ANTIGRAVITY_CSRF_TOKEN)) {
        $addr = $env:ANTIGRAVITY_LS_ADDRESS.Trim().TrimEnd('/')
        if ($addr -notmatch '^https?://') {
            $addr = "http://$addr"
        }
        $endpoints += [pscustomobject]@{
            BaseUrl   = $addr
            CsrfToken = $env:ANTIGRAVITY_CSRF_TOKEN.Trim()
        }
    }

    $daemonDir = Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\daemon'
    if (Test-Path -LiteralPath $daemonDir -PathType Container) {
        $hubFiles = @(Get-ChildItem -LiteralPath $daemonDir -Filter 'hub_*.json' -File -ErrorAction SilentlyContinue |
            Sort-Object -Property LastWriteTimeUtc -Descending)
        foreach ($hf in $hubFiles) {
            try {
                $parsed = Get-Content -LiteralPath $hf.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
                if ($null -eq $parsed -or $null -eq $parsed.pid -or $null -eq $parsed.httpPort -or [string]::IsNullOrWhiteSpace([string]$parsed.csrfToken)) {
                    continue
                }
                $proc = Get-Process -Id ([int]$parsed.pid) -ErrorAction SilentlyContinue
                if ($null -eq $proc) {
                    continue
                }
                $endpoints += [pscustomobject]@{
                    BaseUrl   = "http://127.0.0.1:$($parsed.httpPort)"
                    CsrfToken = [string]$parsed.csrfToken
                }
            } catch {
                # Ignore malformed or transient hub json
            }
        }
    }

    if ($endpoints.Count -eq 0) {
        Write-Host "[Install] Antigravity Language Server not running; enable/reload plugin in Plugins Manager or restart Antigravity."
        Write-Host "          未检测到运行中的 Antigravity；请在 Plugins Manager 中启用/重载插件或重启 Antigravity。"
        return $false
    }

    $payload = (@{ serverName = $ServerName } | ConvertTo-Json -Compress)
    foreach ($ep in $endpoints) {
        try {
            $uri = "$($ep.BaseUrl)/exa.language_server_pb.LanguageServerService/RefreshMcpServers"
            $headers = @{
                'Content-Type'             = 'application/json'
                'Connect-Protocol-Version' = '1'
                'x-codeium-csrf-token'     = $ep.CsrfToken
            }
            $resp = Invoke-WebRequest -Uri $uri -Method Post -Headers $headers -Body $payload -TimeoutSec 3 -UseBasicParsing -ErrorAction Stop
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300) {
                Write-Host "[Install] Hot-reloaded MCP Server '$ServerName' via local Language Server RPC."
                Write-Host "          已通过本机 Language Server 热重载 MCP 服务 '$ServerName'。"
                Write-Host "[Install] Note: Monitor Sidecar updates still require toggling the plugin in Plugins Manager or restarting Antigravity."
                Write-Host "          提示：Sidecar 监控与行内 HUD 更新仍需在 Plugins Manager 中重新开关插件或重启 Antigravity 生效。"
                return $true
            }
        } catch {
            # Best-effort only: try next endpoint or fall through silently
        }
    }

    Write-Host "[Install] Could not hot-reload MCP Server automatically; please reload plugin in Plugins Manager or restart Antigravity."
    Write-Host "          未能自动热重载 MCP 服务；请在 Plugins Manager 中重载插件或重启 Antigravity。"
    return $false
}

# 1. Verify Node.js >= 22.5.0 using pure binary execution (highest valid version across PATH + standard installs)
$nodeInfo = Resolve-BestNodeRuntime
$nodeExe = $nodeInfo.Path
$rawNodeVer = $nodeInfo.Version.Raw

# 2. Validate SourceDir & TargetDir boundaries
if ([string]::IsNullOrWhiteSpace($SourceDir)) {
    if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
        $SourceDir = $PSScriptRoot
    } elseif (-not [string]::IsNullOrWhiteSpace($MyInvocation.MyCommand.Path)) {
        $SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
    } else {
        $SourceDir = (Get-Location).Path
    }
}
if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) {
    throw "Source directory does not exist / 源目录不存在: '$SourceDir'"
}
$resolvedSource = [System.IO.Path]::GetFullPath($SourceDir)
$resolvedTarget = [System.IO.Path]::GetFullPath($TargetDir)
$resolvedData = [System.IO.Path]::GetFullPath($DataDir)
$defaultLiveTarget = [System.IO.Path]::GetFullPath((Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'))
Assert-SafeTargetPath -CandidatePath $resolvedTarget -RepoSourcePath $resolvedSource

function Parse-JoinPackagePreview {
    param([string]$RawJoinUri)
    $trimmed = if ($null -eq $RawJoinUri) { '' } else { $RawJoinUri.Trim() }
    if ([string]::IsNullOrWhiteSpace($trimmed)) {
        return $null
    }
    if (-not $trimmed.StartsWith('agy-join://v1/', [System.StringComparison]::Ordinal)) {
        throw "Invalid -JoinPackage URI: must start with 'agy-join://v1/'. / 无效的加入串，必须以 agy-join://v1/ 开头。"
    }
    $b64Url = $trimmed.Substring('agy-join://v1/'.Length)
    if ([string]::IsNullOrWhiteSpace($b64Url) -or $b64Url -notmatch '^[A-Za-z0-9_-]+$' -or $b64Url.Length -gt 2048) {
        throw "Malformed -JoinPackage payload encoding."
    }
    $b64 = $b64Url.Replace('-', '+').Replace('_', '/')
    switch ($b64.Length % 4) {
        2 { $b64 += '==' }
        3 { $b64 += '=' }
    }
    $jsonText = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64))
    $parsed = $jsonText | ConvertFrom-Json
    if ($null -eq $parsed -or [int]$parsed.v -ne 1 -or [string]::IsNullOrWhiteSpace([string]$parsed.endpointUrl) -or [string]::IsNullOrWhiteSpace([string]$parsed.familyId) -or [string]::IsNullOrWhiteSpace([string]$parsed.enrollmentCode)) {
        throw "Invalid -JoinPackage JSON payload (missing v=1, endpointUrl, familyId, or enrollmentCode)."
    }
    return [pscustomobject]@{
        JoinUri        = $trimmed
        EndpointUrl    = [string]$parsed.endpointUrl
        FamilyId       = [string]$parsed.familyId
        EnrollmentCode = [string]$parsed.enrollmentCode
        DashboardUrl   = if ($parsed.PSObject.Properties['dashboardUrl']) { [string]$parsed.dashboardUrl } else { '' }
    }
}

$parsedJoinPackage = Parse-JoinPackagePreview -RawJoinUri $JoinPackage

# 3. Verify all required static plugin files exist in SourceDir
$requiredStaticFiles = @(
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    'uninstall.ps1',
    'assets\logo.svg',
    'rules\AGENTS.md',
    'sidecars\monitor\sidecar.json',
    'sidecars\monitor\main.mjs',
    'sidecars\monitor\composer-hud-bridge.mjs',
    'sidecars\monitor\composer-hud-client.js',
    'sidecars\monitor\relaunch-antigravity.cmd',
    'sidecars\monitor\win32-toast.mjs',
    'sidecars\monitor\win32-vote-popup.mjs',
    'skills\family-control\SKILL.md',
    'LICENSE',
    'PRIVACY.md',
    'README.md'
)
foreach ($relFile in $requiredStaticFiles) {
    $checkPath = Join-Path -Path $resolvedSource -ChildPath $relFile
    if (-not (Test-Path -LiteralPath $checkPath -PathType Leaf)) {
        throw "Required plugin file missing from source directory / 缺少必需插件文件: '$checkPath'"
    }
}

# 4. Verify all required dist/ runtime artifacts & integrity manifest exist (or run pnpm build when installing from source repo)
$requiredDistFiles = @(
    'integrity-manifest.json',
    'dist\hooks\hook-runner.mjs',
    'dist\hooks\sync-detached.mjs',
    'dist\mcp-app\server.mjs',
    'dist\mcp-app\app.html',
    'dist\cli\agy-family-control.mjs'
)

function Get-MissingDistFiles {
    param([string]$Root)
    $missing = @()
    foreach ($rel in $requiredDistFiles) {
        if (-not (Test-Path -LiteralPath (Join-Path -Path $Root -ChildPath $rel) -PathType Leaf)) {
            $missing += $rel
        }
    }
    return $missing
}

$missingDist = @(Get-MissingDistFiles -Root $resolvedSource)
if ($missingDist.Count -gt 0) {
    $pkgJsonPath = Join-Path -Path $resolvedSource -ChildPath 'package.json'
    if ($DryRun) {
        if (Test-Path -LiteralPath $pkgJsonPath -PathType Leaf) {
            Write-Host "[DryRun] Missing dist/ artifacts ($($missingDist -join ', ')); would run 'pnpm build' in '$resolvedSource'."
        } else {
            throw "Runtime dist/ artifacts are missing ($($missingDist -join ', ')) in '$resolvedSource' and no package.json was found to build them."
        }
    } else {
        if (-not (Test-Path -LiteralPath $pkgJsonPath -PathType Leaf)) {
            throw "Runtime dist/ artifacts are missing ($($missingDist -join ', ')) in '$resolvedSource'."
        }
        $pnpmCmd = Get-Command -Name 'pnpm' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -eq $pnpmCmd) {
            throw "dist/ artifacts are missing and 'pnpm' was not found on PATH to run 'pnpm build'. / 缺少构建产物且 PATH 中未找到 pnpm。"
        }
        Write-Host "[Install] Building runtime dist/ artifacts via 'pnpm build'... / 正在执行 pnpm build 构建运行时产物..."
        Push-Location -LiteralPath $resolvedSource
        try {
            & $pnpmCmd.Source build
            if ($LASTEXITCODE -ne 0) {
                throw "'pnpm build' failed with exit code $LASTEXITCODE."
            }
        } finally {
            Pop-Location
        }
        $missingAfterBuild = @(Get-MissingDistFiles -Root $resolvedSource)
        if ($missingAfterBuild.Count -gt 0) {
            throw "Runtime dist/ artifacts still missing after 'pnpm build': $($missingAfterBuild -join ', ')"
        }
    }
}

# 4b. Warn when installing from source repo if packages/*/src/ is newer than dist/
$packagesDir = Join-Path -Path $resolvedSource -ChildPath 'packages'
if ((Test-Path -LiteralPath $packagesDir -PathType Container) -and (@(Get-MissingDistFiles -Root $resolvedSource).Count -eq 0)) {
    $srcDirs = @(Get-ChildItem -LiteralPath $packagesDir -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path -Path $_.FullName -ChildPath 'src' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Container })
    if ($srcDirs.Count -gt 0) {
        $latestSrcUtc = Get-LatestWriteUtc -Roots $srcDirs
        $oldestDistUtc = [DateTime]::MaxValue
        foreach ($rel in $requiredDistFiles) {
            $fi = Get-Item -LiteralPath (Join-Path -Path $resolvedSource -ChildPath $rel)
            if ($fi.LastWriteTimeUtc -lt $oldestDistUtc) {
                $oldestDistUtc = $fi.LastWriteTimeUtc
            }
        }
        if ($latestSrcUtc -gt $oldestDistUtc.AddSeconds(2)) {
            Write-Host "[Warning / 警告] Source files under packages/*/src/ are newer than dist/ artifacts! Run 'pnpm build' to ensure you install the latest build." -ForegroundColor Yellow
            Write-Host "                 检测到 packages/*/src/ 源码比 dist/ 产物更新，建议先运行 'pnpm build' 再安装。" -ForegroundColor Yellow
        }
    }
}

# 5. Check existing TargetDir and enforce -Force protection
$targetExists = Test-Path -LiteralPath $resolvedTarget -PathType Container
$targetHasEntries = $false
if ($targetExists) {
    $existingItems = @(Get-ChildItem -LiteralPath $resolvedTarget -Force -ErrorAction SilentlyContinue)
    $targetHasEntries = ($existingItems.Count -gt 0)
}

if ($targetHasEntries -and $Force) {
    $marker = Join-Path $resolvedTarget 'plugin.json'
    if (-not (Test-Path -LiteralPath $marker -PathType Leaf) -or
        (Get-Content -LiteralPath $marker -Raw -Encoding UTF8 | ConvertFrom-Json).name -cne 'agy-family-control') {
        throw 'Choose an empty directory or an existing agy-family-control installation.'
    }
}
$targetPrefix = $resolvedTarget.TrimEnd('\', '/') + '\'
$dataPrefix = $resolvedData.TrimEnd('\', '/') + '\'
if ($dataPrefix.StartsWith($targetPrefix, [StringComparison]::OrdinalIgnoreCase) -or
    $targetPrefix.StartsWith($dataPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Plugin and persistent data directories must be separate.'
}
if ($targetHasEntries -and (-not $Force)) {
    if ($DryRun) {
        Write-Host "[DryRun] Target directory '$resolvedTarget' already exists (pass -Force during real install to overwrite)."
    } else {
        throw "Target directory '$resolvedTarget' already exists and is not empty. Re-run with -Force to upgrade. / 目标目录已存在，请加 -Force 参数覆盖升级。"
    }
}

# Clean allowlist of runtime plugin files and directories (zero source/test/dev leakage)
$runtimeFiles = [System.Collections.Generic.List[string]]::new()
foreach ($reqRootFile in @('plugin.json', 'hooks.json', 'mcp_config.json', 'integrity-manifest.json', 'uninstall.ps1', 'LICENSE', 'PRIVACY.md', 'README.md')) {
    $runtimeFiles.Add($reqRootFile)
}
foreach ($optRootFile in @('README.zh-CN.md', 'CHANGELOG.md', 'SECURITY.md', 'THIRD_PARTY_NOTICES.md')) {
    if (Test-Path -LiteralPath (Join-Path -Path $resolvedSource -ChildPath $optRootFile) -PathType Leaf) {
        $runtimeFiles.Add($optRootFile)
    }
}

$runtimeDirs = @(
    'assets',
    'dist',
    'rules',
    'sidecars',
    'skills'
)

$agyExe = Resolve-AgyCliExecutable

if ($DryRun) {
    Write-Host "[DryRun] Verified Node.js v$rawNodeVer ($nodeExe)"
    Write-Host "[DryRun] SourceDir : $resolvedSource"
    Write-Host "[DryRun] TargetDir : $resolvedTarget"
    Write-Host "[DryRun] DataDir   : $resolvedData"
    foreach ($f in $runtimeFiles) {
        Write-Host "[DryRun] Would copy file : $f -> $(Join-Path -Path $resolvedTarget -ChildPath $f)"
    }
    foreach ($d in $runtimeDirs) {
        $extraNote = if ($d -eq 'assets') { ' (excluding preview-*.png)' } else { '' }
        Write-Host "[DryRun] Would sync dir  : $d\$extraNote -> $(Join-Path -Path $resolvedTarget -ChildPath $d)\"
    }
    if (-not (Test-Path -LiteralPath $resolvedData -PathType Container)) {
        Write-Host "[DryRun] Would initialize persistent plugin_data directory: $resolvedData"
    } else {
        Write-Host "[DryRun] Persistent plugin_data directory already present (preserved): $resolvedData"
    }
    if ($null -ne $agyExe) {
        Write-Host "[DryRun] Would validate installed bundle via: $agyExe plugin validate --strict `"$resolvedTarget`""
    }
    if (-not $SkipHotReload) {
        Write-Host "[DryRun] Would attempt best-effort RefreshMcpServers RPC when installing to default live plugin directory."
    }
    if ($null -ne $parsedJoinPackage) {
        Write-Host "[DryRun] JoinPackage validated: Hub=$($parsedJoinPackage.EndpointUrl), FamilyId=$($parsedJoinPackage.FamilyId) (passkey stays out-of-band)."
    }
    Write-Host '[DryRun] Core plugin is 100% native user-space (zero .lnk edits, zero Windows Services, zero WFP drivers; optional Composer HUD uses passive loopback DevToolsActivePort only when available).'
    exit 0
}

function Write-NextEnrollmentInstructions {
    param(
        [string]$InstalledTarget,
        [string]$NodeVer,
        $JoinInfo = $null,
        [bool]$IsUpgrade = $false
    )
    Write-Host ""
    if ($IsUpgrade) {
        Write-Host "[Install] Validated upgrade to agy-family-control v0.9.1 installed in '$InstalledTarget' (Node.js v$NodeVer)." -ForegroundColor Green
        Write-Host "          已安全升级至 agy-family-control v0.9.1（Node.js v$NodeVer）。" -ForegroundColor Green
    } else {
        Write-Host "[Install] Successfully installed agy-family-control v0.9.1 to '$InstalledTarget' (Node.js v$NodeVer)." -ForegroundColor Green
        Write-Host "          已成功安装 agy-family-control v0.9.1（Node.js v$NodeVer）。" -ForegroundColor Green
    }
    Write-Host "[Next]    1. Open Antigravity -> Plugins Manager -> verify 'agy-family-control' is enabled."
    Write-Host "             打开 Antigravity -> Plugins Manager 确认已启用插件；如需卸载可运行目录内 uninstall.ps1。"
    if ($null -ne $JoinInfo) {
        Write-Host "[Next]    2. Staged join package for Hub '$($JoinInfo.EndpointUrl)' (Family $($JoinInfo.FamilyId))." -ForegroundColor Cyan
        Write-Host "             Complete enrollment with your out-of-band Family Passkey in MCP App 'Family Quota Control' -> 'Sync & Safety' tab," -ForegroundColor Cyan
        Write-Host "             or run: agy-family-control join `"$($JoinInfo.JoinUri)`"" -ForegroundColor Cyan
        Write-Host "             已暂存加入串（中枢：$($JoinInfo.EndpointUrl)），请打开「家庭配额控制」->「绑定与安全」标签页输入家庭口令完成绑定，或在终端运行上述命令。" -ForegroundColor Cyan
    } else {
        Write-Host "[Next]    2. Offline local-only mode works immediately! To connect a Family Hub, open MCP App"
        Write-Host "             'Family Quota Control' -> 'Sync & Safety' tab (or run 'agy-family-control join <agy-join://v1/...>')."
        Write-Host "             离线单机模式立即可用！如需接入家庭云端中枢，打开「家庭配额控制」->「绑定与安全」标签页粘贴加入串与口令（或使用 CLI）。"
    }
}

function Sync-T3IsolatedSlotLinks {
    param(
        [Parameter(Mandatory = $true)][string]$PluginRootDir
    )
    if ([string]::IsNullOrWhiteSpace($PluginRootDir) -or -not (Test-Path -LiteralPath $PluginRootDir -PathType Container)) {
        return
    }
    $rootItem = Get-Item -LiteralPath $PluginRootDir -Force
    if (($rootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        return
    }
    $normRoot = [System.IO.Path]::GetFullPath($PluginRootDir).TrimEnd('\', '/')
    $homeDir = if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) { $env:USERPROFILE } else { $env:HOME }
    if ([string]::IsNullOrWhiteSpace($homeDir)) { return }

    $t3Home = ''
    $states = @()
    if (-not [string]::IsNullOrWhiteSpace($env:T3CODE_HOME)) {
        $rawT3 = $env:T3CODE_HOME.Trim()
        if ($rawT3 -eq '~') {
            $rawT3 = $homeDir
        } elseif ($rawT3.StartsWith('~/') -or $rawT3.StartsWith('~\')) {
            $rawT3 = Join-Path -Path $homeDir -ChildPath $rawT3.Substring(2)
        }
        if (-not [System.IO.Path]::IsPathRooted($rawT3)) {
            return
        }
        $t3Home = [System.IO.Path]::GetFullPath($rawT3)
        $states = @('userdata')
    } else {
        $t3Home = Join-Path -Path $homeDir -ChildPath '.t3'
        $states = @('userdata', 'dev')
    }

    $linkedCount = 0
    foreach ($state in $states) {
        $providersDir = Join-Path -Path (Join-Path -Path (Join-Path -Path $t3Home -ChildPath $state) -ChildPath 'providers') -ChildPath 'antigravity'
        if (-not (Test-Path -LiteralPath $providersDir -PathType Container)) { continue }
        $provItem = Get-Item -LiteralPath $providersDir -Force
        if (($provItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
        foreach ($slot in @(Get-ChildItem -LiteralPath $providersDir -Directory -Force -ErrorAction SilentlyContinue)) {
            if (($slot.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
            if ($slot.Name -notmatch '^[a-fA-F0-9]{64}$') { continue }
            $configDir = Join-Path -Path $slot.FullName -ChildPath 'config'
            $pluginsDir = Join-Path -Path $configDir -ChildPath 'plugins'
            $linkPath = Join-Path -Path $pluginsDir -ChildPath 'agy-family-control'
            try {
                if (Test-Path -LiteralPath $configDir) {
                    $cfgItem = Get-Item -LiteralPath $configDir -Force
                    if (($cfgItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
                }
                if (Test-Path -LiteralPath $pluginsDir) {
                    $plgItem = Get-Item -LiteralPath $pluginsDir -Force
                    if (($plgItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
                }
                if (Test-Path -LiteralPath $linkPath) {
                    $existing = Get-Item -LiteralPath $linkPath -Force
                    if (($existing.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -eq 0) {
                        continue
                    }
                    $curTarget = ''
                    if ($null -ne $existing.Target) {
                        $curTarget = if ($existing.Target -is [System.Array]) { [string]$existing.Target[0] } else { [string]$existing.Target }
                    }
                    $cleanCur = $curTarget -replace '^\\\?\?\\', ''
                    $normCur = if (-not [string]::IsNullOrWhiteSpace($cleanCur)) {
                        [System.IO.Path]::GetFullPath($cleanCur).TrimEnd('\', '/')
                    } else { '' }
                    if ($normCur -ieq $normRoot) { continue }
                    if ((-not [string]::IsNullOrWhiteSpace($normCur)) -and ([System.IO.Path]::GetFileName($normCur) -ine 'agy-family-control') -and (Test-Path -LiteralPath $normCur)) {
                        continue
                    }
                    [System.IO.Directory]::Delete($linkPath, $false)
                } else {
                    New-DirectorySafe -Path $pluginsDir
                }
                [void](New-Item -ItemType Junction -Path $linkPath -Target $normRoot -Force)
                $linkedCount++
            } catch {
                # Best-effort only: never fail core plugin installation if a T3 slot is temporarily locked
            }
        }
    }
    if ($linkedCount -gt 0) {
        Write-Host "[Install] Linked $linkedCount T3 Code isolated provider slot(s) -> $normRoot"
    }
}

function Sync-CliCommandShims {
    param(
        [Parameter(Mandatory = $true)][string]$PluginRootDir,
        [Parameter()][string]$NodeExePath = ''
    )
    if ([string]::IsNullOrWhiteSpace($PluginRootDir) -or -not (Test-Path -LiteralPath $PluginRootDir -PathType Container)) {
        return
    }
    $rootItem = Get-Item -LiteralPath $PluginRootDir -Force
    if (($rootItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        return
    }
    $normRoot = [System.IO.Path]::GetFullPath($PluginRootDir).TrimEnd('\', '/')
    $cliEntry = Join-Path -Path $normRoot -ChildPath 'dist\cli\agy-family-control.mjs'
    if (-not (Test-Path -LiteralPath $cliEntry -PathType Leaf)) {
        return
    }
    $cliItem = Get-Item -LiteralPath $cliEntry -Force
    if (($cliItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        return
    }

    $homeDir = if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) { $env:USERPROFILE } else { $env:HOME }
    if ([string]::IsNullOrWhiteSpace($homeDir)) { return }
    $localAppDataBase = if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $env:LOCALAPPDATA
    } else {
        Join-Path -Path $homeDir -ChildPath 'AppData\Local'
    }

    $candidateDirs = [System.Collections.Generic.List[string]]::new()
    $candidateDirs.Add((Join-Path -Path $localAppDataBase -ChildPath 'agy\bin'))
    $candidateDirs.Add((Join-Path -Path $homeDir -ChildPath '.local\bin'))
    if (-not [string]::IsNullOrWhiteSpace($env:APPDATA)) {
        $candidateDirs.Add((Join-Path -Path $env:APPDATA -ChildPath 'npm'))
    }

    $selectedDirs = [System.Collections.Generic.List[string]]::new()
    $seenDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($cand in $candidateDirs) {
        if ([string]::IsNullOrWhiteSpace($cand) -or -not (Test-Path -LiteralPath $cand -PathType Container)) {
            continue
        }
        try {
            $dirItem = Get-Item -LiteralPath $cand -Force
            if (($dirItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                continue
            }
            $fullDir = [System.IO.Path]::GetFullPath($cand).TrimEnd('\', '/')
            if ($seenDirs.Add($fullDir)) {
                $selectedDirs.Add($fullDir)
            }
        } catch {
            # Ignore unreadable candidate directory
        }
    }

    if ($selectedDirs.Count -eq 0) {
        $fallbackLocalDir = Join-Path -Path $homeDir -ChildPath '.local'
        $fallbackBinDir = Join-Path -Path $fallbackLocalDir -ChildPath 'bin'
        try {
            $parentIsReparse = $false
            if (Test-Path -LiteralPath $fallbackLocalDir) {
                $pItem = Get-Item -LiteralPath $fallbackLocalDir -Force
                if (($pItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                    $parentIsReparse = $true
                }
            }
            if (-not $parentIsReparse) {
                if (Test-Path -LiteralPath $fallbackBinDir) {
                    $bItem = Get-Item -LiteralPath $fallbackBinDir -Force
                    if (-not $bItem.PSIsContainer -or (($bItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
                        return
                    }
                } else {
                    New-DirectorySafe -Path $fallbackBinDir
                }
                $selectedDirs.Add([System.IO.Path]::GetFullPath($fallbackBinDir).TrimEnd('\', '/'))
            }
        } catch {
            return
        }
    }

    $escapedCli = $cliEntry.Replace('%', '%%')
    $shimLines = if (-not [string]::IsNullOrWhiteSpace($NodeExePath)) {
        $escapedNode = $NodeExePath.Replace('%', '%%')
        @(
            '@echo off',
            'REM agy-family-control-cli-shim',
            'setlocal',
            "if exist `"$escapedNode`" goto :use_pinned",
            "node `"$escapedCli`" %*",
            'exit /b %ERRORLEVEL%',
            ':use_pinned',
            "`"$escapedNode`" `"$escapedCli`" %*",
            'exit /b %ERRORLEVEL%'
        )
    } else {
        @(
            '@echo off',
            'REM agy-family-control-cli-shim',
            "node `"$escapedCli`" %*",
            'exit /b %ERRORLEVEL%'
        )
    }
    $shimContent = ($shimLines -join "`r`n") + "`r`n"
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)

    $writtenCount = 0
    foreach ($dir in $selectedDirs) {
        foreach ($shimName in @('agy-fc.cmd', 'agy-family-control.cmd')) {
            $shimPath = Join-Path -Path $dir -ChildPath $shimName
            try {
                if (Test-Path -LiteralPath $shimPath) {
                    $existing = Get-Item -LiteralPath $shimPath -Force
                    if ($existing.PSIsContainer -or (($existing.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
                        continue
                    }
                    $existingContent = [System.IO.File]::ReadAllText($shimPath, [System.Text.Encoding]::UTF8)
                    if ($existingContent.IndexOf('REM agy-family-control-cli-shim', [System.StringComparison]::Ordinal) -lt 0) {
                        continue
                    }
                }
                Invoke-FsWithRetry -OperationName "write CLI shim '$shimPath'" -Action {
                    [System.IO.File]::WriteAllText($shimPath, $shimContent, $utf8NoBom)
                }
                $writtenCount++
            } catch {
                # Best-effort only: never fail core plugin installation if a shim directory is not writable
            }
        }
    }
    if ($writtenCount -gt 0) {
        Write-Host "[Install] Synced $writtenCount Windows CLI shim(s) (agy-fc / agy-family-control) -> $($selectedDirs -join ', ')"
    }
}

function Save-StagedJoinHint {
    param(
        [string]$StateDir,
        $JoinInfo
    )
    if ($null -eq $JoinInfo) { return }
    New-DirectorySafe -Path $StateDir
    $hintPath = Join-Path -Path $StateDir -ChildPath 'pending-join.json'
    $hintObj = @{
        version     = 1
        joinUri     = $JoinInfo.JoinUri
        endpointUrl = $JoinInfo.EndpointUrl
        familyId    = $JoinInfo.FamilyId
        stagedAtIso = [DateTimeOffset]::UtcNow.ToString('o')
    }
    if (-not [string]::IsNullOrWhiteSpace($JoinInfo.DashboardUrl)) {
        $hintObj['dashboardUrl'] = $JoinInfo.DashboardUrl
    }
    $hintJson = ($hintObj | ConvertTo-Json -Depth 4) + "`n"
    [System.IO.File]::WriteAllText($hintPath, $hintJson, (New-Object System.Text.UTF8Encoding($false)))
}

# Validate the candidate in a same-volume staging directory before replacing a working installation.
# When upgrading inside `...\config\plugins\<name>`, stage one level up (`...\config\.agy-stage-*`) so Antigravity's
# live plugin directory watcher never scans `.agy-stage-*` as a separate plugin.
if ($targetHasEntries -and $Force) {
    $parentDir = Split-Path -Parent $resolvedTarget
    $grandParentDir = Split-Path -Parent $parentDir
    $stageParentDir = if (((Split-Path -Leaf $parentDir) -ieq 'plugins') -and (-not [string]::IsNullOrWhiteSpace($grandParentDir)) -and (Test-Path -LiteralPath $grandParentDir -PathType Container)) {
        $grandParentDir
    } else {
        $parentDir
    }
    $suffix = [Guid]::NewGuid().ToString('N')
    $stageDir = Join-Path $stageParentDir ('.agy-stage-' + $suffix)
    $previousDir = Join-Path $stageParentDir ('.agy-previous-' + $suffix)
    if ((Split-Path -Parent ([IO.Path]::GetFullPath($resolvedTarget))) -ine $parentDir) {
        throw 'Upgrade directory boundary mismatch.'
    }
    foreach ($candidate in @($stageDir, $previousDir)) {
        if ((Split-Path -Parent ([IO.Path]::GetFullPath($candidate))) -ine $stageParentDir) {
            throw 'Upgrade directory boundary mismatch.'
        }
    }
    if ((Get-Item -LiteralPath $resolvedTarget).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Choose a physical plugin directory for upgrade.'
    }
    try {
        & $PSCommandPath -SourceDir $resolvedSource -TargetDir $stageDir -DataDir $resolvedData -SkipHotReload
        $directoryMoved = $false
        foreach ($dirMoveDelay in @(0, 60, 140)) {
            if ($dirMoveDelay -gt 0) { Start-Sleep -Milliseconds $dirMoveDelay }
            try {
                [IO.Directory]::Move($resolvedTarget, $previousDir)
                $directoryMoved = $true
                break
            } catch [IO.IOException] {
                $directoryMoved = $false
            } catch [UnauthorizedAccessException] {
                $directoryMoved = $false
            }
        }
        if ($directoryMoved) {
            try {
                Invoke-FsWithRetry -OperationName "activate staged directory '$stageDir'" -Action {
                    [IO.Directory]::Move($stageDir, $resolvedTarget)
                }
            } catch {
                try {
                    Invoke-FsWithRetry -OperationName "restore previous directory '$previousDir'" -Action {
                        [IO.Directory]::Move($previousDir, $resolvedTarget)
                    }
                } catch {}
                throw
            }
            Remove-TempDirWithRetry -Path $previousDir
        } else {
            # The host or monitor sidecar can retain the installation as its working directory even while idle.
            # Stage and journal BOTH file replacements AND stale-file pruning on the same volume.
            # Commit payload files FIRST and `integrity-manifest.json` / `plugin.json` LAST so host plugin
            # file watchers never trigger a reload mid-copy, and retry transient locks with resilient rollback.
            $targetPrefix = $resolvedTarget.TrimEnd('\') + '\'
            $stagePrefix = $stageDir.TrimEnd('\') + '\'
            $journal = [Collections.Generic.List[object]]::new()
            $stagedRelSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
            foreach ($item in Get-ChildItem -LiteralPath $resolvedTarget -Force -Recurse) {
                if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                    throw 'Cannot upgrade an installation containing a reparse point.'
                }
            }
            [IO.Directory]::CreateDirectory($previousDir) | Out-Null
            try {
                $orderedStageFiles = @(
                    Get-ChildItem -LiteralPath $stageDir -File -Recurse |
                    ForEach-Object {
                        $rel = $_.FullName.Substring($stagePrefix.Length)
                        [pscustomobject]@{
                            File     = $_
                            Relative = $rel
                            Rank     = (Get-UpgradeFileCommitRank -RelativePath $rel)
                        }
                    } |
                    Sort-Object -Property @(
                        @{ Expression = { $_.Rank }; Descending = $false },
                        @{ Expression = { $_.Relative }; Descending = $false }
                    )
                )

                foreach ($item in $orderedStageFiles) {
                    $file = $item.File
                    $relative = $item.Relative
                    [void]$stagedRelSet.Add($relative)
                    $destination = [IO.Path]::GetFullPath((Join-Path $resolvedTarget $relative))
                    if (-not $destination.StartsWith($targetPrefix, [StringComparison]::OrdinalIgnoreCase)) {
                        throw 'Unexpected file outside the installation.'
                    }
                    $saved = Join-Path $previousDir $relative
                    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
                    $existed = [IO.File]::Exists($destination)
                    if ($existed) {
                        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($saved)) | Out-Null
                        Invoke-FsWithRetry -OperationName "replace '$relative'" -Action {
                            try { [IO.File]::SetAttributes($destination, [IO.FileAttributes]::Normal) } catch {}
                            [IO.File]::Replace($file.FullName, $destination, $saved)
                        }
                    } else {
                        Invoke-FsWithRetry -OperationName "move new file '$relative'" -Action {
                            [IO.File]::Move($file.FullName, $destination)
                        }
                    }
                    $journal.Add(@{ Destination = $destination; Backup = $saved; Existed = $existed; Action = 'replace'; Relative = $relative })
                }

                # Journaled stale-file pruning: remove files present in $resolvedTarget that are absent from $stageDir
                foreach ($existingFile in @(Get-ChildItem -LiteralPath $resolvedTarget -File -Recurse -Force)) {
                    $existingRel = $existingFile.FullName.Substring($targetPrefix.Length)
                    if (-not $stagedRelSet.Contains($existingRel)) {
                        $savedStale = Join-Path $previousDir (Join-Path '_pruned' $existingRel)
                        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($savedStale)) | Out-Null
                        Invoke-FsWithRetry -OperationName "prune stale file '$existingRel'" -Action {
                            try { [IO.File]::SetAttributes($existingFile.FullName, [IO.FileAttributes]::Normal) } catch {}
                            [IO.File]::Move($existingFile.FullName, $savedStale)
                        }
                        $journal.Add(@{ Destination = $existingFile.FullName; Backup = $savedStale; Existed = $true; Action = 'pruned'; Relative = $existingRel })
                    }
                }
            } catch {
                $upgradeErr = $_
                $rollbackFailures = [Collections.Generic.List[string]]::new()
                for ($i = $journal.Count - 1; $i -ge 0; $i--) {
                    $entry = $journal[$i]
                    try {
                        if ($entry.Action -eq 'pruned') {
                            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($entry.Destination)) | Out-Null
                            Invoke-FsWithRetry -OperationName "rollback pruned '$($entry.Relative)'" -Action {
                                [IO.File]::Move($entry.Backup, $entry.Destination)
                            }
                        } elseif ($entry.Existed) {
                            Invoke-FsWithRetry -OperationName "rollback replaced '$($entry.Relative)'" -Action {
                                try { [IO.File]::SetAttributes($entry.Destination, [IO.FileAttributes]::Normal) } catch {}
                                [IO.File]::Copy($entry.Backup, $entry.Destination, $true)
                            }
                        } else {
                            if ([IO.File]::Exists($entry.Destination)) {
                                Invoke-FsWithRetry -OperationName "rollback new file '$($entry.Relative)'" -Action {
                                    try { [IO.File]::SetAttributes($entry.Destination, [IO.FileAttributes]::Normal) } catch {}
                                    [IO.File]::Delete($entry.Destination)
                                }
                            }
                        }
                    } catch {
                        $rollbackFailures.Add("$($entry.Relative): $($_.Exception.Message)")
                    }
                }
                if ($rollbackFailures.Count -gt 0) {
                    throw "Upgrade failed ($($upgradeErr.Exception.Message)); rollback had $($rollbackFailures.Count) error(s): $($rollbackFailures -join '; ')"
                }
                throw $upgradeErr
            }
            # Clean up any empty stale subdirectories best-effort after commit
            foreach ($dirItem in @(Get-ChildItem -LiteralPath $resolvedTarget -Directory -Recurse -Force | Sort-Object { $_.FullName.Length } -Descending)) {
                try {
                    if (@(Get-ChildItem -LiteralPath $dirItem.FullName -Force -ErrorAction SilentlyContinue).Count -eq 0) {
                        [IO.Directory]::Delete($dirItem.FullName, $false)
                    }
                } catch {
                    # Best-effort empty directory cleanup
                }
            }
            Remove-TempDirWithRetry -Path $previousDir
        }
    } finally {
        Remove-TempDirWithRetry -Path $stageDir
        Remove-TempDirWithRetry -Path $previousDir
        Remove-StaleEmptyStageDirsBestEffort -SearchRoots @($parentDir, $stageParentDir) -ExcludePaths @($resolvedTarget)
    }
    Save-StagedJoinHint -StateDir $resolvedData -JoinInfo $parsedJoinPackage
    if (($resolvedTarget -ieq $defaultLiveTarget) -or (-not [string]::IsNullOrWhiteSpace($env:T3CODE_HOME))) {
        Sync-T3IsolatedSlotLinks -PluginRootDir $resolvedTarget
    }
    if (($resolvedTarget -ieq $defaultLiveTarget) -and (-not $DryRun)) {
        Sync-CliCommandShims -PluginRootDir $resolvedTarget -NodeExePath $nodeExe
    }
    if ((-not $SkipHotReload) -and ($resolvedTarget -ieq $defaultLiveTarget)) {
        [void](Invoke-BestEffortMcpHotReload -ServerName 'agy-family-control_fc')
    }
    Write-NextEnrollmentInstructions -InstalledTarget $resolvedTarget -NodeVer $rawNodeVer -JoinInfo $parsedJoinPackage -IsUpgrade $true
    return
}

# 6. Perform clean runtime copy & stale-file pruning with retry on AV/indexer locks
New-DirectorySafe -Path $resolvedTarget

foreach ($fileRel in $runtimeFiles) {
    $srcFile = Join-Path -Path $resolvedSource -ChildPath $fileRel
    $dstFile = Join-Path -Path $resolvedTarget -ChildPath $fileRel
    Copy-FileSafe -SourcePath $srcFile -DestinationPath $dstFile
}

foreach ($dirRel in $runtimeDirs) {
    $srcDir = Join-Path -Path $resolvedSource -ChildPath $dirRel
    $dstDir = Join-Path -Path $resolvedTarget -ChildPath $dirRel
    Sync-TreeSafe -SourceRoot $srcDir -DestinationRoot $dstDir -RelativeDir $dirRel
}

# 7. Initialize persistent ${PLUGIN_DATA} directory if missing (never overwrites existing user state)
if (-not (Test-Path -LiteralPath $resolvedData -PathType Container)) {
    New-DirectorySafe -Path $resolvedData
    Write-Host "[Install] Initialized persistent plugin_data directory / 已初始化持久化数据目录: $resolvedData"
} else {
    Write-Host "[Install] Preserved existing persistent plugin_data directory / 已保留现有用户数据目录: $resolvedData"
}

# 8. Strict official CLI validation when agy.exe is present on Windows
if ($null -ne $agyExe) {
    Write-Host "[Install] Validating installed plugin with '$agyExe plugin validate --strict'..."
    $valOutput = (& $agyExe plugin validate $resolvedTarget --strict 2>&1 | Out-String)
    $valExit = $LASTEXITCODE
    if ($valOutput.Trim().Length -gt 0) {
        Write-Host $valOutput.TrimEnd()
    }
    if ($valExit -ne 0 -or $valOutput.Contains([char]0x26A0)) {
        throw "agy.exe plugin validate --strict failed on '$resolvedTarget' (exit code: $valExit)."
    }
}

Save-StagedJoinHint -StateDir $resolvedData -JoinInfo $parsedJoinPackage

if (($resolvedTarget -ieq $defaultLiveTarget) -or (-not [string]::IsNullOrWhiteSpace($env:T3CODE_HOME))) {
    Sync-T3IsolatedSlotLinks -PluginRootDir $resolvedTarget
}
if (($resolvedTarget -ieq $defaultLiveTarget) -and (-not $DryRun)) {
    Sync-CliCommandShims -PluginRootDir $resolvedTarget -NodeExePath $nodeExe
}

$freshParentDir = Split-Path -Parent $resolvedTarget
$freshGrandParentDir = Split-Path -Parent $freshParentDir
$freshCleanupRoots = if (((Split-Path -Leaf $freshParentDir) -ieq 'plugins') -and (-not [string]::IsNullOrWhiteSpace($freshGrandParentDir))) {
    @($freshParentDir, $freshGrandParentDir)
} else {
    @($freshParentDir)
}
Remove-StaleEmptyStageDirsBestEffort -SearchRoots $freshCleanupRoots -ExcludePaths @($resolvedTarget)

# 9. Best-effort MCP Server hot-reload (only for live user plugin directory unless skipped)
if ((-not $SkipHotReload) -and ($resolvedTarget -ieq $defaultLiveTarget)) {
    [void](Invoke-BestEffortMcpHotReload -ServerName 'agy-family-control_fc')
}

Write-NextEnrollmentInstructions -InstalledTarget $resolvedTarget -NodeVer $rawNodeVer -JoinInfo $parsedJoinPackage -IsUpgrade $false
exit 0
