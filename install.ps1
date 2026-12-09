<#
.SYNOPSIS
  Zero-privilege Windows 10/11 installer for the agy-family-control Antigravity plugin.

.DESCRIPTION
  Installs agy-family-control as a standard user-space Antigravity plugin without
  administrator elevation, .lnk shortcut tampering, CDP injection, Windows Services,
  or WFP network drivers. Safe across non-ASCII / Unicode Windows user profile paths.
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$TargetDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'),

    [Parameter()]
    [string]$SourceDir = $PSScriptRoot,

    [Parameter()]
    [string]$DataDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\plugin_data\agy-family-control'),

    [Parameter()]
    [switch]$DryRun,

    [Parameter()]
    [switch]$Force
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

function Copy-TreeSafe {
    param(
        [Parameter(Mandatory = $true)][string]$SourceRoot,
        [Parameter(Mandatory = $true)][string]$DestinationRoot
    )
    New-DirectorySafe -Path $DestinationRoot
    $entries = @(Get-ChildItem -LiteralPath $SourceRoot -Force)
    foreach ($entry in $entries) {
        $name = $entry.Name
        if ($name -eq '.DS_Store' -or $name -eq 'Thumbs.db' -or $name -eq 'Desktop.ini') {
            continue
        }
        if ($name.EndsWith('.map', [System.StringComparison]::OrdinalIgnoreCase)) {
            continue
        }
        $destChild = Join-Path -Path $DestinationRoot -ChildPath $name
        $isReparse = (($entry.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
        if ($isReparse) {
            throw "Refusing to copy symlink or reparse point inside runtime bundle: $($entry.FullName)"
        }
        if ($entry.PSIsContainer) {
            Copy-TreeSafe -SourceRoot $entry.FullName -DestinationRoot $destChild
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
    if ($fullCandidate -ieq $fullSource) {
        throw "Unsafe TargetDir '$CandidatePath': TargetDir cannot be the source repository itself."
    }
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

function Resolve-NodeExecutable {
    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $candidates += (Join-Path -Path $env:ProgramFiles -ChildPath 'nodejs\node.exe')
    }
    $cmd = Get-Command -Name 'node.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -ne $cmd -and -not [string]::IsNullOrWhiteSpace($cmd.Source)) {
        $candidates += $cmd.Source
    }
    foreach ($candidate in $candidates) {
        if (-not [string]::IsNullOrWhiteSpace($candidate) -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            return $candidate
        }
    }
    throw 'Node.js executable (node.exe) was not found. Install Node.js >= 22 (x64) for Windows.'
}

function Resolve-AgyCliExecutable {
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $defaultAgy = Join-Path -Path $env:LOCALAPPDATA -ChildPath 'agy\bin\agy.exe'
        if (Test-Path -LiteralPath $defaultAgy -PathType Leaf) {
            return $defaultAgy
        }
    }
    $pathAgy = Get-Command -Name 'agy.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -ne $pathAgy -and (Test-Path -LiteralPath $pathAgy.Source -PathType Leaf)) {
        return $pathAgy.Source
    }
    return $null
}

# 1. Verify Node.js >= 22 using pure binary execution (never .cmd wrappers)
$nodeExe = Resolve-NodeExecutable
$rawNodeVer = (& $nodeExe -p 'process.versions.node' 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($rawNodeVer)) {
    throw "Unable to query Node.js version from '$nodeExe'."
}
$majorPart = $rawNodeVer.Split('.')[0]
$nodeMajor = 0
if (-not [int]::TryParse($majorPart, [ref]$nodeMajor) -or $nodeMajor -lt 22) {
    throw "Node.js >= 22.0.0 is required for agy-family-control (found v$rawNodeVer at '$nodeExe')."
}

# 2. Validate SourceDir & TargetDir boundaries
if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) {
    throw "Source directory does not exist: '$SourceDir'"
}
$resolvedSource = [System.IO.Path]::GetFullPath($SourceDir)
$resolvedTarget = [System.IO.Path]::GetFullPath($TargetDir)
$resolvedData = [System.IO.Path]::GetFullPath($DataDir)
Assert-SafeTargetPath -CandidatePath $resolvedTarget -RepoSourcePath $resolvedSource

# 3. Verify core static plugin files exist in SourceDir
$requiredStaticFiles = @(
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    'assets\logo.svg',
    'sidecars\monitor\sidecar.json',
    'sidecars\monitor\main.mjs',
    'skills\family-control\SKILL.md',
    'LICENSE',
    'PRIVACY.md',
    'README.md'
)
foreach ($relFile in $requiredStaticFiles) {
    $checkPath = Join-Path -Path $resolvedSource -ChildPath $relFile
    if (-not (Test-Path -LiteralPath $checkPath -PathType Leaf)) {
        throw "Required plugin file missing from source directory: '$checkPath'"
    }
}

# 4. Verify dist/ runtime artifacts exist (or run pnpm build when installing from source repo)
$distPath = Join-Path -Path $resolvedSource -ChildPath 'dist'
$hookRunnerPath = Join-Path -Path $distPath -ChildPath 'hooks\hook-runner.mjs'
$hasBuiltDist = (Test-Path -LiteralPath $distPath -PathType Container) -and (Test-Path -LiteralPath $hookRunnerPath -PathType Leaf)

