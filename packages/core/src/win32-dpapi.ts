import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const textEncoder = new TextEncoder();

export const WIN32_VAULT_TARGET_PREFIX = "agy-family-control:vault:";

export function buildVaultTargetName(familyId: string): string {
  const norm = familyId.trim().toLowerCase();
  if (!/^[a-z0-9-]{4,64}$/.test(norm)) {
    throw new Error(`Invalid familyId for Win32 CredMan target: ${familyId}`);
  }
  return `${WIN32_VAULT_TARGET_PREFIX}${norm}`;
}

export function buildDpapiEntropyBytes(familyId: string): Uint8Array {
  return textEncoder.encode(`agy-fc-dpapi-v1:${familyId.trim().toLowerCase()}`);
}

export interface FamilyVaultSecrets {
  readonly kMasterRaw: Uint8Array;
  readonly ed25519PrivateKeyPkcs8: Uint8Array;
  readonly createdAtMs: number;
}

export interface VaultProvider {
  protectBytes(plaintext: Uint8Array, entropy: Uint8Array): Uint8Array;
  unprotectBytes(ciphertext: Uint8Array, entropy: Uint8Array): Uint8Array;
  saveFamilyVault(familyId: string, secrets: FamilyVaultSecrets): void;
  loadFamilyVault(familyId: string): FamilyVaultSecrets | null;
  deleteFamilyVault(familyId: string): boolean;
}

/**
 * Resolves the built-in Windows PowerShell executable using an explicit absolute path (`shell: false`).
 */
function resolvePowerShellExecutable(): string {
  const sysRoot = process.env.SystemRoot || "C:\\Windows";
  const winPs = path.join(
    sysRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  if (fs.existsSync(winPs)) {
    return winPs;
  }
  return "powershell.exe";
}

/**
 * Self-contained C# P/Invoke wrapper for `Crypt32.dll` (`CryptProtectData` / `CryptUnprotectData` with
 * `CRYPTPROTECT_UI_FORBIDDEN = 0x1`) and `Advapi32.dll` (`CredWriteW` / `CredReadW` / `CredDeleteW`).
 * Secrets are passed strictly over child-process `stdin` (NEVER via environment variables / PEB, `B-31`)
 * and `vault_save` / `vault_load` combine DPAPI + CredMan in a single PowerShell invocation.
 */
const WIN32_VAULT_CSHARP_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class AgyFcWin32Vault {
    private const int CRYPTPROTECT_UI_FORBIDDEN = 0x1;
    private const uint CRED_TYPE_GENERIC = 1;
    private const uint CRED_PERSIST_LOCAL_MACHINE = 2;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DATA_BLOB {
        public int cbData;
        public IntPtr pbData;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CREDENTIAL {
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

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptProtectData(
        ref DATA_BLOB pPlainText,
        string szDescription,
        ref DATA_BLOB pEntropy,
        IntPtr pReserved,
        IntPtr pPrompt,
        int dwFlags,
        out DATA_BLOB pCipherText);

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptUnprotectData(
        ref DATA_BLOB pCipherText,
        IntPtr ppszDescription,
        ref DATA_BLOB pEntropy,
        IntPtr pReserved,
        IntPtr pPrompt,
        int dwFlags,
        out DATA_BLOB pPlainText);

    [DllImport("kernel32.dll")]
    private static extern IntPtr LocalFree(IntPtr hMem);

    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredWrite([In] ref CREDENTIAL userCredential, [In] uint flags);

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, int reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, int flags);

    [DllImport("advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]
    private static extern void CredFree([In] IntPtr cred);

    public static byte[] Protect(byte[] plain, byte[] entropy) {
        DATA_BLOB inBlob = new DATA_BLOB();
        DATA_BLOB entBlob = new DATA_BLOB();
        DATA_BLOB outBlob = new DATA_BLOB();
        inBlob.cbData = plain.Length;
        inBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, plain.Length));
        if (plain.Length > 0) Marshal.Copy(plain, 0, inBlob.pbData, plain.Length);
        entBlob.cbData = entropy.Length;
        entBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, entropy.Length));
        if (entropy.Length > 0) Marshal.Copy(entropy, 0, entBlob.pbData, entropy.Length);
        try {
            if (!CryptProtectData(ref inBlob, "agy-family-control", ref entBlob, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            byte[] res = new byte[outBlob.cbData];
            if (outBlob.cbData > 0) Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        } finally {
            Marshal.FreeHGlobal(inBlob.pbData);
            Marshal.FreeHGlobal(entBlob.pbData);
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
        }
    }

    public static byte[] Unprotect(byte[] cipher, byte[] entropy) {
        DATA_BLOB inBlob = new DATA_BLOB();
        DATA_BLOB entBlob = new DATA_BLOB();
        DATA_BLOB outBlob = new DATA_BLOB();
        inBlob.cbData = cipher.Length;
        inBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, cipher.Length));
        if (cipher.Length > 0) Marshal.Copy(cipher, 0, inBlob.pbData, cipher.Length);
        entBlob.cbData = entropy.Length;
        entBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, entropy.Length));
        if (entropy.Length > 0) Marshal.Copy(entropy, 0, entBlob.pbData, entropy.Length);
        try {
            if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, ref entBlob, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            byte[] res = new byte[outBlob.cbData];
            if (outBlob.cbData > 0) Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        } finally {
            Marshal.FreeHGlobal(inBlob.pbData);
            Marshal.FreeHGlobal(entBlob.pbData);
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
        }
    }

    public static void WriteCred(string target, byte[] blob) {
        if (blob.Length > 2560) throw new ArgumentOutOfRangeException("CredentialBlob exceeds Win32 2560-byte limit");
        IntPtr blobPtr = Marshal.AllocHGlobal(Math.Max(1, blob.Length));
        if (blob.Length > 0) Marshal.Copy(blob, 0, blobPtr, blob.Length);
        try {
            CREDENTIAL cred = new CREDENTIAL();
            cred.Type = CRED_TYPE_GENERIC;
            cred.TargetName = target;
            cred.UserName = "agy-family-control";
            cred.CredentialBlobSize = (uint)blob.Length;
            cred.CredentialBlob = blobPtr;
            cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
            cred.Comment = "agy-family-control zero-knowledge DPAPI vault";
            if (!CredWrite(ref cred, 0)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
        } finally {
            Marshal.FreeHGlobal(blobPtr);
        }
    }

    public static byte[] ReadCred(string target) {
        IntPtr credPtr = IntPtr.Zero;
        if (!CredRead(target, CRED_TYPE_GENERIC, 0, out credPtr)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return null; // ERROR_NOT_FOUND
            throw new Win32Exception(err);
        }
        try {
            CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));
            byte[] res = new byte[cred.CredentialBlobSize];
            if (cred.CredentialBlobSize > 0 && cred.CredentialBlob != IntPtr.Zero) {
                Marshal.Copy(cred.CredentialBlob, res, 0, (int)cred.CredentialBlobSize);
            }
            return res;
        } finally {
            CredFree(credPtr);
        }
    }

    public static bool DeleteCred(string target) {
        if (!CredDelete(target, CRED_TYPE_GENERIC, 0)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return false;
            throw new Win32Exception(err);
        }
        return true;
    }
}
"@

