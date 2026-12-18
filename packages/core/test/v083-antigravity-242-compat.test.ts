import assert from "node:assert/strict";
import type { spawnSync, SpawnSyncReturns } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  ACTIVE_ANTIGRAVITY_CRED_TARGET,
  buildPosixProcessMatchers,
  deriveLocalProfileKey,
  discoverLocalLanguageServer,
  isBypassedByNoProxy,
  parsePosixPsOutput,
  readCliSystemCredentialReadOnly,
  resolveAgyCliExecutable,
  resolveAntigravityExecutable,
  validateRelaunchWorkerJob,
} from "../src/index.ts";

function fakeSpawnResult(
  partial: Partial<SpawnSyncReturns<string | Buffer>>,
): SpawnSyncReturns<string | Buffer> {
  return {
    pid: 4242,
    output: [null, partial.stdout ?? "", partial.stderr ?? ""],
    stdout: partial.stdout ?? "",
    stderr: partial.stderr ?? "",
    status: partial.status ?? 0,
    signal: partial.signal ?? null,
    error: partial.error,
  };
}

function makeCredJson(email: string, refreshToken = "1//refresh-242-fixture"): string {
  const hdr = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const pay = Buffer.from(JSON.stringify({ email, sub: "sub-242" })).toString("base64url");
  return JSON.stringify({
    id_token_email: email,
    id_token: `${hdr}.${pay}.sig_placeholder`,
    refresh_token: refreshToken,
  });
}

