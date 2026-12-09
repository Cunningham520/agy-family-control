<#
.SYNOPSIS
  Clean zero-privilege uninstaller for the agy-family-control Antigravity plugin (v0.4.0).

.DESCRIPTION
  Removes the installed agy-family-control plugin bundle while preserving user
  persistent state by default. Detects running Monitor Sidecar processes that may
  lock sidecars\monitor before removal and prints clear bilingual guidance.

  Optional switches:
    -PurgeData        Also deletes ${PLUGIN_DATA} and %LOCALAPPDATA%\agy-family-control\audit
    -PurgeCredentials Also deletes agy-family-control:vault:* entries from Win32 Credential Manager
                      (strictly scoped; never touches Antigravity's own gemini:antigravity credential)
    -DryRun           Previews all actions with zero filesystem or credential mutations
#>
[CmdletBinding()]
param(
    [Parameter()]
    [string]$TargetDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control'),

    [Parameter()]
    [string]$DataDir = (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\plugin_data\agy-family-control'),

    [Parameter()]
    [string]$AuditRootDir = (Join-Path -Path $env:LOCALAPPDATA -ChildPath 'agy-family-control'),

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
        (Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\antigravity\plugin_data')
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
        [Parameter(Mandatory = $true)][string]$PluginRootPath
    )
    $foundProcs = [System.Collections.Generic.List[object]]::new()
    $normTarget = [System.IO.Path]::GetFullPath($PluginRootPath).TrimEnd('\', '/')
    $normTargetSlash = $normTarget.Replace('\', '/')
    $defaultLivePlugin = [System.IO.Path]::GetFullPath((Join-Path -Path $env:USERPROFILE -ChildPath '.gemini\config\plugins\agy-family-control')).TrimEnd('\', '/')
    try {
        $procs = @(Get-CimInstance -ClassName Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop)
        foreach ($p in $procs) {
            $cmd = [string]$p.CommandLine
            if ([string]::IsNullOrWhiteSpace($cmd)) {
                continue
            }
            $cmdSlash = $cmd.Replace('\', '/')
            $hitsTarget = ($cmdSlash.IndexOf($normTargetSlash, [System.StringComparison]::OrdinalIgnoreCase) -ge 0)
            $hitsSidecar = ($cmdSlash -imatch 'agy-family-control/sidecars/monitor/' -or $cmdSlash -imatch 'agy-family-control/dist/mcp-app/server\.mjs')
            if ($hitsTarget -or ($hitsSidecar -and ($normTarget -ieq $defaultLivePlugin))) {
                $foundProcs.Add([pscustomobject]@{
                    ProcessId   = $p.ProcessId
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
$resolvedAuditRoot = [System.IO.Path]::GetFullPath($AuditRootDir)
$resolvedAuditSubdir = Join-Path -Path $resolvedAuditRoot -ChildPath 'audit'

Assert-SafeRemovalPath -CandidatePath $resolvedTarget -Label 'TargetDir'
if ($PurgeData) {
    Assert-SafeRemovalPath -CandidatePath $resolvedData -Label 'DataDir'
    Assert-SafeRemovalPath -CandidatePath $resolvedAuditRoot -Label 'AuditRootDir'
}
if ($PurgeCredentials) {
    if (-not $CredentialPrefix.StartsWith('agy-family-control:vault:', [System.StringComparison]::Ordinal)) {
        throw "Unsafe CredentialPrefix '$CredentialPrefix': must begin with 'agy-family-control:vault:'."
    }
}

# 0. Check for running plugin Sidecar / MCP processes that may hold locks on sidecars\monitor
$lockingProcs = @(Find-LockingPluginProcesses -PluginRootPath $resolvedTarget | Where-Object { $null -ne $_ })
if ($lockingProcs.Count -gt 0) {
    $pidList = ($lockingProcs | ForEach-Object { $_.ProcessId }) -join ', '
    Write-Host "[Warning / 警告] Detected running agy-family-control process(es) (PID: $pidList) that may lock files under '$resolvedTarget\sidecars\monitor'." -ForegroundColor Yellow
    Write-Host "                 检测到正在运行的插件后台进程（PID: $pidList），可能会占用 sidecars\monitor 目录导致无法删除。" -ForegroundColor Yellow
    Write-Host "                 Please disable 'agy-family-control' in Antigravity Plugins Manager or close Antigravity first, then re-run uninstall.ps1 if removal fails." -ForegroundColor Yellow
    Write-Host "                 请先在 Antigravity 的 Plugins Manager 中禁用插件，或完全退出 Antigravity 后再重新运行卸载脚本。" -ForegroundColor Yellow
}

# 1. Remove installed plugin runtime directory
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

# 2. Optional purge of ${PLUGIN_DATA} and local outbound audit log directory
if ($PurgeData) {
    if (Test-Path -LiteralPath $resolvedData) {
        if ($DryRun) {
            Write-Host "[DryRun] Would purge persistent plugin_data directory / 将清除用户数据目录: $resolvedData"
        } else {
            Remove-TreeSafe -DirectoryPath $resolvedData
            Write-Host "[Uninstall] Purged persistent plugin_data directory / 已清除用户数据目录: $resolvedData"
        }
    } else {
        Write-Host "[Uninstall] Persistent plugin_data directory not present / 用户数据目录不存在: $resolvedData"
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
