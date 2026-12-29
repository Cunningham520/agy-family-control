import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate/browser";
import {
  atomicWriteFileSync, callConnectJsonRpc, cleanupStaleUpgradeTempDirs, clearUpdateTransactionStateSync,
  discoverLocalLanguageServer, evaluateIncompleteUpdate, fetchReleaseResource, ProxyAuthenticationError,
  inspectActiveConversationsAndSwarmTree, isLoopbackHost, readUpdateTransactionStateSync,
  verifyPluginIntegrity, writeUpdateTransactionStateSync,
} from "@agy-family-control/core";
import { APP_VERSION } from "./types.ts";

const releases = "https://github.com/Cunningham520/agy-family-control/releases";
const archive = "agy-family-control-win-x64.zip";
const stable = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/;
const SIX_HOURS = 6 * 3600_000;
const MB = 1024 * 1024;
export type UpdatePhase = "idle" | "current" | "available" | "checking" | "downloading" |
  "waiting" | "installing" | "installed" | "reload_pending" | "failed";
export interface UpdateState {
  phase: UpdatePhase;
  version?: string;
  reason?: "network" | "proxy" | "integrity" | "install" | "incomplete" | "location" | "busy";
}
interface Build { generatedAtMs: number; clientBuildHash: string }
function buildOf(value: Partial<Build> | undefined): Build | undefined {
  const {generatedAtMs, clientBuildHash} = value ?? {};
  if (typeof generatedAtMs === "number" && Number.isSafeInteger(generatedAtMs) && generatedAtMs > 0 &&
      typeof clientBuildHash === "string" && /^[a-f0-9]{64}$/.test(clientBuildHash))
    return {generatedAtMs, clientBuildHash};
}
function localBuild(root: string) {
  const m = readJson(path.join(root,"integrity-manifest.json"));
  return m.version === APP_VERSION ? buildOf(m) : undefined;
}
function laterBuild(next?: Build, current?: Build): next is Build {
  return !!next && !!current && next.generatedAtMs > current.generatedAtMs && next.clientBuildHash !== current.clientBuildHash;
}
export function releaseBuild(checks: string) {
  const lines = checks.split(/\r?\n/).filter(line => line.startsWith("# agy-build "));
  if (lines.length !== 1) return;
  const [, , time, hash, ...extra] = lines[0].trim().split(/\s+/);
  if (!extra.length && /^\d+$/.test(time)) return buildOf({generatedAtMs:Number(time),clientBuildHash:hash});
}
async function latestBuild(version: string, proxyUrl?: string) {
  return releaseBuild((await asset(version, "SHA256SUMS.txt", 16384, proxyUrl)).toString("utf8"));
}
interface Cache { build?: Build; checked: number; version?: string; notified?: string; retryAfter?: number; hintChecked?: number }
export function compareStableVersions(a: unknown, b: unknown): -1 | 0 | 1 | null {
  if (typeof a !== "string" || typeof b !== "string") return null;
  if (!stable.test(a) || !stable.test(b)) return null;
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}
export function newer(candidate: string, current: string) {
  return compareStableVersions(candidate, current) === 1;
}
const request = (targetUrl: string, ms: number, maxBytes: number, proxyUrl?: string) =>
  fetchReleaseResource({ targetUrl, signal: AbortSignal.timeout(ms), maxBytes, proxyUrl });

// GitHub's public latest redirect excludes drafts and prereleases and does not consume API quota.
export async function latestVersion(proxyUrl?: string) {
  const r = await request(releases + "/latest", 15000, 16384, proxyUrl);
  await r.body?.cancel();
  const location = r.headers.get("location") ?? "";
  const prefix = releases + "/tag/v";
  const version = location.slice(prefix.length);
  if (![301,302,307,308].includes(r.status) || !location.startsWith(prefix) || !stable.test(version))
    throw Error("Invalid release");
  return version;
}

