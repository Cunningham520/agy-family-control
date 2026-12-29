<#
.SYNOPSIS
  Clean zero-privilege uninstaller for the agy-family-control Antigravity plugin (v0.9.1).

.DESCRIPTION
  Removes the installed agy-family-control plugin bundle while preserving user
  persistent state by default. Detects running Monitor Sidecar & MCP processes
  (both `node.exe` and `Antigravity.exe` plus `sidecar-heartbeat.json` / `composer-hud.lock` PIDs)
  that may lock `sidecars\monitor` before removal and prints clear bilingual guidance.

  Optional switches:
    -PurgeData        Also deletes unified `%LOCALAPPDATA%\agy-family-control\state`,
                      outbound audit logs, and legacy `antigravity` / `antigravity-cli` /
                      `antigravity-ide` plugin_data directories
    -PurgeCredentials Also deletes agy-family-control:vault:* entries from Win32 Credential Manager
                      (strictly scoped; never touches Antigravity's own gemini:antigravity credential)
    -DryRun           Previews all actions with zero filesystem or credential mutations
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$TargetDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'),

    [Parameter()]
    [string]$DataDir = (Join-Path -Path $(if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }) -ChildPath 'agy-family-control\state'),

    [Parameter()]
    [string]$AuditRootDir = (Join-Path -Path $(if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) { $env:LOCALAPPDATA } else { Join-Path $env:USERPROFILE 'AppData\Local' }) -ChildPath 'agy-family-control'),

    [Parameter()]
    [string[]]$ExtraDataDirs = @(),

    [Parameter()]
    [string]$CredentialPrefix = 'agy-family-control:vault:',

    [Parameter()]
    [switch]$PurgeData,

    [Parameter()]
    [switch]$PurgeCredentials,

    [Parameter()]
    [switch]$DryRun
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