$stdinRaw = [Console]::In.ReadToEnd()
$req = ConvertFrom-Json -InputObject $stdinRaw
$op = [string]$req.op
switch ($op) {
    'protect' {
        $p = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $c = [AgyFcWin32Vault]::Protect($p, $e)
        [Console]::Out.Write([Convert]::ToBase64String($c))
    }
    'unprotect' {
        $c = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $p = [AgyFcWin32Vault]::Unprotect($c, $e)
        [Console]::Out.Write([Convert]::ToBase64String($p))
    }
    'vault_save' {
        $p = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $c = [AgyFcWin32Vault]::Protect($p, $e)
        $envJson = '{"v":1,"ct":"' + [Convert]::ToBase64String($c) + '"}'
        $envBytes = [System.Text.Encoding]::UTF8.GetBytes($envJson)
        [AgyFcWin32Vault]::WriteCred([string]$req.target, $envBytes)
        [Console]::Out.Write('OK')
    }
    'vault_load' {
        $b = [AgyFcWin32Vault]::ReadCred([string]$req.target)
        if ($null -eq $b) {
            [Console]::Out.Write('NOT_FOUND')
        } else {
            $envText = [System.Text.Encoding]::UTF8.GetString($b)
            $envObj = ConvertFrom-Json -InputObject $envText
            if ([int]$envObj.v -ne 1 -or [string]::IsNullOrEmpty([string]$envObj.ct)) {
                throw 'Unsupported Win32 CredMan vault envelope version'
            }
            $c = [Convert]::FromBase64String([string]$envObj.ct)
            $e = [Convert]::FromBase64String([string]$req.entB64)
            $p = [AgyFcWin32Vault]::Unprotect($c, $e)
            [Console]::Out.Write([Convert]::ToBase64String($p))
        }
    }
    'cred_write' {
        $b = [Convert]::FromBase64String([string]$req.dataB64)
        [AgyFcWin32Vault]::WriteCred([string]$req.target, $b)
        [Console]::Out.Write('OK')
    }
    'cred_read' {
        $b = [AgyFcWin32Vault]::ReadCred([string]$req.target)
        if ($null -eq $b) { [Console]::Out.Write('NOT_FOUND') }
        else { [Console]::Out.Write([Convert]::ToBase64String($b)) }
    }
    'cred_delete' {
        $ok = [AgyFcWin32Vault]::DeleteCred([string]$req.target)
        if ($ok) { [Console]::Out.Write('DELETED') } else { [Console]::Out.Write('NOT_FOUND') }
    }
    default {
        throw "Unknown vault operation: $op"
    }
}
`;

const ENCODED_WIN32_VAULT_SCRIPT = Buffer.from(
  WIN32_VAULT_CSHARP_SCRIPT,
  "utf16le",
).toString("base64");

interface Win32VaultStdinRequest {
  op:
    | "protect"
    | "unprotect"
    | "vault_save"
    | "vault_load"
    | "cred_write"
    | "cred_read"
    | "cred_delete";
  target?: string;
  dataB64?: string;
  entB64?: string;
}

function invokeWin32VaultOp(request: Win32VaultStdinRequest): string {
  if (process.platform !== "win32") {
    throw new Error("Win32DpapiVaultProvider requires Windows (win32)");
  }
  const psExe = resolvePowerShellExecutable();
  // Pass all secret material strictly via stdin pipe (zero secret env vars in child PEB, `B-31`)
  const stdinJson = JSON.stringify(request);
  const res = spawnSync(
    psExe,
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-EncodedCommand",
      ENCODED_WIN32_VAULT_SCRIPT,
    ],
    {
      input: stdinJson,
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      timeout: 45_000,
    },
  );

  if (res.error) {
    throw new Error(`Win32 DPAPI/CredMan invocation error: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(
      `Win32 DPAPI/CredMan exited with status ${res.status}: ${(res.stderr || "").trim()}`,
    );
  }
  return (res.stdout || "").trim();
}