async function asset(version: string, name: string, limit: number, proxyUrl?: string) {
  if (!stable.test(version)) throw Error("Invalid tag");
  let r = await request(releases + "/download/v" + version + "/" + name, 15000, limit, proxyUrl);
  if ([301,302,307,308].includes(r.status)) {
    await r.body?.cancel();
    const url = new URL(r.headers.get("location") ?? "");
    if (url.origin !== "https://release-assets.githubusercontent.com" || url.username || url.password)
      throw Error("Unexpected redirect");
    r = await request(url.href, 60000, limit, proxyUrl);
  }
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit) {
    await r.body?.cancel();
    throw Error("Invalid asset");
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    if ((size += chunk.byteLength) > limit) { await reader.cancel(); throw Error("Size limit"); }
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export async function downloadRelease(version: string, proxyUrl?: string) {
  const checks = await asset(version, "SHA256SUMS.txt", 16384, proxyUrl);
  const bytes = await asset(version, archive, 24 * MB, proxyUrl);
  return { checks: checks.toString("utf8"), bytes };
}

export async function prepareRelease(dir: string, version: string, checks: string, bytes: Buffer) {
  const entries = checks.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/)).filter(x => x[1] === archive);
  if (entries.length !== 1 || createHash("sha256").update(bytes).digest("hex") !== entries[0][0])
    throw Error("SHA-256 mismatch");
  let total = 0;
  const paths = new Set<string>();
  const files = unzipSync(bytes, { filter(file) {
    const rel = file.name.replaceAll("\\", "/").replace(/\/$/, "");
    if ((total += file.originalSize) > 80 * MB || paths.size >= 1500 || paths.has(rel.toLowerCase()) ||
        rel.split("/").some(p => !p || p === "." || p === ".." || /[:\x00-\x1f]|[. ]$/.test(p)))
      throw Error("Invalid archive entry");
    paths.add(rel.toLowerCase());
    return !/[\\/]$/.test(file.name);
  }});
  for (const [name, data] of Object.entries(files)) {
    const dest = path.resolve(dir, name.replaceAll("\\", "/"));
    if (!dest.startsWith(path.resolve(dir) + path.sep)) throw Error("Invalid path");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data, { flag: "wx" });
  }
  const info = JSON.parse(fs.readFileSync(path.join(dir, "plugin.json"), "utf8"));
  const integrity = await verifyPluginIntegrity(dir);
  if (info.name !== "agy-family-control" || info.version !== version || integrity.version !== version ||
      integrity.status !== "verified") throw Error("Invalid build");
}