if (-not $hasBuiltDist) {
    $pkgJsonPath = Join-Path -Path $resolvedSource -ChildPath 'package.json'
    if ($DryRun) {
        if (Test-Path -LiteralPath $pkgJsonPath -PathType Leaf) {
            Write-Host "[DryRun] dist/ artifacts missing; would run 'pnpm build' in '$resolvedSource'."
        } else {
            throw "Runtime dist/ artifacts are missing in '$resolvedSource' and no package.json was found to build them."
        }
    } else {
        if (-not (Test-Path -LiteralPath $pkgJsonPath -PathType Leaf)) {
            throw "Runtime dist/ artifacts are missing in '$resolvedSource'."
        }
        $pnpmCmd = Get-Command -Name 'pnpm' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($null -eq $pnpmCmd) {
            throw "dist/ artifacts are missing and 'pnpm' was not found on PATH to run 'pnpm build'."
        }
        Write-Host "[Install] Building runtime dist/ artifacts via pnpm build..."
        Push-Location -LiteralPath $resolvedSource
        try {
            & $pnpmCmd.Source build
            if ($LASTEXITCODE -ne 0) {
                throw "'pnpm build' failed with exit code $LASTEXITCODE."
            }
        } finally {
            Pop-Location
        }
        if (-not ((Test-Path -LiteralPath $distPath -PathType Container) -and (Test-Path -LiteralPath $hookRunnerPath -PathType Leaf))) {
            throw "Runtime dist/ artifacts (dist\hooks\hook-runner.mjs) were not produced after 'pnpm build'."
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

if ($targetHasEntries -and (-not $Force)) {
    if ($DryRun) {
        Write-Host "[DryRun] Target directory '$resolvedTarget' already exists (pass -Force during real install to overwrite)."
    } else {
        throw "Target directory '$resolvedTarget' already exists and is not empty. Re-run with -Force to overwrite/upgrade."
    }
}

# Clean allowlist of runtime plugin files and directories (zero source/test/dev leakage)
$runtimeFiles = @(
    'plugin.json',
    'hooks.json',
    'mcp_config.json',
    'LICENSE',
    'PRIVACY.md',
    'README.md'
)
$runtimeDirs = @(
    'assets',
    'dist',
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
        Write-Host "[DryRun] Would copy dir  : $d\ -> $(Join-Path -Path $resolvedTarget -ChildPath $d)\"
    }
    if (-not (Test-Path -LiteralPath $resolvedData -PathType Container)) {
        Write-Host "[DryRun] Would initialize persistent plugin_data directory: $resolvedData"
    } else {
        Write-Host "[DryRun] Persistent plugin_data directory already present (preserved): $resolvedData"
    }
    if ($null -ne $agyExe) {
        Write-Host "[DryRun] Would validate installed bundle via: $agyExe plugin validate --strict `"$resolvedTarget`""
    }
    Write-Host '[DryRun] Zero .lnk modifications, zero Windows Services, zero WFP drivers.'
    exit 0
}

function Sync-CleanTargetDirectory {
    param(
        [Parameter(Mandatory = $true)][string]$TargetRoot,
        [Parameter(Mandatory = $true)][string[]]$AllowedRootFiles,
        [Parameter(Mandatory = $true)][string[]]$AllowedRootDirs
    )
    if (-not (Test-Path -LiteralPath $TargetRoot -PathType Container)) {
        return
    }
    $allowedSet = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($f in $AllowedRootFiles) { [void]$allowedSet.Add($f) }
    foreach ($d in $AllowedRootDirs) { [void]$allowedSet.Add($d) }

    # Prune stale root entries not belonging to the runtime allowlist without rmdir'ing active live sidecar CWDs
    $existingRootEntries = @(Get-ChildItem -LiteralPath $TargetRoot -Force -ErrorAction SilentlyContinue)
    foreach ($entry in $existingRootEntries) {
        if (-not $allowedSet.Contains($entry.Name)) {
            if ($entry.PSIsContainer) {
                Remove-TreeSafe -DirectoryPath $entry.FullName
            } else {
                Invoke-FsWithRetry -OperationName "remove stale file '$($entry.FullName)'" -Action {
                    [System.IO.File]::SetAttributes($entry.FullName, [System.IO.FileAttributes]::Normal)
                    [System.IO.File]::Delete($entry.FullName)
                }
            }
        }
    }
}

# 6. Perform clean runtime copy with retry on AV/indexer locks (safe even while Antigravity Desktop hosts live sidecar)
if ($targetHasEntries -and $Force) {
    Write-Host "[Install] Upgrading existing installation in-place at '$resolvedTarget' (-Force)..."
    Sync-CleanTargetDirectory -TargetRoot $resolvedTarget -AllowedRootFiles $runtimeFiles -AllowedRootDirs $runtimeDirs
}
New-DirectorySafe -Path $resolvedTarget

foreach ($fileRel in $runtimeFiles) {
    $srcFile = Join-Path -Path $resolvedSource -ChildPath $fileRel
    $dstFile = Join-Path -Path $resolvedTarget -ChildPath $fileRel
    Copy-FileSafe -SourcePath $srcFile -DestinationPath $dstFile
}

foreach ($dirRel in $runtimeDirs) {
    $srcDir = Join-Path -Path $resolvedSource -ChildPath $dirRel
    $dstDir = Join-Path -Path $resolvedTarget -ChildPath $dirRel
    Copy-TreeSafe -SourceRoot $srcDir -DestinationRoot $dstDir
}

# 7. Initialize persistent ${PLUGIN_DATA} directory if missing (never overwrites existing user state)
if (-not (Test-Path -LiteralPath $resolvedData -PathType Container)) {
    New-DirectorySafe -Path $resolvedData
    Write-Host "[Install] Initialized persistent plugin_data directory: $resolvedData"
} else {
    Write-Host "[Install] Preserved existing persistent plugin_data directory: $resolvedData"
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

Write-Host "[Install] Successfully installed agy-family-control to '$resolvedTarget'."
exit 0
