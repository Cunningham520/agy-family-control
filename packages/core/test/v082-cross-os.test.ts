import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncOptions, type SpawnSyncReturns } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  ACTIVE_ANTIGRAVITY_CRED_TARGET,
  ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET,
  deriveLocalProfileKey,
  extractAccountCredentialMeta,
  InMemoryAccountCredentialVault,
  launchExternalUrlSync,
  readCliSystemCredentialReadOnly,
  validateExternalLaunchUrl,
} from "../src/index.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

function makeJwt(email: string): string {
  const hdr = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const pay = Buffer.from(JSON.stringify({ email, sub: "sub-123" })).toString("base64url");
  return `${hdr}.${pay}.sig_placeholder`;
}

function makeCredJson(email: string, refreshToken = "1//refresh-secret-sample"): string {
  return JSON.stringify({
    id_token_email: email,
    id_token: makeJwt(email),
    refresh_token: refreshToken,
  });
}

function fakeSpawnResult(
  partial: Partial<SpawnSyncReturns<string>>,
): SpawnSyncReturns<string> {
  return {
    pid: 1234,
    output: [null, partial.stdout ?? "", partial.stderr ?? ""],
    stdout: partial.stdout ?? "",
    stderr: partial.stderr ?? "",
    status: partial.status ?? 0,
    signal: partial.signal ?? null,
    error: partial.error,
  };
}

