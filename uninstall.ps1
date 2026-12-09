<#
.SYNOPSIS
  Clean zero-privilege uninstaller for the agy-family-control Antigravity plugin.

.DESCRIPTION
  Removes the installed agy-family-control plugin bundle while preserving user
  persistent state by default. Optional switches:
    -PurgeData        Also deletes ${PLUGIN_DATA} and %LOCALAPPDATA%\agy-family-control\audit
    -PurgeCredentials Also deletes agy-family-control:vault:* entries from Win32 Credential Manager
                      (never touches Antigravity's own gemini:antigravity credential)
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

# 1. Remove installed plugin runtime directory
if (Test-Path -LiteralPath $resolvedTarget) {
    if ($DryRun) {
        Write-Host "[DryRun] Would remove plugin directory: $resolvedTarget"
    } else {
        Remove-TreeSafe -DirectoryPath $resolvedTarget
        Write-Host "[Uninstall] Removed plugin directory: $resolvedTarget"
    }
} else {
    Write-Host "[Uninstall] Plugin directory not found (already clean): $resolvedTarget"
}

# 2. Optional purge of ${PLUGIN_DATA} and local outbound audit log directory
if ($PurgeData) {
    if (Test-Path -LiteralPath $resolvedData) {
        if ($DryRun) {
            Write-Host "[DryRun] Would purge persistent plugin_data directory: $resolvedData"
        } else {
            Remove-TreeSafe -DirectoryPath $resolvedData
            Write-Host "[Uninstall] Purged persistent plugin_data directory: $resolvedData"
        }
    } else {
        Write-Host "[Uninstall] Persistent plugin_data directory not present: $resolvedData"
    }

    if (Test-Path -LiteralPath $resolvedAuditSubdir) {
        if ($DryRun) {
            Write-Host "[DryRun] Would purge outbound audit log directory: $resolvedAuditSubdir"
        } else {
            Remove-TreeSafe -DirectoryPath $resolvedAuditSubdir
            Write-Host "[Uninstall] Purged outbound audit log directory: $resolvedAuditSubdir"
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
}

# 3. Optional purge of Win32 Credential Manager vault slots (agy-family-control:vault:*)
if ($PurgeCredentials) {
    Ensure-CredManInterop
    $targets = @([AgyFcCredManCleaner]::ListTargets($CredentialPrefix))
    if ($targets.Count -eq 0) {
        Write-Host "[Uninstall] No Win32 Credential Manager entries matching '$($CredentialPrefix)*' found."
    } else {
        foreach ($target in $targets) {
            if ($DryRun) {
                Write-Host "[DryRun] Would delete Win32 Credential Manager entry: $target"
            } else {
                [void][AgyFcCredManCleaner]::DeleteTarget($target, $CredentialPrefix)
                Write-Host "[Uninstall] Deleted Win32 Credential Manager entry: $target"
            }
        }
    }
} else {
    Write-Host "[Uninstall] Preserved Win32 Credential Manager vault slots. Pass -PurgeCredentials to shred local keys."
}

Write-Host '[Uninstall] Complete.'
exit 0