export async function applyRelease(dir: string, root: string, state: string) {
  const win = process.platform === "win32";
  const pwsh = path.join(process.env.ProgramFiles || "C:\\Program Files","PowerShell","7","pwsh.exe");
  const psExe = win
    ? (fs.existsSync(pwsh) ? pwsh : path.join(process.env.SystemRoot || "C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe"))
    : "/bin/bash";
  const installerArgs = win
    ? ["-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned","-File",path.join(dir,"install.ps1"),"-SourceDir",dir,
       "-TargetDir",root,"-DataDir",state,"-Force","-SkipHotReload"]
    : [path.join(dir,"install.sh"),"--source",dir,"--target",root,"--data-dir",state,"--force"];
  // Ensure the active Node.js runtime directory is visible on PATH for install.ps1 / install.sh
  // even when the desktop host launches MCP with a minimal PATH.
  const nodeDir = path.dirname(process.execPath);
  const pathKey = Object.keys(process.env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  const currentPath = process.env[pathKey] ?? "";
  const hasNodeDir = currentPath
    .split(path.delimiter)
    .some((p) => p && (win ? p.toLowerCase() === nodeDir.toLowerCase() : p === nodeDir));
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...(nodeDir && !hasNodeDir ? { [pathKey]: currentPath ? `${nodeDir}${path.delimiter}${currentPath}` : nodeDir } : {}),
    ...(win && process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
  };
  // Spawn detached so a host-initiated MCP restart when plugin.json changes cannot terminate
  // the installer mid-swap; still await completion and enforce a 180s timeout.
  // On Windows, spawning pwsh.exe / powershell.exe directly with `detached: true` + `windowsHide: true`
  // sets DETACHED_PROCESS (no console), causing PowerShell ConsoleHost.Start to crash or silently
  // exit 0 in ~150ms without running install.ps1 (U30). Trampoline through a detached Node process
  // that invokes PowerShell attached with `windowsHide: true` (CREATE_NO_WINDOW hidden console).
  const spawnExe = win ? process.execPath : psExe;
  const spawnArgs = win
    ? [
        "-e",
        [
          'const { spawnSync } = require("node:child_process");',
          'const r = spawnSync(process.argv[1], process.argv.slice(2), {',
          '  cwd: process.cwd(),',
          '  windowsHide: true,',
          '  timeout: 175000,',
          '  stdio: ["ignore", "ignore", "pipe"],',
          '  encoding: "utf8",',
          '});',
          'try { if (r.stderr) process.stderr.write(r.stderr); } catch {}',
          'if (r.error) { try { process.stderr.write(String(r.error) + "\\n"); } catch {} process.exit(1); }',
          'process.exit(typeof r.status === "number" ? r.status : 1);',
        ].join(" "),
        "--",
        psExe,
        ...installerArgs,
      ]
    : installerArgs;
  await new Promise<void>((resolveApply, rejectApply) => {
    let settled = false;
    let stderrTail = "";
    const child = spawn(spawnExe, spawnArgs, {
      detached: true,
      windowsHide: true,
      cwd: dir,
      env: childEnv,
      stdio: ["ignore", "ignore", "pipe"],
    });
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) rejectApply(err);
      else resolveApply();
    };
    const timer = setTimeout(() => {
      try {
        if (!win && child.pid) process.kill(-child.pid, "SIGTERM");
        else child.kill();
      } catch {}
      finish(new Error("Installer timed out"));
    }, 180_000);
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderrTail = (stderrTail + String(chunk)).slice(-1024);
    });
    child.once("error", (err) => finish(err instanceof Error ? err : new Error(String(err))));
    child.once("close", (code, signal) => {
      if (code === 0 && !signal) finish();
      else finish(new Error(`Installer failed (code=${code ?? "null"}, signal=${signal ?? "none"})${stderrTail.trim() ? `: ${stderrTail.trim()}` : ""}`));
    });
  });
}

export interface SafeToSwitchDeps {
  discover?: typeof discoverLocalLanguageServer;
  inspect?: typeof inspectActiveConversationsAndSwarmTree;
  rpc?: typeof callConnectJsonRpc;
}