describe("v0.8.2 W8 — Hook-Safe Cross-Platform URL Launcher (launchExternalUrlSync)", () => {
  it("validates https: and explicit RFC1918/ULA LAN http: URLs while rejecting unsafe schemes & command-injection chars", () => {
    const validHttps = validateExternalLaunchUrl(
      "https://agy.example.com/#handoff=agy-handoff-v1-AbC_123",
    );
    assert.equal(validHttps.ok, true);
    assert.equal(
      validHttps.url,
      "https://agy.example.com/#handoff=agy-handoff-v1-AbC_123",
    );

    // Reject dangerous protocols
    for (const bad of [
      "javascript:alert(1)",
      "file:///C:/Windows/System32/calc.exe",
      "data:text/html,<script>alert(1)</script>",
      "ftp://example.com/file",
      "https://user:pass@example.com/",
      "",
    ]) {
      const res = validateExternalLaunchUrl(bad);
      assert.equal(res.ok, false, `Must reject ${bad}`);
    }

    // Reject shell / command-injection characters
    for (const injected of [
      "https://example.com/?a=1&calc.exe",
      "https://example.com/;id",
      "https://example.com/|whoami",
      "https://example.com/`id`",
      "https://example.com/$(whoami)",
      'https://example.com/"test"',
      "https://example.com/'test'",
      "https://example.com/<tag>",
      "https://example.com/^cmd",
      "https://example.com/\\unc",
      "https://example.com/with space",
      "https://example.com/\ncalc",
    ]) {
      const res = validateExternalLaunchUrl(injected);
      assert.equal(res.ok, false, `Must reject injection vector: ${injected}`);
      assert.equal(res.reasonCode, "unsafe_characters");
    }

    // Plain http: rejected by default (even for RFC1918)
    assert.equal(
      validateExternalLaunchUrl("http://192.168.1.25:8787/#handoff=tok").ok,
      false,
    );

    // Explicit allowLanHttp allows ONLY canonical RFC1918 & IPv6 ULA literal origins
    for (const okLan of [
      "http://10.0.0.4:8787/#handoff=abc",
      "http://172.16.4.9:8080/dashboard",
      "http://192.168.10.2:8787/",
      "http://[fd12::7]:8787/dashboard",
    ]) {
      assert.equal(
        validateExternalLaunchUrl(okLan, { allowLanHttp: true }).ok,
        true,
        `Expected valid LAN HTTP URL: ${okLan}`,
      );
    }

    for (const badLan of [
      "http://example.com/",
      "http://127.0.0.1:8787/",
      "http://[::1]:8787/",
      "http://169.254.169.254/latest/meta-data",
      "http://172.32.0.1/",
      "http://0xa000001/",
      "http://10.1/",
      "http://[fe80::1]:8787/",
    ]) {
      assert.equal(
        validateExternalLaunchUrl(badLan, { allowLanHttp: true }).ok,
        false,
        `Must reject non-canonical/non-RFC1918 HTTP URL: ${badLan}`,
      );
    }

    // allowedOrigins check
    assert.equal(
      validateExternalLaunchUrl("https://evil.example.org/x", {
        allowedOrigins: ["https://agy.example.com"],
      }).reasonCode,
      "origin_not_allowed",
    );
  });

  it("generates safe synchronous rundll32 / PowerShell fallback / open / xdg-open invocations per platform", () => {
    const target = "https://agy.example.com/#handoff=tok123";

    // 1. Windows primary: rundll32.exe url.dll,FileProtocolHandler <url>
    const winCalls: Array<{ cmd: string; args: readonly string[]; opts?: SpawnSyncOptions }> = [];
    const winOk = launchExternalUrlSync(target, {
      platform: "win32",
      env: { SystemRoot: "C:\\Windows" },
      spawnSyncFn: ((cmd: string, args?: readonly string[], opts?: SpawnSyncOptions) => {
        winCalls.push({ cmd, args: args ?? [], opts });
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(winOk.ok, true);
    assert.equal(winOk.method, "win32-rundll32");
    assert.equal(winCalls.length, 1);
    assert.equal(winCalls[0]!.cmd, "C:\\Windows\\System32\\rundll32.exe");
    assert.deepEqual(winCalls[0]!.args, ["url.dll,FileProtocolHandler", target]);
    assert.equal(winCalls[0]!.opts?.shell, false);
    assert.equal(winCalls[0]!.opts?.windowsHide, true);

    // 2. Windows fallback: PowerShell Start-Process via env var (zero URL interpolation in -Command)
    const fallbackCalls: Array<{ cmd: string; args: readonly string[]; opts?: SpawnSyncOptions }> = [];
    const winFallback = launchExternalUrlSync(target, {
      platform: "win32",
      env: { SystemRoot: "C:\\Windows" },
      spawnSyncFn: ((cmd: string, args?: readonly string[], opts?: SpawnSyncOptions) => {
        fallbackCalls.push({ cmd, args: args ?? [], opts });
        if (cmd.toLowerCase().endsWith("rundll32.exe")) {
          return fakeSpawnResult({ status: 1 });
        }
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(winFallback.ok, true);
    assert.equal(winFallback.method, "win32-powershell");
    assert.equal(fallbackCalls.length, 2);
    assert.ok(fallbackCalls[1]!.cmd.toLowerCase().endsWith("powershell.exe"));
    assert.ok(fallbackCalls[1]!.args.includes("Start-Process -FilePath $env:AGY_FC_OPEN_URL"));
    assert.equal(fallbackCalls[1]!.args.some((a) => a.includes(target)), false);
    assert.equal(
      (fallbackCalls[1]!.opts?.env as Record<string, string> | undefined)?.AGY_FC_OPEN_URL,
      target,
    );

    // 3. macOS: /usr/bin/open <url>
    const macCalls: Array<{ cmd: string; args: readonly string[] }> = [];
    const macOk = launchExternalUrlSync(target, {
      platform: "darwin",
      env: {},
      spawnSyncFn: ((cmd: string, args?: readonly string[]) => {
        macCalls.push({ cmd, args: args ?? [] });
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(macOk.ok, true);
    assert.equal(macOk.method, "darwin-open");
    assert.deepEqual(macCalls, [{ cmd: "/usr/bin/open", args: [target] }]);

    // 4. Linux desktop: xdg-open <url>
    const linuxCalls: Array<{ cmd: string; args: readonly string[] }> = [];
    const linuxOk = launchExternalUrlSync(target, {
      platform: "linux",
      env: { DISPLAY: ":0" },
      spawnSyncFn: ((cmd: string, args?: readonly string[]) => {
        linuxCalls.push({ cmd, args: args ?? [] });
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(linuxOk.ok, true);
    assert.equal(linuxOk.method, "linux-xdg-open");
    assert.deepEqual(linuxCalls, [{ cmd: "xdg-open", args: [target] }]);

    // 5. Headless Linux / Remote-SSH: returns headless_no_display without spawning xdg-open
    let headlessSpawned = 0;
    const headlessRes = launchExternalUrlSync(target, {
      platform: "linux",
      env: { SSH_CONNECTION: "10.0.0.1 55555 10.0.0.2 22" },
      spawnSyncFn: (() => {
        headlessSpawned += 1;
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(headlessRes.ok, false);
    assert.equal(headlessRes.reasonCode, "headless_no_display");
    assert.equal(headlessSpawned, 0);

    // 6. Invalid URL NEVER spawns any process
    let rejectedSpawned = 0;
    const badLaunch = launchExternalUrlSync("javascript:alert(1)", {
      platform: "win32",
      spawnSyncFn: (() => {
        rejectedSpawned += 1;
        return fakeSpawnResult({ status: 0 });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(badLaunch.ok, false);
    assert.equal(rejectedSpawned, 0);
  });
});

describe("v0.8.2 W8 — Read-Only CLI Keyring Fallback & Graceful Degradation", () => {
  it("decodes go-keyring-encoded (hex) and reads unified/legacy CLI credentials across Windows, macOS & Linux without leaking tokens", () => {
    const emailA = "cli.member@example.com";
    const emailB = "unified.member@example.com";
    const hexBlob = `go-keyring-encoded:${Buffer.from(makeCredJson(emailA), "utf8").toString("hex")}`;
    const meta = extractAccountCredentialMeta(hexBlob);
    assert.equal(meta.email, emailA);
    assert.equal(meta.profileKey, deriveLocalProfileKey(emailA));
    assert.equal(meta.emailConflict, false);

    // 1. InMemory vault: prefers unified, falls back to legacy, honors preferredProfileKey
    const memVault = new InMemoryAccountCredentialVault();
    memVault.seedTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET, hexBlob);
    const legacyOnly = readCliSystemCredentialReadOnly({ vault: memVault });
    assert.equal(legacyOnly.ok, true);
    assert.equal(legacyOnly.exists, true);
    assert.equal(legacyOnly.target, ACTIVE_ANTIGRAVITY_CRED_TARGET);
    assert.equal(legacyOnly.email, emailA);
    assert.equal(legacyOnly.profileKey, deriveLocalProfileKey(emailA));
    assert.equal(JSON.stringify(legacyOnly).includes("1//refresh-secret-sample"), false);

    memVault.seedTarget(
      ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET,
      `go-keyring-base64:${Buffer.from(makeCredJson(emailB), "utf8").toString("base64")}`,
    );
    const unifiedPreferred = readCliSystemCredentialReadOnly({ vault: memVault });
    assert.equal(unifiedPreferred.ok, true);
    assert.equal(unifiedPreferred.target, ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET);
    assert.equal(unifiedPreferred.email, emailB);

    const preferA = readCliSystemCredentialReadOnly({
      vault: memVault,
      preferredProfileKey: deriveLocalProfileKey(emailA),
    });
    assert.equal(preferA.target, ACTIVE_ANTIGRAVITY_CRED_TARGET);
    assert.equal(preferA.email, emailA);

    // 2. Mock Windows CredMan read-only fallback
    const winRes = readCliSystemCredentialReadOnly({
      platform: "win32",
      env: { SystemRoot: "C:\\Windows" },
      runSpawn: (() =>
        fakeSpawnResult({
          status: 0,
          stdout: JSON.stringify({
            ok: true,
            items: {
              [ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET]: { ok: true, exists: false, dataB64: "" },
              [ACTIVE_ANTIGRAVITY_CRED_TARGET]: {
                ok: true,
                exists: true,
                dataB64: Buffer.from(makeCredJson(emailA), "utf8").toString("base64"),
              },
            },
          }),
        })) as unknown as typeof spawnSync,
    });
    assert.equal(winRes.ok, true);
    assert.equal(winRes.exists, true);
    assert.equal(winRes.backend, "win32-credman");
    assert.equal(winRes.target, ACTIVE_ANTIGRAVITY_CRED_TARGET);
    assert.equal(winRes.email, emailA);

    // 3. Mock Linux Secret Service read-only fallback
    const linuxRes = readCliSystemCredentialReadOnly({
      platform: "linux",
      env: { DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus" },
      runSpawn: ((cmd: string, args?: readonly string[]) => {
        if (cmd === "secret-tool" && args?.[0] === "--version") {
          return fakeSpawnResult({ status: 0, stdout: "secret-tool 0.21" });
        }
        if (cmd === "secret-tool" && args?.[0] === "lookup") {
          if (args.includes("antigravity-unified")) {
            return fakeSpawnResult({ status: 1, stdout: "", stderr: "" });
          }
          if (args.includes("antigravity")) {
            return fakeSpawnResult({ status: 0, stdout: hexBlob, stderr: "" });
          }
        }
        return fakeSpawnResult({ status: 1, stdout: "", stderr: "unexpected" });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(linuxRes.ok, true);
    assert.equal(linuxRes.exists, true);
    assert.equal(linuxRes.backend, "linux-secret-service");
    assert.equal(linuxRes.email, emailA);
  });

  it("degrades gracefully on locked macOS keychain (-25308/-25293), headless Linux, and missing secret-tool", () => {
    // 1. Locked macOS keychain (-25308) -> returns keychain_locked cleanly without invoking osascript JXA!
    let invokedOsascript = false;
    const lockedMac = readCliSystemCredentialReadOnly({
      platform: "darwin",
      env: {},
      locale: "en",
      runSpawn: ((cmd: string) => {
        if (cmd === "/usr/bin/osascript") {
          invokedOsascript = true;
        }
        return fakeSpawnResult({
          status: 36,
          stderr: "security: SecKeychainSearchCopyNext: User interaction is not allowed. (-25308)",
        });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(lockedMac.ok, false);
    assert.equal(lockedMac.unavailable, true);
    assert.equal(lockedMac.backend, "darwin-keychain");
    assert.equal(lockedMac.degradedReason, "keychain_locked");
    assert.equal(invokedOsascript, false);
    assert.ok(lockedMac.guidance?.includes("-25308"));

    // 2. Headless Linux / Remote-SSH (no DISPLAY, WAYLAND_DISPLAY, or DBUS_SESSION_BUS_ADDRESS)
    const headlessLinux = readCliSystemCredentialReadOnly({
      platform: "linux",
      env: { SSH_CONNECTION: "10.0.0.1 12345 10.0.0.2 22" },
    });
    assert.equal(headlessLinux.ok, false);
    assert.equal(headlessLinux.unavailable, true);
    assert.equal(headlessLinux.backend, "unsupported");
    assert.equal(headlessLinux.degradedReason, "linux_headless_no_keyring");

    // 3. Linux with DISPLAY set but secret-tool missing (ENOENT)
    const noSecretTool = readCliSystemCredentialReadOnly({
      platform: "linux",
      env: { DISPLAY: ":0" },
      runSpawn: (() => {
        const err = new Error("spawn secret-tool ENOENT") as NodeJS.ErrnoException;
        err.code = "ENOENT";
        return fakeSpawnResult({ status: null as unknown as number, error: err });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(noSecretTool.ok, false);
    assert.equal(noSecretTool.unavailable, true);
    assert.equal(noSecretTool.degradedReason, "linux_secret_tool_missing");

    // 4. Empty signed-out keyring returns ok:true, exists:false
    const emptyVault = new InMemoryAccountCredentialVault();
    const signedOut = readCliSystemCredentialReadOnly({ vault: emptyVault });
    assert.equal(signedOut.ok, true);
    assert.equal(signedOut.exists, false);
    assert.equal(signedOut.unavailable, false);
  });
});

describe("v0.8.2 W8 — Cross-OS Installer Syntax, LF Hygiene & LAN-HTTP CLI", () => {
  it("parses install.ps1 and scripts/install-from-release.ps1 with 0 PowerShell AST errors", (t) => {
    if (process.platform !== "win32") {
      t.skip("PowerShell AST parser validation runs on Windows");
      return;
    }
    const psExe = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    for (const rel of ["install.ps1", path.join("scripts", "install-from-release.ps1")]) {
      const fullPath = path.join(REPO_ROOT, rel);
      const res = spawnSync(
        psExe,
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `$t=$null;$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($env:AGY_PARSE_FILE,[ref]$t,[ref]$e);if($e.Count -gt 0){$e|%{$_.Message};exit 1};Write-Output "OK:$($e.Count)"`,
        ],
        {
          encoding: "utf8",
          windowsHide: true,
          env: { ...process.env, AGY_PARSE_FILE: fullPath },
        },
      );
      assert.equal(
        res.status,
        0,
        `PowerShell parser reported errors in ${rel}:\n${res.stdout}\n${res.stderr}`,
      );
      assert.ok(res.stdout.includes("OK:0"));
    }
  });

  it("keeps scripts/install.sh LF-only and passes bash -n syntax check", (t) => {
    const installShPath = path.join(REPO_ROOT, "scripts", "install.sh");
    const rawBytes = fs.readFileSync(installShPath);
    assert.equal(
      rawBytes.includes(0x0d),
      false,
      "scripts/install.sh must use LF line endings only (no CR bytes)",
    );

    const bashCandidates =
      process.platform === "win32"
        ? [
            path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe"),
            "bash",
          ]
        : ["bash"];
    const bashExe = bashCandidates.find((cand) =>
      cand === "bash" ? true : fs.existsSync(cand),
    );
    if (!bashExe) {
      t.skip("bash executable unavailable");
      return;
    }
    const res = spawnSync(bashExe, ["-n", installShPath], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (res.error && (res.error as NodeJS.ErrnoException).code === "ENOENT") {
      t.skip("bash executable not on PATH");
      return;
    }
    assert.equal(res.status, 0, `bash -n scripts/install.sh failed:\n${res.stderr}`);
  });

  it("runs scripts/lan-http.mjs allow-insecure and revoke cleanly across OS paths", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-lan-cli-"));
    try {
      const familyId = "11111111-2222-4333-8444-555555555555";
      const origin = "http://192.168.50.12:8787";
      const scriptPath = path.join(REPO_ROOT, "scripts", "lan-http.mjs");
      const env = { ...process.env, AGY_FC_DATA_DIR_OVERRIDE: tmpDir };

      // Public HTTP origin rejected
      const badRes = spawnSync(
        process.execPath,
        [scriptPath, "allow-insecure", familyId, "http://example.com:8787"],
        { encoding: "utf8", env, windowsHide: true },
      );
      assert.notEqual(badRes.status, 0);

      // Canonical RFC1918 origin succeeds
      const allowRes = spawnSync(
        process.execPath,
        [scriptPath, "allow-insecure", familyId, origin],
        { encoding: "utf8", env, windowsHide: true },
      );
      assert.equal(allowRes.status, 0, allowRes.stderr);
      const pinFile = path.join(tmpDir, "lan-http", `${familyId}.origin`);
      assert.equal(fs.readFileSync(pinFile, "utf8").trim(), origin);

      // Revoke removes permission file cleanly
      const revokeRes = spawnSync(
        process.execPath,
        [scriptPath, "revoke", familyId],
        { encoding: "utf8", env, windowsHide: true },
      );
      assert.equal(revokeRes.status, 0, revokeRes.stderr);
      assert.equal(fs.existsSync(pinFile), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("install.ps1 best-effort removes stale empty .agy-stage-* dirs while preserving non-empty ones and DataDir", (t) => {
    if (process.platform !== "win32") {
      t.skip("Windows PowerShell installer cleanup test runs on Windows");
      return;
    }
    const psExe = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-stage-clean-"));
    try {
      const srcDir = path.join(tmpRoot, "src");
      const pluginsDir = path.join(tmpRoot, "config", "plugins");
      const targetDir = path.join(pluginsDir, "agy-family-control");
      const dataDir = path.join(tmpRoot, "state");

      // Minimal valid bundle fixture (with synthetic plugin.json + required static/dist files)
      const writeRel = (rel: string, content = "{}") => {
        const full = path.join(srcDir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, "utf8");
      };
      writeRel("plugin.json", JSON.stringify({ name: "agy-family-control", version: "0.8.1" }));
      writeRel("hooks.json", "{}");
      writeRel("mcp_config.json", "{}");
      writeRel("uninstall.ps1", "# stub\n");
      writeRel("integrity-manifest.json", "{}");
      writeRel("LICENSE", "MIT\n");
      writeRel("PRIVACY.md", "# Privacy\n");
      writeRel("README.md", "# Readme\n");
      writeRel(path.join("assets", "logo.svg"), "<svg/>");
      writeRel(path.join("rules", "AGENTS.md"), "# Rules\n");
      writeRel(path.join("skills", "family-control", "SKILL.md"), "# Skill\n");
      for (const f of [
        "sidecar.json",
        "main.mjs",
        "composer-hud-bridge.mjs",
        "composer-hud-client.js",
        "relaunch-antigravity.cmd",
        "win32-toast.mjs",
        "win32-vote-popup.mjs",
      ]) {
        writeRel(path.join("sidecars", "monitor", f), "// stub\n");
      }
      for (const f of [
        path.join("dist", "hooks", "hook-runner.mjs"),
        path.join("dist", "hooks", "sync-detached.mjs"),
        path.join("dist", "mcp-app", "server.mjs"),
        path.join("dist", "mcp-app", "app.html"),
        path.join("dist", "cli", "agy-family-control.mjs"),
      ]) {
        writeRel(f, "// stub\n");
      }

      // Plant stale empty .agy-stage-* (both in config/ and config/plugins/) plus one non-empty .agy-stage-* with a file
      const staleEmptyInConfig = path.join(tmpRoot, "config", ".agy-stage-old-empty");
      const staleSubdirsOnly = path.join(pluginsDir, ".agy-stage-old-subdirs");
      const staleNonEmpty = path.join(tmpRoot, "config", ".agy-stage-has-file");
      fs.mkdirSync(staleEmptyInConfig, { recursive: true });
      fs.mkdirSync(path.join(staleSubdirsOnly, "dist", "hooks"), { recursive: true });
      fs.mkdirSync(staleNonEmpty, { recursive: true });
      fs.writeFileSync(path.join(staleNonEmpty, "keep.txt"), "keep", "utf8");
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(path.join(dataDir, "config.json"), '{"keep":true}', "utf8");

      const installRes = spawnSync(
        psExe,
        [
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          path.join(REPO_ROOT, "install.ps1"),
          "-SourceDir",
          srcDir,
          "-TargetDir",
          targetDir,
          "-DataDir",
          dataDir,
          "-SkipHotReload",
        ],
        {
          encoding: "utf8",
          windowsHide: true,
          // Hide agy.exe so strict CLI validation doesn't fail on minimal synthetic stub files
          env: { ...process.env, LOCALAPPDATA: path.join(tmpRoot, "empty-localappdata"), PATH: path.dirname(process.execPath) },
        },
      );
      assert.equal(
        installRes.status,
        0,
        `install.ps1 failed:\n${installRes.stdout}\n${installRes.stderr}`,
      );
      assert.equal(fs.existsSync(staleEmptyInConfig), false, "Empty .agy-stage-* in config/ must be cleaned");
      assert.equal(fs.existsSync(staleSubdirsOnly), false, "Empty-subdirs-only .agy-stage-* in plugins/ must be cleaned");
      assert.equal(fs.existsSync(staleNonEmpty), true, "Non-empty .agy-stage-* containing files must be preserved");
      assert.equal(fs.readFileSync(path.join(dataDir, "config.json"), "utf8"), '{"keep":true}');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