describe("v0.8.3 — Antigravity 2.42.0 Linux antigravity-app, Keyring Fallback & Proxy/Loopback Hardening", () => {
  it("discovers Linux 2.42.0 antigravity-app before legacy antigravity across AGENTAPI, execPath, and standard paths", () => {
    // 1. AGENTAPI_EXE in resources/bin/ prefers sibling antigravity-app over antigravity
    const bothPresent = new Set([
      "/opt/Antigravity/antigravity-app",
      "/opt/Antigravity/antigravity",
      "/opt/Antigravity/resources/bin/language_server_linux_x64",
    ]);
    assert.equal(
      resolveAntigravityExecutable({
        platform: "linux",
        env: { ANTIGRAVITY_AGENTAPI_EXE: "/opt/Antigravity/resources/bin/language_server_linux_x64" },
        userHomeDir: "/home/dev",
        execPath: "/usr/bin/node",
        exists: (p) => bothPresent.has(p),
      }),
      "/opt/Antigravity/antigravity-app",
    );

    // 2. AGENTAPI_EXE in 4-level resources/app/bin/ also resolves antigravity-app
    const fourLevel = new Set([
      "/opt/Antigravity-2.42/antigravity-app",
      "/opt/Antigravity-2.42/resources/app/bin/language_server_linux_x64",
    ]);
    assert.equal(
      resolveAntigravityExecutable({
        platform: "linux",
        env: { ANTIGRAVITY_AGENTAPI_EXE: "/opt/Antigravity-2.42/resources/app/bin/language_server_linux_x64" },
        userHomeDir: "/home/dev",
        execPath: "/usr/bin/node",
        exists: (p) => fourLevel.has(p),
      }),
      "/opt/Antigravity-2.42/antigravity-app",
    );

    // 3. Direct execPath matching antigravity-app
    assert.equal(
      resolveAntigravityExecutable({
        platform: "linux",
        env: {},
        userHomeDir: "/home/dev",
        execPath: "/srv/apps/antigravity-app",
        exists: (p) => p === "/srv/apps/antigravity-app",
      }),
      "/srv/apps/antigravity-app",
    );

    // 4. Standard paths prefer /usr/share/antigravity/antigravity-app over legacy /usr/share/antigravity/antigravity
    const sysBoth = new Set([
      "/usr/share/antigravity/antigravity-app",
      "/usr/share/antigravity/antigravity",
    ]);
    assert.equal(
      resolveAntigravityExecutable({
        platform: "linux",
        env: {},
        userHomeDir: "/home/dev",
        execPath: "/usr/bin/node",
        exists: (p) => sysBoth.has(p),
      }),
      "/usr/share/antigravity/antigravity-app",
    );

    // 5. Legacy fallback still works when only antigravity exists
    assert.equal(
      resolveAntigravityExecutable({
        platform: "linux",
        env: {},
        userHomeDir: "/home/dev",
        execPath: "/usr/bin/node",
        exists: (p) => p === "/usr/bin/antigravity",
      }),
      "/usr/bin/antigravity",
    );

    // 6. Windows AGENTAPI_EXE discovery & macOS excluding Helper.app
    assert.equal(
      resolveAntigravityExecutable({
        platform: "win32",
        env: { ANTIGRAVITY_AGENTAPI_EXE: "D:\\Apps\\Antigravity\\resources\\bin\\language_server.exe" },
        userHomeDir: "D:\\FixtureHome",
        execPath: "C:\\Program Files\\nodejs\\node.exe",
        exists: (p) => p === "D:\\Apps\\Antigravity\\Antigravity.exe",
      }),
      "D:\\Apps\\Antigravity\\Antigravity.exe",
    );

    assert.equal(
      resolveAntigravityExecutable({
        platform: "darwin",
        env: {
          ANTIGRAVITY_AGENTAPI_EXE:
            "/Custom/Antigravity.app/Contents/Frameworks/Antigravity Helper.app/Contents/MacOS/helper",
        },
        userHomeDir: "/tmp/fixture-mac-home",
        execPath: "/usr/local/bin/node",
        exists: (p) => p === "/Custom/Antigravity.app" || p.includes("Helper.app"),
      }),
      "/Custom/Antigravity.app",
    );
  });

  it("accepts antigravity-app and versioned AppImage targets in validateRelaunchWorkerJob while rejecting arbitrary binaries", () => {
    const baseJob = {
      format: 1,
      nonce: "12345678-1234-4123-8123-123456789abc",
      requestedAt: 1_700_000_000_000,
      args: ["--remote-debugging-port=0"],
      credentialSwitch: null,
      ackPath: "/tmp/agy-test/relaunch-ack.json",
    };

    for (const allowedTarget of [
      "/usr/share/antigravity/antigravity-app",
      "/opt/Antigravity/antigravity-app",
      "/opt/Antigravity/antigravity",
      "/opt/Antigravity-2.42.0.AppImage",
      "/Applications/Antigravity.app",
      "D:\\FixtureHome\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe",
    ]) {
      const res = validateRelaunchWorkerJob(
        { ...baseJob, target: allowedTarget },
        { nowMs: baseJob.requestedAt + 1000, exists: () => true },
      );
      assert.equal(res.valid, true, `Expected target to be allowed: ${allowedTarget}`);
    }

    for (const disallowedTarget of [
      "/bin/sh",
      "/usr/bin/antigravity-cli",
      "/usr/bin/antigravity-app-evil",
      "/tmp/not-antigravity.AppImage",
      "/usr/bin/python3",
    ]) {
      const res = validateRelaunchWorkerJob(
        { ...baseJob, target: disallowedTarget },
        { nowMs: baseJob.requestedAt + 1000, exists: () => true },
      );
      assert.equal(res.valid, false, `Expected target to be rejected: ${disallowedTarget}`);
      if (!res.valid) {
        assert.equal(res.reason, "disallowed-target");
      }
    }
  });

  it("matches Linux 2.42.0 antigravity-app processes without false-matching CLI/IDE/hub-server/shell wrappers", () => {
    const matchers = buildPosixProcessMatchers("linux", "/usr/bin/antigravity-app");
    const psSample = [
      "1000 50001 /usr/bin/node /home/dev/relaunch-worker",
      "1000 50010 /usr/share/antigravity/antigravity-app --remote-debugging-port=0",
      "1000 50011 /usr/share/antigravity/antigravity-app --type=renderer",
      "1000 50012 /opt/Antigravity-2.42.0.AppImage --no-sandbox",
      "1000 50013 /usr/share/antigravity/resources/bin/language_server_linux_x64 --stdio",
      "1000 50014 /usr/local/bin/antigravity-cli usage --json",
      "1000 50015 /home/dev/.antigravity-hub-server/bin/antigravity-hub-server",
      "1000 50016 /bin/sh -c /usr/share/antigravity/antigravity-app",
    ].join("\n");

    const targetPids = parsePosixPsOutput(psSample, {
      ownPid: 50001,
      ownUid: 1000,
      matcher: matchers.isTargetApp,
    });
    const lsPids = parsePosixPsOutput(psSample, {
      ownPid: 50001,
      ownUid: 1000,
      matcher: matchers.isLanguageServer,
    });
    assert.deepEqual(targetPids, [50010, 50011, 50012]);
    assert.deepEqual(lsPids, [50013]);
  });

  it("falls back to PyGObject Secret raw bytes on Linux secret-tool charset mismatch and keeps D-Bus errors fast-fail", () => {
    const email = "linux.charset@example.com";
    const rawCred = Buffer.from(makeCredJson(email), "utf8");
    const pythonCalls: string[] = [];

    const fallbackOk = readCliSystemCredentialReadOnly({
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
          // Simulate non-UTF-8 / charset decode failure from secret-tool
          return fakeSpawnResult({
            status: 1,
            stdout: "",
            stderr: "secret-tool: cannot convert secret to UTF-8",
          });
        }
        if (cmd === "python3") {
          pythonCalls.push(cmd);
          return fakeSpawnResult({ status: 0, stdout: Buffer.from(rawCred), stderr: "" });
        }
        return fakeSpawnResult({ status: 1, stdout: "", stderr: "unexpected" });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(fallbackOk.ok, true);
    assert.equal(fallbackOk.exists, true);
    assert.equal(fallbackOk.target, ACTIVE_ANTIGRAVITY_CRED_TARGET);
    assert.equal(fallbackOk.email, email);
    assert.equal(fallbackOk.profileKey, deriveLocalProfileKey(email));
    assert.deepEqual(pythonCalls, ["python3"]);

    // D-Bus unavailable must NOT invoke Python fallback
    let pyInvokedOnDbusErr = false;
    const dbusDown = readCliSystemCredentialReadOnly({
      platform: "linux",
      env: { DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus" },
      runSpawn: ((cmd: string, args?: readonly string[]) => {
        if (cmd === "secret-tool" && args?.[0] === "--version") {
          return fakeSpawnResult({ status: 0, stdout: "secret-tool 0.21" });
        }
        if (cmd === "secret-tool" && args?.[0] === "lookup") {
          return fakeSpawnResult({
            status: 1,
            stdout: "",
            stderr: "Cannot autolaunch D-Bus without X11 $DISPLAY",
          });
        }
        if (cmd.includes("python3")) {
          pyInvokedOnDbusErr = true;
        }
        return fakeSpawnResult({ status: 1, stdout: "", stderr: "unexpected" });
      }) as unknown as typeof spawnSync,
    });
    assert.equal(dbusDown.ok, false);
    assert.equal(dbusDown.unavailable, true);
    assert.equal(dbusDown.degradedReason, "secret_service_unavailable");
    assert.equal(pyInvokedOnDbusErr, false);
  });

  it("matches multi-wildcard *. and leading-dot NO_PROXY bypass rules accurately", () => {
    assert.equal(isBypassedByNoProxy("api.example.com", { NO_PROXY: "*.example.*" }), true);
    assert.equal(isBypassedByNoProxy("a.b.example.co.uk", { NO_PROXY: "*.example.*" }), true);
    assert.equal(isBypassedByNoProxy("example.com", { NO_PROXY: "*.example.*" }), false);
    assert.equal(isBypassedByNoProxy("notexample.com", { NO_PROXY: "*.example.*" }), false);

    assert.equal(isBypassedByNoProxy("db.internal-us.corp", { NO_PROXY: "*.internal-*.corp" }), true);
    assert.equal(isBypassedByNoProxy("internal-us.corp", { NO_PROXY: "*.internal-*.corp" }), false);

    assert.equal(isBypassedByNoProxy("example.com", { NO_PROXY: ".example.*" }), true);
    assert.equal(isBypassedByNoProxy("api.example.com", { NO_PROXY: ".example.*" }), true);
    assert.equal(isBypassedByNoProxy("notexample.com", { NO_PROXY: ".example.*" }), false);

    assert.equal(isBypassedByNoProxy("hub.internal.local", { NO_PROXY: "hub.internal.local:443" }), true);
    assert.equal(isBypassedByNoProxy("::1", { NO_PROXY: "[::1]:8080" }), true);
    assert.equal(isBypassedByNoProxy("any.host.test", { NO_PROXY: "*" }), true);
  });

  it("resolves Linux agy CLI inside ANTIGRAVITY_AGENTAPI_EXE app directory", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-cli-linux-"));
    try {
      const appDir = path.join(tmpRoot, "Antigravity");
      const lsPath = path.join(appDir, "resources", "bin", "language_server_linux_x64");
      const agyBin = path.join(appDir, "resources", "app", "bin", "agy");
      fs.mkdirSync(path.dirname(lsPath), { recursive: true });
      fs.mkdirSync(path.dirname(agyBin), { recursive: true });
      fs.writeFileSync(lsPath, "");
      fs.writeFileSync(agyBin, "");
      const posixLs = lsPath.replace(/\\/g, "/");
      // Only assert path-resolution behavior on POSIX where leading '/' matches
      if (posixLs.startsWith("/")) {
        const found = resolveAgyCliExecutable({
          platform: "linux",
          env: { PATH: "", ANTIGRAVITY_AGENTAPI_EXE: posixLs },
          userHomeDir: tmpRoot,
        });
        assert.equal(found, agyBin);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("bypasses leaked env proxies on loopback HTTP LS health checks via direct node:http transport", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("ok");
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("Simulated leaked env proxy intercepting globalThis.fetch");
    }) as typeof globalThis.fetch;
    try {
      const conn = await discoverLocalLanguageServer({
        env: {
          ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${addr.port}`,
          ANTIGRAVITY_CSRF_TOKEN: "csrf-loopback-direct-test",
          NODE_USE_ENV_PROXY: "1",
          HTTP_PROXY: "http://127.0.0.1:1",
        },
        healthTimeoutMs: 1500,
      });
      assert.ok(conn, "Direct loopback HTTP transport must reach local LS even if globalThis.fetch is proxy-hijacked");
      assert.equal(conn.source, "env");
      assert.equal(conn.baseUrl, `http://127.0.0.1:${addr.port}`);
    } finally {
      globalThis.fetch = origFetch;
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});