interface InnerVaultPayload {
  km: string; // Base64 32-byte K_master
  pk: string; // Base64 PKCS8 Ed25519 private key
  ts: number; // createdAtMs
}

/**
 * Production Windows CurrentUser DPAPI + Win32 Credential Manager Vault Provider (`docs/03` §4.1 & `B-31`).
 * Passes secrets strictly via stdin and combines DPAPI + CredMan into single PowerShell calls.
 */
export class Win32DpapiVaultProvider implements VaultProvider {
  public protectBytes(plaintext: Uint8Array, entropy: Uint8Array): Uint8Array {
    const outB64 = invokeWin32VaultOp({
      op: "protect",
      dataB64: Buffer.from(plaintext).toString("base64"),
      entB64: Buffer.from(entropy).toString("base64"),
    });
    return new Uint8Array(Buffer.from(outB64, "base64"));
  }

  public unprotectBytes(
    ciphertext: Uint8Array,
    entropy: Uint8Array,
  ): Uint8Array {
    const outB64 = invokeWin32VaultOp({
      op: "unprotect",
      dataB64: Buffer.from(ciphertext).toString("base64"),
      entB64: Buffer.from(entropy).toString("base64"),
    });
    return new Uint8Array(Buffer.from(outB64, "base64"));
  }

  public saveFamilyVault(familyId: string, secrets: FamilyVaultSecrets): void {
    if (secrets.kMasterRaw.byteLength !== 32) {
      throw new Error("kMasterRaw must be 32 bytes");
    }
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const inner: InnerVaultPayload = {
      km: Buffer.from(secrets.kMasterRaw).toString("base64"),
      pk: Buffer.from(secrets.ed25519PrivateKeyPkcs8).toString("base64"),
      ts: secrets.createdAtMs,
    };
    const innerBytes = Buffer.from(JSON.stringify(inner), "utf8");
    try {
      invokeWin32VaultOp({
        op: "vault_save",
        target,
        dataB64: innerBytes.toString("base64"),
        entB64: Buffer.from(entropy).toString("base64"),
      });
    } finally {
      innerBytes.fill(0);
    }
  }