export async function safeToSwitch(deps: SafeToSwitchDeps = {}) {
  const discover = deps.discover ?? discoverLocalLanguageServer;
  const inspect = deps.inspect ?? inspectActiveConversationsAndSwarmTree;
  const rpc = deps.rpc ?? callConnectJsonRpc;
  const conn = await discover();
  if (!conn || !isLoopbackHost(new URL(conn.baseUrl).hostname)) return false;
  const activity = await inspect({ conn, lsOptions: { rpcTimeoutMs: 1500 } });
  if (!activity.lsReachable || activity.activeTopConversationIds.length || activity.activeChildConversationIds.length)
    return false;
  try {
    // Discovery's health fallback alone cannot prove that the conversation list was readable.
    const live = await rpc<{conversations?: {state?: {runState?:string}}[]}>({
      conn, servicePath:"/product.v1.ConversationService/ListConversations",
      csrfHeaderName:"x-antigravity-csrf-token", body:{}, timeoutMs:2000,
    });
    const rawConvs = live?.conversations;
    // ProtoJSON omits empty repeated fields.
    if (rawConvs !== undefined && rawConvs !== null && !Array.isArray(rawConvs)) return false;
    const list = rawConvs ?? [];
    return list.every(c => {
      const rs = c?.state?.runState;
      return rs !== "RUN_STATE_RUNNING" && rs !== "RUN_STATE_CANCELLING";
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const errObj = err as { status?: unknown; statusCode?: unknown } | null;
    const status = errObj?.status ?? errObj?.statusCode;
    const isUnsupportedRpc =
      status === 404 ||
      status === 405 ||
      status === 501 ||
      /\b(?:HTTP\s*|status(?:Code)?\s*[:=]?\s*)(?:404|405|501)\b/i.test(msg);
    if (
      activity.lsReachable &&
      activity.activeTopConversationIds.length === 0 &&
      activity.activeChildConversationIds.length === 0 &&
      activity.activePresenceLockFiles.length === 0 &&
      isUnsupportedRpc
    ) {
      return true;
    }
    return false;
  }
}

async function reloadPlugin() {
  const conn = await discoverLocalLanguageServer();
  if (!conn || !isLoopbackHost(new URL(conn.baseUrl).hostname)) throw Error("No local host");
  await callConnectJsonRpc({ conn, servicePath: "/exa.language_server_pb.LanguageServerService/RefreshMcpServers",
    csrfHeaderName: "x-codeium-csrf-token", body: { serverName: "agy-family-control_fc" }, timeoutMs: 3000 });
}

function readJson(file: string) {
  try { return JSON.parse(fs.readFileSync(file,"utf8")) ?? {}; } catch { return {}; }
}

async function notify(root: string, state: string, version: string) {
  const config = readJson(path.join(state,"config.json"));
  const mod = await import(pathToFileURL(path.join(root,"sidecars/monitor/win32-toast.mjs")).href);
  const en = config.locale === "en";
  const result = await mod.showWin32Toast({
    title: (en ? "Family Control update · v" : "家庭配额控制有新版本 · v") + version,
    body: en ? "Open Family Control and select Update. Installation waits for conversations to finish."
      : "打开家庭配额控制，点击「一键更新」。对话结束后自动切换。",
    tag: "release-" + version, quietHours: config.quietHours,
    dndUntilMs: readJson(path.join(state,"sidecar-prefs.json")).dndUntilMs,
  });
  return result.shown === true;
}

const defaults = {
  latestVersion, latestBuild, downloadRelease, prepareRelease, applyRelease, safeToSwitch, reloadPlugin, notify, verifyPluginIntegrity,
  sleep: (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
};

function readManifestFiles(root: string): { version?: string; clientBuildHash?: string; files?: Record<string, string> } | null {
  const m = readJson(path.join(root, "integrity-manifest.json"));
  if (!m || typeof m !== "object" || typeof m.files !== "object" || !m.files || Array.isArray(m.files)) return null;
  const files: Record<string, string> = {};
  for (const [k, v] of Object.entries(m.files as Record<string, unknown>)) {
    if (typeof v === "string" && /^[a-f0-9]{64}$/i.test(v)) {
      files[k] = v.toLowerCase();
    }
  }
  if (Object.keys(files).length === 0) return null;
  const hash = typeof m.clientBuildHash === "string" && /^[a-f0-9]{64}$/i.test(m.clientBuildHash)
    ? m.clientBuildHash.toLowerCase()
    : undefined;
  return {
    version: typeof m.version === "string" ? m.version : undefined,
    clientBuildHash: hash,
    files,
  };
}

const RETRYABLE_FAILURE_REASONS = new Set<NonNullable<UpdateState["reason"]>>(["install", "incomplete", "network", "proxy"]);

export class PluginUpdater {
  private status: UpdateState = { phase: "idle" };
  private readonly cacheFile: string;
  private readonly lock: string;
  private readonly ops: typeof defaults;
  private running = false;
  private autoReloadTried?: string;
  private autoRecoveryTried = false;
  private readonly runningBuild?: Build;
  private pendingBuild?: Build;
  private verifiedBuild?: string;
  private readonly supported: boolean;
  private readonly root: string;
  private readonly state: string;
  constructor(root: string, state: string,
              overrides: Partial<typeof defaults> = {}, installRoot = path.join(os.homedir(),".gemini/config/plugins/agy-family-control")) {
    this.root = root;
    this.runningBuild = localBuild(root);
    this.state = state;
    this.ops = { ...defaults, ...overrides };
    this.cacheFile = path.join(state,"release-check.json");
    this.lock = this.cacheFile + ".lock";
    const rootExists = fs.existsSync(root);
    const bothExist = rootExists && fs.existsSync(installRoot);
    const resolveRealOrAbs = (p: string) => {
      if (!bothExist) return path.resolve(p);
      try { return fs.realpathSync(p); } catch { return path.resolve(p); }
    };
    this.supported =
      path.relative(resolveRealOrAbs(installRoot), resolveRealOrAbs(root)) === "" &&
      rootExists &&
      !fs.lstatSync(root).isSymbolicLink();
  }
  private proxyUrl(): string | undefined {
    const value = readJson(path.join(this.state, "config.json")).proxyUrl;
    return typeof value === "string" ? value : undefined;
  }
  private cache(): Cache {
    const c = readJson(this.cacheFile);
    return { checked: Number(c.checked) || 0, version: typeof c.version === "string" && stable.test(c.version) ? c.version : undefined,
      build: buildOf(c.build), notified: c.notified, retryAfter: Number(c.retryAfter) || 0, hintChecked: Number(c.hintChecked) || 0 };
  }
  private claim() {
    fs.mkdirSync(this.state, {recursive:true});
    let lockStat: fs.Stats | null = null;
    let raw = "";
    try {
      lockStat = fs.statSync(this.lock);
      raw = fs.readFileSync(this.lock, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
    if (lockStat !== null) {
      let pid: unknown;
      let unparseable = false;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          pid = (parsed as { pid?: unknown }).pid;
        } else {
          unparseable = true;
        }
      } catch {
        unparseable = true;
      }
      if (typeof pid === "number" && Number.isSafeInteger(pid) && pid > 0) {
        try { process.kill(pid, 0); return false; }
        catch (e) {
          if ((e as NodeJS.ErrnoException).code === "ESRCH") {
            try { fs.unlinkSync(this.lock); } catch {}
          } else {
            return false;
          }
        }
      } else if (lockStat.size === 0 || Date.now() - lockStat.mtimeMs > 10_000 || unparseable) {
        try { fs.unlinkSync(this.lock); } catch {}
      } else {
        return false;
      }
    }
    try { fs.writeFileSync(this.lock,JSON.stringify({pid:process.pid}),{flag:"wx"}); return true; }
    catch { return false; }
  }
  private async task(fn: () => Promise<void>) {
    if (this.running) return;
    this.running = true;
    let acquired = false;
    try {
      acquired = this.claim();
      if (acquired) await fn();
      else this.status = {phase:"failed",reason:"busy"};
    } catch { this.status = {phase:"failed",reason:"install"}; }
    finally {
      if (acquired) { try { fs.unlinkSync(this.lock); } catch {} }
      this.running = false;
    }
  }
  start() {
    if (!this.supported) return;
    void this.check();
    const timer = setInterval(() => void this.check(), 30 * 60_000);
    timer.unref();
    return () => clearInterval(timer);
  }
  get() { return this.status; }
  private async diskVersion() {
    if (fs.lstatSync(this.root).isSymbolicLink()) throw Error("Invalid location");
    const current = readJson(path.join(this.root,"plugin.json"));
    if (current.name !== "agy-family-control" || !stable.test(current.version)) throw Error("Invalid plugin");
    this.verifiedBuild = undefined;
    const build = localBuild(this.root);
    const revision = current.version === APP_VERSION && laterBuild(build, this.runningBuild);
    const existingTx = readUpdateTransactionStateSync(this.state);
    if (current.version !== APP_VERSION || revision || existingTx) {
      const disk = await this.ops.verifyPluginIntegrity(this.root);
      if (disk.status === "verified" && existingTx) {
        clearUpdateTransactionStateSync(this.state);
      }
      if (current.version !== APP_VERSION || revision) {
        if (disk.status !== "verified" || disk.version !== current.version ||
            (revision ? disk.manifestHash !== build.clientBuildHash : !newer(disk.version, APP_VERSION))) {
          const incomplete = evaluateIncompleteUpdate(this.state, disk, this.root);
          if (incomplete.isIncompleteUpdate && incomplete.targetVersion) {
            throw Object.assign(new Error("Incomplete update"), { incompleteUpdate: incomplete });
          }
          throw Error("Unexpected installed build");
        }
        this.verifiedBuild = disk.manifestHash;
      } else if (disk.status === "mismatch") {
        const incomplete = evaluateIncompleteUpdate(this.state, disk, this.root);
        if (incomplete.isIncompleteUpdate && incomplete.targetVersion) {
          throw Object.assign(new Error("Incomplete update"), { incompleteUpdate: incomplete });
        }
      }
    }
    return current.version as string;
  }
  async check(force = false) {
    if (!this.supported) return this.status = {phase:"failed",reason:"location"};
    if (!force && (this.status.phase === "installed" ||
        (this.status.phase === "reload_pending" && this.autoReloadTried === this.status.version))) return this.status;
    await this.task(async () => {
      // A previous installer may have finished while this MCP process stayed alive.
      if (fs.existsSync(path.join(this.root,"plugin.json"))) {
        try {
          const disk = await this.diskVersion();
          if (this.verifiedBuild) {
            // A manual check must return promptly. A background check can wait for idle.
            if (force) this.status = {phase:"reload_pending",version:disk};
            else await this.reloadWhenIdle(disk);
            return;
          }
        } catch (err) {
          const incomplete = (err as { incompleteUpdate?: ReturnType<typeof evaluateIncompleteUpdate> } | null)?.incompleteUpdate;
          if (incomplete?.isIncompleteUpdate && incomplete.targetVersion) {
            cleanupStaleUpgradeTempDirs(this.root, { forceCleanPluginDirs: true });
            const tx = readUpdateTransactionStateSync(this.state);
            if (tx && tx.status !== "incomplete") {
              writeUpdateTransactionStateSync(this.state, {
                fromVersion: tx.fromVersion,
                fromBuildHash: tx.fromBuildHash,
                fromFiles: tx.fromFiles,
                targetVersion: tx.targetVersion,
                targetBuildHash: tx.targetBuildHash,
                targetFiles: tx.targetFiles,
                startedAtMs: tx.startedAtMs,
                updatedAtMs: Date.now(),
                attempts: tx.attempts,
                status: "incomplete",
                lastErrorCode: tx.lastErrorCode ?? "interrupted",
              });
            }
            const targetVer = incomplete.targetVersion;
            if (!force && !this.autoRecoveryTried && (incomplete.attempts ?? 1) < 3 && newer(targetVer, APP_VERSION)) {
              this.autoRecoveryTried = true;
              await this.executeInstall(targetVer);
              return;
            }
            this.status = { phase: "failed", reason: "incomplete", version: targetVer };
            return;
          }
          this.status = {phase:"failed",reason:"integrity"};
          return;
        }
      }
      const c = this.cache(), now = Date.now();
      // Hints can only shorten the cache interval. The source, stable tag and
      // notification still come exclusively from the pinned GitHub repository.
      const hint = readJson(path.join(this.state, "release-hint.json")).version;
      const hinted = typeof hint === "string" && newer(hint, APP_VERSION) &&
        (!c.version || newer(hint, c.version)) && now - (c.hintChecked ?? 0) >= 15 * 60_000;
      if (force || hinted || !c.version || now - c.checked >= SIX_HOURS || now < c.checked) {
        if (!force && (c.retryAfter ?? 0) > now) return;
        if (hinted) c.hintChecked = now;
        this.status = {phase:"checking"};
        try {
          const version = await this.ops.latestVersion(this.proxyUrl());
          c.build = version === APP_VERSION && this.runningBuild ? await this.ops.latestBuild(version, this.proxyUrl()) : undefined;
          c.version = version;
          c.checked = now;
          c.retryAfter = 0;
        } catch (error) {
          c.retryAfter = now + 30 * 60_000;
          atomicWriteFileSync(this.cacheFile, JSON.stringify(c));
          this.status = {phase:"failed",reason:error instanceof ProxyAuthenticationError ? "proxy" : "network"};
          return;
        }
      }
      const version = c.version;
      this.pendingBuild = version === APP_VERSION && laterBuild(c.build,this.runningBuild) ? c.build : undefined;
      const available = newer(version, APP_VERSION) || !!this.pendingBuild;
      const notice = this.pendingBuild ? version + ":" + this.pendingBuild.clientBuildHash : version;
      if (available && notice !== c.notified && await this.ops.notify(this.root,this.state,version).catch(()=>false))
        c.notified = notice;
      atomicWriteFileSync(this.cacheFile, JSON.stringify(c));
      this.status = {phase:available ? "available" : "current",version};
    });
    return this.status;
  }
  install(version: string) {
    if (this.supported && this.status.phase === "reload_pending" && this.status.version === version) {
      void this.task(() => this.reloadWhenIdle(version));
      return this.status;
    }
    const existingTx = this.supported ? readUpdateTransactionStateSync(this.state) : null;
    const isRetryFromFailed =
      this.status.phase === "failed" &&
      this.status.version === version &&
      Boolean(this.status.reason && RETRYABLE_FAILURE_REASONS.has(this.status.reason));
    const isRecoveryFromTx =
      Boolean(existingTx && existingTx.targetVersion === version && (this.status.phase === "idle" || isRetryFromFailed));
    const canInstallVersion =
      newer(version, APP_VERSION) ||
      (version === APP_VERSION && (Boolean(this.pendingBuild) || isRecoveryFromTx));
    if (
      !this.supported ||
      !canInstallVersion ||
      (!(this.status.phase === "available" && version === this.status.version) &&
        !isRetryFromFailed &&
        !isRecoveryFromTx)
    )
      return this.status;
    void this.task(() => this.executeInstall(version));
    return this.status;
  }
  private async executeInstall(version: string) {
    this.status = { phase:"downloading",version };
    const stage = fs.mkdtempSync(path.join(os.tmpdir(),"agy-fc-update-"));
    let reason: UpdateState["reason"] = "network";
    let transactionWritten = false;
    try {
      const release = await this.ops.downloadRelease(version, this.proxyUrl());
      reason = "integrity";
      await this.ops.prepareRelease(stage,version,release.checks,release.bytes);
      const expected = this.pendingBuild;
      if (version === APP_VERSION) {
        // Revalidate the pinned remote descriptor and the verified archive, never trust the cache alone.
        for (const build of [releaseBuild(release.checks), localBuild(stage)]) {
          if (!expected || !laterBuild(build,this.runningBuild) || build.generatedAtMs !== expected.generatedAtMs ||
              build.clientBuildHash !== expected.clientBuildHash) throw Error("Release changed");
        }
      }
      reason = "install";
      this.status = {phase:"waiting",version};
      await this.waitUntilIdle();
      reason = "integrity";
      let alreadyVerifiedNew = false;
      try {
        const current = await this.diskVersion();
        if (this.verifiedBuild) {
          alreadyVerifiedNew = true;
          clearUpdateTransactionStateSync(this.state);
          await this.reloadWhenIdle(current);
          return;
        }
      } catch (err) {
        const incomplete = (err as { incompleteUpdate?: ReturnType<typeof evaluateIncompleteUpdate> } | null)?.incompleteUpdate;
        if (!incomplete?.isIncompleteUpdate) {
          throw err;
        }
        // Proceeding to repair a verified incomplete update on disk.
      }
      if (alreadyVerifiedNew) return;

      const existingTx = readUpdateTransactionStateSync(this.state);
      const fromManifest = readManifestFiles(this.root);
      const targetManifest = readManifestFiles(stage);
      const fromFiles = existingTx?.fromFiles ?? fromManifest?.files ?? null;
      const fromVersion = existingTx?.fromVersion ?? fromManifest?.version ?? APP_VERSION;
      const fromBuildHash = existingTx?.fromBuildHash ?? fromManifest?.clientBuildHash ?? null;
      if (fromFiles && targetManifest?.files && targetManifest.clientBuildHash) {
        const nowMs = Date.now();
        writeUpdateTransactionStateSync(this.state, {
          status: "in_progress",
          fromVersion,
          fromBuildHash,
          fromFiles,
          targetVersion: version,
          targetBuildHash: targetManifest.clientBuildHash,
          targetFiles: targetManifest.files,
          startedAtMs: existingTx?.startedAtMs ?? nowMs,
          updatedAtMs: nowMs,
          attempts: Math.min(99, (existingTx?.attempts ?? 0) + 1),
          lastErrorCode: null,
        });
        transactionWritten = true;
      }

      reason = "install";
      this.status = {phase:"installing",version};
      await this.ops.applyRelease(stage,this.root,this.state);
      reason = "integrity";
      const installedVersion = await this.diskVersion();
      if (installedVersion === APP_VERSION && (!expected || !this.verifiedBuild)) {
        reason = "install";
        throw Error("Installer exited without updating plugin files");
      }
      if (installedVersion !== version || (expected && this.verifiedBuild !== expected.clientBuildHash)) throw Error("Invalid installed version");
      clearUpdateTransactionStateSync(this.state);
      cleanupStaleUpgradeTempDirs(this.root, { forceCleanPluginDirs: true });
      await this.reloadWhenIdle(version);
    } catch (error) {
      cleanupStaleUpgradeTempDirs(this.root, { forceCleanPluginDirs: true });
      if (transactionWritten || readUpdateTransactionStateSync(this.state)) {
        const postDisk = await this.ops.verifyPluginIntegrity(this.root).catch(() => null);
        if (postDisk?.status === "verified" && postDisk.version === APP_VERSION) {
          // Installer rolled back cleanly to the previous verified release — no partial state remains.
          clearUpdateTransactionStateSync(this.state);
          this.status = { phase: "failed", reason: error instanceof ProxyAuthenticationError ? "proxy" : reason, version };
        } else if (evaluateIncompleteUpdate(this.state, postDisk, this.root).isIncompleteUpdate) {
          const tx = readUpdateTransactionStateSync(this.state);
          if (tx) {
            writeUpdateTransactionStateSync(this.state, {
              fromVersion: tx.fromVersion,
              fromBuildHash: tx.fromBuildHash,
              fromFiles: tx.fromFiles,
              targetVersion: tx.targetVersion,
              targetBuildHash: tx.targetBuildHash,
              targetFiles: tx.targetFiles,
              startedAtMs: tx.startedAtMs,
              updatedAtMs: Date.now(),
              attempts: tx.attempts,
              status: "incomplete",
              lastErrorCode: "partial_replace",
            });
          }
          this.status = { phase: "failed", reason: "incomplete", version };
        } else {
          this.status = { phase: "failed", reason: error instanceof ProxyAuthenticationError ? "proxy" : reason, version };
        }
      } else {
        this.status = {phase:"failed",reason:error instanceof ProxyAuthenticationError ? "proxy" : reason,version};
      }
    }
    finally { try { fs.rmSync(stage,{recursive:true,force:true}); } catch {} }
  }
  private async reloadWhenIdle(version: string) {
    this.autoReloadTried = version;
    for (let attempt = 0; attempt < 3; attempt++) {
      this.status = {phase:"waiting",version};
      try { await this.waitUntilIdle(); } catch { break; }
      try {
        if (await this.diskVersion() !== version || !this.verifiedBuild) throw Error("Changed");
      } catch { this.status = {phase:"failed",reason:"integrity"}; return; }
      try {
        await this.ops.reloadPlugin();
        // Keep the existing HUD alive when the host rejects the reload.
        if (this.verifiedBuild && /^[a-f0-9]{64}$/.test(this.verifiedBuild)) {
          try {
            atomicWriteFileSync(path.join(this.state, "sidecar-reload.json"),
              JSON.stringify({ version, build: this.verifiedBuild, at: Date.now() }));
          } catch { /* Desktop plugin manager can still re-enable a stale sidecar. */ }
        }
        this.status = {phase:"installed",version};
        return;
      }
      catch { if (attempt < 2) await this.ops.sleep(2000 * (attempt + 1)); }
    }
    this.status = {phase:"reload_pending",version};
  }
  private async waitUntilIdle() {
    for (let i = 0; i < 720; i++) {
      if (await this.ops.safeToSwitch().catch(()=>false)) {
        await this.ops.sleep(1800);
        if (await this.ops.safeToSwitch().catch(()=>false)) return;
      }
      await this.ops.sleep(15000);
    }
    throw Error("Idle timeout");
  }
}