function Assert-SafeRemovalPath {
    param(
        [Parameter(Mandatory = $true)][string]$CandidatePath,
        [Parameter(Mandatory = $true)][string]$Label
    )
    $fullCandidate = [System.IO.Path]::GetFullPath($CandidatePath).TrimEnd('\', '/')
    $rootDrive = [System.IO.Path]::GetPathRoot($fullCandidate).TrimEnd('\', '/')
    if ($fullCandidate.Length -lt 12 -or $fullCandidate -ieq $rootDrive) {
        throw "Unsafe $Label '$CandidatePath': refuses drive root or short system path."
    }
    foreach ($protected in @(
        $env:USERPROFILE,
        $env:LOCALAPPDATA,
        $env:APPDATA,
        $env:SystemRoot,
        $env:ProgramFiles,
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\plugin_data'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-cli'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-cli\plugin_data'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-ide'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-ide\plugin_data'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-acp'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-acp\plugin_data'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-remote'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-remote\plugin_data')
    )) {
        if (-not [string]::IsNullOrWhiteSpace($protected)) {
            $normProtected = [System.IO.Path]::GetFullPath($protected).TrimEnd('\', '/')
            if ($fullCandidate -ieq $normProtected) {
                throw "Unsafe $Label '$CandidatePath': refuses to remove shared parent directory '$normProtected'."
            }
        }
    }
}

function Find-LockingPluginProcesses {
    param(
        [Parameter(Mandatory = $true)][string]$PluginRootPath,
        [Parameter()][string[]]$StateDirs = @()
    )
    $foundProcs = [System.Collections.Generic.List[object]]::new()
    $seenPids = [System.Collections.Generic.HashSet[int]]::new()
    $normTarget = [System.IO.Path]::GetFullPath($PluginRootPath).TrimEnd('\', '/')
    $normTargetSlash = $normTarget.Replace('\', '/')
    $defaultLivePlugin = [System.IO.Path]::GetFullPath((Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control')).TrimEnd('\', '/')

    # 1. Inspect `sidecar-heartbeat.json` and `composer-hud.lock` PIDs across state directories
    foreach ($sDir in $StateDirs) {
        if ([string]::IsNullOrWhiteSpace($sDir) -or (-not (Test-Path -LiteralPath $sDir -PathType Container))) {
            continue
        }
        foreach ($pidFile in @('sidecar-heartbeat.json', 'composer-hud.lock')) {
            $fullPidFile = Join-Path -Path $sDir -ChildPath $pidFile
            if (-not (Test-Path -LiteralPath $fullPidFile -PathType Leaf)) {
                continue
            }
            try {
                $parsed = Get-Content -LiteralPath $fullPidFile -Raw -Encoding UTF8 | ConvertFrom-Json
                if ($null -ne $parsed -and $null -ne $parsed.pid) {
                    $candidatePid = [int]$parsed.pid
                    if ($candidatePid -gt 0 -and $candidatePid -ne $PID -and $seenPids.Add($candidatePid)) {
                        $liveProc = Get-Process -Id $candidatePid -ErrorAction SilentlyContinue
                        if ($null -ne $liveProc) {
                            $foundProcs.Add([pscustomobject]@{
                                ProcessId   = $candidatePid
                                CommandLine = "$($liveProc.ProcessName) (from $pidFile)"
                            })
                        }
                    }
                }
            } catch {
                # Ignore corrupt or transient lock/heartbeat json
            }
        }
    }

    # 2. Scan both `node.exe` AND `Antigravity.exe` sidecar/MCP processes via CIM
    try {
        $procs = @(Get-CimInstance -ClassName Win32_Process -Filter "Name='node.exe' OR Name='Antigravity.exe'" -ErrorAction Stop)
        foreach ($p in $procs) {
            $procId = [int]$p.ProcessId
            if ($procId -le 0 -or $procId -eq $PID) {
                continue
            }
            $cmd = [string]$p.CommandLine
            if ([string]::IsNullOrWhiteSpace($cmd)) {
                continue
            }
            $cmdSlash = $cmd.Replace('\', '/')
            $hitsTarget = ($cmdSlash.IndexOf($normTargetSlash, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
            $hitsSidecar = (
                $cmdSlash -imatch 'agy-family-control/sidecars/monitor/' -or
                $cmdSlash -imatch 'agy-family-control/dist/mcp-app/server\.mjs' -or
                ($p.Name -ieq 'Antigravity.exe' -and $cmdSlash -imatch 'sidecar_sdk' -and $cmdSlash -imatch '\bmain\.mjs\b')
            )
            if (($hitsTarget -or ($hitsSidecar -and ($normTarget -ieq $defaultLivePlugin))) -and $seenPids.Add($procId)) {
                $foundProcs.Add([pscustomobject]@{
                    ProcessId   = $procId
                    CommandLine = $cmd
                })
            }
        }
    } catch {
        # Graceful fallback if WMI/CIM query is unavailable in restricted shell
    }
    return $foundProcs.ToArray()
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

function Ensure-CredManInterop {
    if ('AgyFcCredManCleaner' -as [type]) {
        return
    }
    Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class AgyFcCredManCleaner
{
    private const int CRED_TYPE_GENERIC = 1;
    private const int ERROR_NOT_FOUND = 1168;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CREDENTIAL
    {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("Advapi32.dll", EntryPoint = "CredEnumerateW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredEnumerate(string filter, uint flags, out uint count, out IntPtr pCredentials);

    [DllImport("Advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, uint flags);

    [DllImport("Advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]
    private static extern void CredFree(IntPtr buffer);

    public static string[] ListTargets(string prefix)
    {
        if (string.IsNullOrEmpty(prefix) || !prefix.StartsWith("agy-family-control:vault:", StringComparison.Ordinal))
        {
            throw new ArgumentException("Refusing to enumerate credentials outside agy-family-control:vault:* namespace.");
        }
        uint count;
        IntPtr pCredentials;
        if (!CredEnumerate(prefix + "*", 0, out count, out pCredentials))
        {
            int err = Marshal.GetLastWin32Error();
            if (err == ERROR_NOT_FOUND)
            {
                return Array.Empty<string>();
            }
            throw new Win32Exception(err, "CredEnumerateW failed with Win32 error " + err);
        }
        try
        {
            var targets = new List<string>((int)count);
            for (int i = 0; i < count; i++)
            {
                IntPtr credPtr = Marshal.ReadIntPtr(pCredentials, i * IntPtr.Size);
                CREDENTIAL cred = Marshal.PtrToStructure<CREDENTIAL>(credPtr);
                if (cred.Type == CRED_TYPE_GENERIC &&
                    !string.IsNullOrEmpty(cred.TargetName) &&
                    cred.TargetName.StartsWith(prefix, StringComparison.Ordinal))
                {
                    targets.Add(cred.TargetName);
                }
            }
            return targets.ToArray();
        }
        finally
        {
            CredFree(pCredentials);
        }
    }

    public static bool DeleteTarget(string targetName, string requiredPrefix)
    {
        if (string.IsNullOrEmpty(targetName) ||
            string.IsNullOrEmpty(requiredPrefix) ||
            !requiredPrefix.StartsWith("agy-family-control:vault:", StringComparison.Ordinal) ||
            !targetName.StartsWith(requiredPrefix, StringComparison.Ordinal))
        {
            throw new ArgumentException("Refusing to delete credential outside agy-family-control:vault:* namespace.");
        }
        if (!CredDelete(targetName, CRED_TYPE_GENERIC, 0))
        {
            int err = Marshal.GetLastWin32Error();
            if (err == ERROR_NOT_FOUND)
            {
                return false;
            }
            throw new Win32Exception(err, "CredDeleteW failed with Win32 error " + err);
        }
        return true;
    }
}
"@
}

$resolvedTarget = [System.IO.Path]::GetFullPath($TargetDir)
$resolvedData = [System.IO.Path]::GetFullPath($DataDir)
$hasCustomDataDir = $PSBoundParameters.ContainsKey('DataDir')
$hasCustomAuditRoot = $PSBoundParameters.ContainsKey('AuditRootDir')
if ($hasCustomDataDir -and (-not $hasCustomAuditRoot)) {
    $derivedAuditParent = Split-Path -Path $resolvedData -Parent
    $useDerivedParent = $false
    if (-not [string]::IsNullOrWhiteSpace($derivedAuditParent)) {
        try {
            Assert-SafeRemovalPath -CandidatePath $derivedAuditParent -Label 'AuditRootDir'
            $useDerivedParent = $true
        } catch {
            $useDerivedParent = $false
        }
    }
    $resolvedAuditRoot = if ($useDerivedParent) {
        [System.IO.Path]::GetFullPath($derivedAuditParent)
    } else {
        $resolvedData
    }
} else {
    $resolvedAuditRoot = [System.IO.Path]::GetFullPath($AuditRootDir)
}
$resolvedAuditSubdir = Join-Path -Path $resolvedAuditRoot -ChildPath 'audit'
$resolvedUnifiedStateSubdir = if ($hasCustomDataDir -and (-not $hasCustomAuditRoot)) {
    $resolvedData
} else {
    Join-Path -Path $resolvedAuditRoot -ChildPath 'state'
}
$defaultLiveTarget = [System.IO.Path]::GetFullPath((Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'))
$isDefaultLiveUninstall = ($resolvedTarget -ieq $defaultLiveTarget) -and (-not $hasCustomDataDir) -and (-not $hasCustomAuditRoot)

$dataDirsToInspect = [System.Collections.Generic.List[string]]::new()
$seenDataDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
foreach ($candDir in @(
    $resolvedData,
    $resolvedUnifiedStateSubdir
) + @($ExtraDataDirs) + $(if ($isDefaultLiveUninstall) {
    @(
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\plugin_data\agy-family-control'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-cli\plugin_data\agy-family-control'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-ide\plugin_data\agy-family-control'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-acp\plugin_data\agy-family-control'),
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity-remote\plugin_data\agy-family-control')
    )
} else { @() })) {
    if ([string]::IsNullOrWhiteSpace($candDir)) { continue }
    $fullDir = [System.IO.Path]::GetFullPath($candDir)
    if ($seenDataDirs.Add($fullDir)) {
        $dataDirsToInspect.Add($fullDir)
    }
}

Assert-SafeRemovalPath -CandidatePath $resolvedTarget -Label 'TargetDir'
if ($PurgeData) {
    foreach ($d in $dataDirsToInspect) {
        Assert-SafeRemovalPath -CandidatePath $d -Label 'DataDir'
    }
    Assert-SafeRemovalPath -CandidatePath $resolvedAuditRoot -Label 'AuditRootDir'
}
if ($PurgeCredentials) {
    if (-not $CredentialPrefix.StartsWith('agy-family-control:vault:', [System.StringComparison]::Ordinal)) {
        throw "Unsafe CredentialPrefix '$CredentialPrefix': must begin with 'agy-family-control:vault:'."
    }
}

function Remove-T3IsolatedSlotLinks {
    param(
        [Parameter(Mandatory = $true)][string]$PluginRootDir,
        [Parameter()][switch]$DryRunMode
    )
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

    $removedCount = 0
    foreach ($state in $states) {
        $providersDir = Join-Path -Path (Join-Path -Path (Join-Path -Path $t3Home -ChildPath $state) -ChildPath 'providers') -ChildPath 'antigravity'
        if (-not (Test-Path -LiteralPath $providersDir -PathType Container)) { continue }
        $provItem = Get-Item -LiteralPath $providersDir -Force
        if (($provItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
        foreach ($slot in @(Get-ChildItem -LiteralPath $providersDir -Directory -Force -ErrorAction SilentlyContinue)) {
            if (($slot.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { continue }
            if ($slot.Name -notmatch '^[a-fA-F0-9]{64}$') { continue }
            $linkPath = Join-Path -Path (Join-Path -Path (Join-Path -Path $slot.FullName -ChildPath 'config') -ChildPath 'plugins') -ChildPath 'agy-family-control'
            if (-not (Test-Path -LiteralPath $linkPath)) { continue }
            try {
                $item = Get-Item -LiteralPath $linkPath -Force
                if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -eq 0) {
                    continue
                }
                $rawTarget = ''
                if ($null -ne $item.Target) {
                    $rawTarget = if ($item.Target -is [System.Array]) { [string]$item.Target[0] } else { [string]$item.Target }
                }
                if ([string]::IsNullOrWhiteSpace($rawTarget)) { continue }
                $cleanTarget = $rawTarget -replace '^\\\?\?\\', ''
                $normTarget = [System.IO.Path]::GetFullPath($cleanTarget).TrimEnd('\', '/')
                $targetLeaf = [System.IO.Path]::GetFileName($normTarget)
                if (($normTarget -ine $normRoot) -and ($targetLeaf -ine 'agy-family-control')) {
                    continue
                }
                if ($DryRunMode) {
                    Write-Host "[DryRun] Would remove T3 Code plugin junction: $linkPath"
                } else {
                    [System.IO.Directory]::Delete($linkPath, $false)
                    $removedCount++
                }
            } catch {
                # Best-effort only
            }
        }
    }
    if ($removedCount -gt 0) {
        Write-Host "[Uninstall] Removed $removedCount T3 Code isolated provider slot junction(s)."
    }
}

function Remove-CliCommandShims {
    param(
        [Parameter(Mandatory = $true)][string]$PluginRootDir,
        [Parameter()][switch]$DryRunMode
    )
    $normRoot = [System.IO.Path]::GetFullPath($PluginRootDir).TrimEnd('\', '/')
    $expectedCliEntry = Join-Path -Path $normRoot -ChildPath 'dist\cli\agy-family-control.mjs'
    $escapedExpectedCli = $expectedCliEntry.Replace('%', '%%')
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

    $seenDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    $removedCount = 0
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
            if (-not $seenDirs.Add($fullDir)) { continue }
            foreach ($shimName in @('agy-fc.cmd', 'agy-family-control.cmd')) {
                $shimPath = Join-Path -Path $fullDir -ChildPath $shimName
                if (-not (Test-Path -LiteralPath $shimPath)) { continue }
                $item = Get-Item -LiteralPath $shimPath -Force
                if ($item.PSIsContainer -or (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
                    continue
                }
                $content = [System.IO.File]::ReadAllText($shimPath, [System.Text.Encoding]::UTF8)
                if ($content.IndexOf('REM agy-family-control-cli-shim', [System.StringComparison]::Ordinal) -lt 0) {
                    continue
                }
                $refsTarget = ($content.IndexOf($expectedCliEntry, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) -or
                    ($content.IndexOf($escapedExpectedCli, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
                if (-not $refsTarget) {
                    continue
                }
                if ($DryRunMode) {
                    Write-Host "[DryRun] Would remove CLI shim: $shimPath"
                } else {
                    Invoke-FsWithRetry -OperationName "remove CLI shim '$shimPath'" -Action {
                        [System.IO.File]::SetAttributes($shimPath, [System.IO.FileAttributes]::Normal)
                        [System.IO.File]::Delete($shimPath)
                    }
                    $removedCount++
                }
            }
        } catch {
            # Best-effort only
        }
    }
    if ($removedCount -gt 0) {
        Write-Host "[Uninstall] Removed $removedCount Windows CLI shim(s) (agy-fc / agy-family-control)."
    }
}

# 0. Check for running plugin Sidecar / MCP processes that may hold locks on sidecars\monitor
$lockingProcs = @(Find-LockingPluginProcesses -PluginRootPath $resolvedTarget -StateDirs $dataDirsToInspect.ToArray() | Where-Object { $null -ne $_ })
if ($lockingProcs.Count -gt 0) {
    $pidList = ($lockingProcs | ForEach-Object { $_.ProcessId }) -join ', '
    Write-Host "[Warning / 警告] Detected running agy-family-control process(es) (PID: $pidList) that may lock files under '$resolvedTarget\sidecars\monitor'." -ForegroundColor Yellow
    Write-Host "                 检测到正在运行的插件后台进程（PID: $pidList），可能会占用 sidecars\monitor 目录导致无法删除。" -ForegroundColor Yellow
    Write-Host "                 Please disable 'agy-family-control' in Antigravity Plugins Manager or close Antigravity first, then re-run uninstall.ps1 if removal fails." -ForegroundColor Yellow
    Write-Host "                 请先在 Antigravity 的 Plugins Manager 中禁用插件，或完全退出 Antigravity 后再重新运行卸载脚本。" -ForegroundColor Yellow
}

# 1. Remove T3 Code isolated slot links (only junctions targeting agy-family-control), CLI shims & installed plugin runtime directory
$normTarget = $resolvedTarget.TrimEnd('\', '/')
$defaultLivePlugin = $defaultLiveTarget.TrimEnd('\', '/')
if (($normTarget -ieq $defaultLivePlugin) -or (-not [string]::IsNullOrWhiteSpace($env:T3CODE_HOME))) {
    Remove-T3IsolatedSlotLinks -PluginRootDir $resolvedTarget -DryRunMode:$DryRun
}
if ($normTarget -ieq $defaultLivePlugin) {
    Remove-CliCommandShims -PluginRootDir $normTarget -DryRunMode:$DryRun
}
if (Test-Path -LiteralPath $resolvedTarget) {
    if ($DryRun) {
        Write-Host "[DryRun] Would remove plugin directory / 将移除插件目录: $resolvedTarget"
    } else {
        try {
            Remove-TreeSafe -DirectoryPath $resolvedTarget
            Write-Host "[Uninstall] Removed plugin directory / 已移除插件目录: $resolvedTarget"
        } catch {
            throw (
                "Failed to remove plugin directory '$resolvedTarget' (files may be locked by a running Sidecar/Antigravity process).`n" +
                "Disable 'agy-family-control' in Antigravity Plugins Manager or close Antigravity, then re-run uninstall.ps1.`n" +
                "卸载目录失败（可能被正在运行的 Sidecar 或 Antigravity 占用），请先禁用插件或退出 Antigravity 后重试。`n" +
                "Details: $($_.Exception.Message)"
            )
        }
    }
} else {
    Write-Host "[Uninstall] Plugin directory not found (already clean) / 插件目录不存在（无需清理）: $resolvedTarget"
}

# 2. Optional purge of unified state, legacy surface plugin_data dirs, and local outbound audit logs
if ($PurgeData) {
    foreach ($dirToPurge in $dataDirsToInspect) {
        if (Test-Path -LiteralPath $dirToPurge) {
            if ($DryRun) {
                Write-Host "[DryRun] Would purge persistent plugin_data directory / 将清除用户数据目录: $dirToPurge"
            } else {
                Remove-TreeSafe -DirectoryPath $dirToPurge
                Write-Host "[Uninstall] Purged persistent plugin_data directory / 已清除用户数据目录: $dirToPurge"
            }
        } elseif ($dirToPurge -ieq $resolvedData) {
            Write-Host "[Uninstall] Persistent plugin_data directory not present / 用户数据目录不存在: $dirToPurge"
        }
    }

    if (Test-Path -LiteralPath $resolvedAuditSubdir) {
        if ($DryRun) {
            Write-Host "[DryRun] Would purge outbound audit log directory / 将清除外发审计日志目录: $resolvedAuditSubdir"
        } else {
            Remove-TreeSafe -DirectoryPath $resolvedAuditSubdir
            Write-Host "[Uninstall] Purged outbound audit log directory / 已清除外发审计日志目录: $resolvedAuditSubdir"
        }
    }
    if (Test-Path -LiteralPath $resolvedAuditRoot) {
        $remaining = @(Get-ChildItem -LiteralPath $resolvedAuditRoot -Force -ErrorAction SilentlyContinue)
        if ($remaining.Count -eq 0) {
            if ($DryRun) {
                Write-Host "[DryRun] Would remove empty local audit root directory: $resolvedAuditRoot"
            } else {
                Remove-TreeSafe -DirectoryPath $resolvedAuditRoot
            }
        }
    }
} else {
    Write-Host "[Uninstall] Preserved persistent plugin_data ($resolvedData) and outbound audit logs. Pass -PurgeData to remove."
    Write-Host "            已保留用户配置与审计日志；如需一并清除请附加 -PurgeData 参数。"
}

# 3. Optional purge of Win32 Credential Manager vault slots (strictly agy-family-control:vault:* only)
if ($PurgeCredentials) {
    Ensure-CredManInterop
    $targets = @([AgyFcCredManCleaner]::ListTargets($CredentialPrefix))
    if ($targets.Count -eq 0) {
        Write-Host "[Uninstall] No Win32 Credential Manager entries matching '$($CredentialPrefix)*' found."
        Write-Host "            未发现匹配 '$($CredentialPrefix)*' 的本机凭据槽位。"
    } else {
        foreach ($target in $targets) {
            if ($DryRun) {
                Write-Host "[DryRun] Would delete Win32 Credential Manager entry: $target"
            } else {
                [void][AgyFcCredManCleaner]::DeleteTarget($target, $CredentialPrefix)
                Write-Host "[Uninstall] Deleted Win32 Credential Manager entry / 已粉碎本机密钥槽位: $target"
            }
        }
    }
} else {
    Write-Host "[Uninstall] Preserved Win32 Credential Manager vault slots (agy-family-control:vault:*). Pass -PurgeCredentials to shred local keys."
    Write-Host "            已保留本机 DPAPI 密钥槽位；如需彻底粉碎请附加 -PurgeCredentials 参数（绝不触碰 Antigravity 主账号凭据）。"
}

Write-Host '[Uninstall] Complete. / 卸载完成。'
exit 0