  public loadFamilyVault(familyId: string): FamilyVaultSecrets | null {
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const rawOut = invokeWin32VaultOp({
      op: "vault_load",
      target,
      entB64: Buffer.from(entropy).toString("base64"),
    });
    if (rawOut === "NOT_FOUND" || !rawOut) {
      return null;
    }
    const plainBytes = Buffer.from(rawOut, "base64");
    try {
      const inner = JSON.parse(
        plainBytes.toString("utf8"),
      ) as InnerVaultPayload;
      return {
        kMasterRaw: new Uint8Array(Buffer.from(inner.km, "base64")),
        ed25519PrivateKeyPkcs8: new Uint8Array(Buffer.from(inner.pk, "base64")),
        createdAtMs: inner.ts,
      };
    } finally {
      plainBytes.fill(0);
    }
  }

  public deleteFamilyVault(familyId: string): boolean {
    const target = buildVaultTargetName(familyId);
    const res = invokeWin32VaultOp({
      op: "cred_delete",
      target,
    });
    return res === "DELETED";
  }
}

/**
 * Deterministic in-memory VaultProvider for fast unit/CI tests (simulates entropy-bound DPAPI & CredMan isolation).
 */
export class InMemoryVaultProvider implements VaultProvider {
  private readonly store = new Map<string, Uint8Array>();

  public protectBytes(plaintext: Uint8Array, entropy: Uint8Array): Uint8Array {
    // Bind entropy via XOR tag header so wrong-entropy unprotect deterministically fails in tests
    const tag = new Uint8Array(16);
    for (let i = 0; i < entropy.byteLength; i++) {
      tag[i % 16] = (tag[i % 16]! ^ entropy[i]! ^ ((i * 31) & 0xff)) & 0xff;
    }
    const masked = new Uint8Array(16 + plaintext.byteLength);
    masked.set(tag, 0);
    for (let i = 0; i < plaintext.byteLength; i++) {
      masked[16 + i] = (plaintext[i]! ^ tag[i % 16]! ^ 0xa5) & 0xff;
    }
    return masked;
  }

  public unprotectBytes(
    ciphertext: Uint8Array,
    entropy: Uint8Array,
  ): Uint8Array {
    if (ciphertext.byteLength < 16) {
      throw new Error("Corrupted DPAPI test ciphertext");
    }
    const expectedTag = new Uint8Array(16);
    for (let i = 0; i < entropy.byteLength; i++) {
      expectedTag[i % 16] =
        (expectedTag[i % 16]! ^ entropy[i]! ^ ((i * 31) & 0xff)) & 0xff;
    }
    for (let i = 0; i < 16; i++) {
      if (ciphertext[i] !== expectedTag[i]) {
        throw new Error("DPAPI entropy mismatch");
      }
    }
    const plain = new Uint8Array(ciphertext.byteLength - 16);
    for (let i = 0; i < plain.byteLength; i++) {
      plain[i] = (ciphertext[16 + i]! ^ expectedTag[i % 16]! ^ 0xa5) & 0xff;
    }
    return plain;
  }

  public saveFamilyVault(familyId: string, secrets: FamilyVaultSecrets): void {
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const jsonBytes = Buffer.from(
      JSON.stringify({
        km: Buffer.from(secrets.kMasterRaw).toString("base64"),
        pk: Buffer.from(secrets.ed25519PrivateKeyPkcs8).toString("base64"),
        ts: secrets.createdAtMs,
      }),
      "utf8",
    );
    this.store.set(target, this.protectBytes(jsonBytes, entropy));
  }

  public loadFamilyVault(familyId: string): FamilyVaultSecrets | null {
    const target = buildVaultTargetName(familyId);
    const stored = this.store.get(target);
    if (!stored) {
      return null;
    }
    const entropy = buildDpapiEntropyBytes(familyId);
    const plain = this.unprotectBytes(stored, entropy);
    const parsed = JSON.parse(
      Buffer.from(plain).toString("utf8"),
    ) as InnerVaultPayload;
    return {
      kMasterRaw: new Uint8Array(Buffer.from(parsed.km, "base64")),
      ed25519PrivateKeyPkcs8: new Uint8Array(Buffer.from(parsed.pk, "base64")),
      createdAtMs: parsed.ts,
    };
  }

  public deleteFamilyVault(familyId: string): boolean {
    const target = buildVaultTargetName(familyId);
    return this.store.delete(target);
  }
}

let defaultVaultProvider: VaultProvider | null = null;

export function getDefaultVaultProvider(): VaultProvider {
  if (!defaultVaultProvider) {
    defaultVaultProvider =
      process.platform === "win32"
        ? new Win32DpapiVaultProvider()
        : new InMemoryVaultProvider();
  }
  return defaultVaultProvider;
}
