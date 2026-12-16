import { spawn } from "node:child_process";
import type { webcrypto } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import {
  readAppStorageAccountInfoFastSync,
  resolveAntigravityAppStoragePathFast,
  type AppStorageAccountInfo,
} from "./app-storage-fast.ts";
import {
  computeAccountBlindId,
  sha256Hex,
  zeroizeBytes,
} from "./crypto-e2ee.ts";
import {
  normalizeOfficialQuotaBuckets,
  type RawLsQuotaSummaryLike,
} from "./quota-engine.ts";
import type {
  AiCreditsSnapshot,
  LocalQuotaBucketState,
} from "./schemas.ts";
import { readConversationSummariesIndex } from "./sqlite-calibrator.ts";

export type { AppStorageAccountInfo };

export interface LocalLsConnection {
  readonly baseUrl: string;
  readonly csrfToken: string;
  readonly lsVersion: string | null;
  readonly pid: number | null;
  readonly source: "env" | "daemon_hub" | "remote_handoff";
}

export interface LsClientOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly localAppDataDir?: string;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly healthTimeoutMs?: number;
  readonly rpcTimeoutMs?: number;
}

function resolveAntigravityRootDir(opts?: LsClientOptions): string {
  const home = opts?.userHomeDir ?? os.homedir();
  const configured = (opts?.env ?? process.env).GEMINI_HOME?.trim()?.replace(/^~(?=$|[\\/])/, () => home);
  return path.join(configured && path.isAbsolute(configured) ? configured : path.join(home, ".gemini"), "antigravity");
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function normalizeLsBaseUrl(rawAddr: string): string {
  const trimmed = rawAddr.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function isLoopbackHttpsTarget(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * Loopback-scoped HTTPS transport for Antigravity Language Server self-signed TLS certs (`P2-3`).
 * `rejectUnauthorized: false` is STRICTLY scoped to `127.0.0.1` / `::1` and NEVER touches any remote host.
 */
async function fetchLoopbackSelfSignedHttps(
  url: string,
  init: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<Response> {
  if (!isLoopbackHttpsTarget(url)) {
    throw new Error(`Refusing self-signed TLS on non-loopback URL: ${url}`);
  }
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const port = parsed.port ? Number(parsed.port) : 443;

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    const reqHeaders: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined) {
      reqHeaders["Content-Length"] = String(Buffer.byteLength(init.body, "utf8"));
    }

    const req = https.request(
      {
        host,
        port,
        path: `${parsed.pathname}${parsed.search}`,
        method: init.method,
        headers: reqHeaders,
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.once("end", () => {
          cleanup();
          if (!settled) {
            settled = true;
            const respHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (Array.isArray(v)) {
                respHeaders.set(k, v.join(", "));
              } else if (typeof v === "string") {
                respHeaders.set(k, v);
              }
            }
            const status = res.statusCode ?? 0;
            const buf = Buffer.concat(chunks);
            resolve(
              new Response(status === 204 || status === 304 ? null : buf, {
                status,
                headers: respHeaders,
              }),
            );
          }
        });
        res.once("error", (err) => {
          cleanup();
          finishErr(err);
        });
      },
    );

    const onAbort = () => {
      req.destroy(new Error("Loopback HTTPS request aborted"));
      finishErr(new Error("Loopback HTTPS request aborted"));
    };
    const cleanup = () => {
      init.signal?.removeEventListener("abort", onAbort);
    };

    if (init.signal?.aborted) {
      onAbort();
      return;
    }
    init.signal?.addEventListener("abort", onAbort, { once: true });

    req.once("error", (err) => {
      cleanup();
      finishErr(err);
    });
    if (init.body !== undefined) {
      req.write(init.body);
    }
    req.end();
  });
}

async function dispatchLsHttpRequest(
  url: string,
  init: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
  fetchImpl?: typeof globalThis.fetch,
): Promise<Response> {
  if (!fetchImpl && isLoopbackHttpsTarget(url)) {
    return fetchLoopbackSelfSignedHttps(url, init);
  }
  const fetchFn = fetchImpl ?? globalThis.fetch;
  return fetchFn(url, {...init, redirect:"error"});
}

async function checkHealthz(
  baseUrl: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await dispatchLsHttpRequest(
      `${baseUrl}/healthz`,
      {
        method: "GET",
        signal: ctrl.signal,
      },
      fetchImpl,
    );
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function checkLsGetUserStatusReachable(
  baseUrl: string,
  csrfToken: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await dispatchLsHttpRequest(
      `${baseUrl}/exa.language_server_pb.LanguageServerService/GetUserStatus`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          "x-codeium-csrf-token": csrfToken,
        },
        body: "{}",
        signal: ctrl.signal,
      },
      fetchImpl,
    );
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function checkLsEndpointReachable(
  baseUrl: string,
  csrfToken: string,
  fetchImpl: typeof globalThis.fetch | undefined,
  timeoutMs: number,
): Promise<boolean> {
  if (await checkHealthz(baseUrl, fetchImpl, timeoutMs)) {
    return true;
  }
  return checkLsGetUserStatusReachable(baseUrl, csrfToken, fetchImpl, timeoutMs);
}

/** Only a remote host may substitute an authenticated LS identity for desktop storage. */
export function isRemoteHost(opts?: LsClientOptions, platform = process.platform): boolean {
  const env = opts?.env ?? process.env;
  if (env.SSH_CONNECTION?.trim() || env.SSH_CLIENT?.trim() || env.SSH_TTY?.trim() ||
      /^hub-/i.test(env.ANTIGRAVITY_LS_VERSION?.trim() ?? "")) return true;
  if (platform !== "linux" || env.DISPLAY?.trim() || env.WAYLAND_DISPLAY?.trim()) return false;
  if (env.ANTIGRAVITY_LS_ADDRESS?.trim()) return true;
  const root = path.join(opts?.userHomeDir ?? os.homedir(), ".antigravity-hub-server");
  try {
    return fs.statSync(root).isDirectory();
  } catch {
    return false;
  }
}

export function missingRemoteLsAuth(opts?: LsClientOptions): boolean {
  const env = opts?.env ?? process.env;
  return isRemoteHost(opts) && (!env.ANTIGRAVITY_LS_ADDRESS?.trim() || !env.ANTIGRAVITY_CSRF_TOKEN?.trim());
}

export function remoteLsAuthHint(en: boolean): string {
  return en
    ? "Remote-SSH has no usable authenticated language server connection. Reconnect from the signed-in window and run /fc doctor on the remote host. Identity and quota remain unverified."
    : "Remote-SSH 缺少可用的语言服务连接或认证。请从已登录的窗口重连，在远端运行 /fc doctor。身份与配额尚未核实。";
}

// Optional, short-lived handoff from a trusted launcher. Never search logs or
// process arguments. An explicit but invalid handoff must not select another login.
function remoteLsHandoff(env: NodeJS.ProcessEnv): LocalLsConnection | null | undefined {
  if (process.platform !== "linux" || !process.getuid) return undefined;
  const uid = process.getuid();
  const runtime = env.XDG_RUNTIME_DIR?.trim() || path.join("/run/user", String(uid));
  if (!path.isAbsolute(runtime)) return undefined;
  const dir = path.join(runtime, "agy-family-control");
  const file = path.join(dir, "remote-ls.json");
  let fd: number | undefined;
  try {
    const entry = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!entry) return undefined;
    const parent = fs.lstatSync(dir);
    if (!parent.isDirectory() || parent.uid !== uid || (parent.mode & 0o077) || !entry.isFile()) return null;
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.uid !== uid || (st.mode & 0o077) || st.nlink !== 1 || st.size > 8192) return null;
    const { pid, address, csrfToken, expiresAtMs, lsVersion } = JSON.parse(fs.readFileSync(fd, "utf8"));
    const now = Date.now();
    if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= now || expiresAtMs > now + 3600000 ||
        typeof address !== "string" || typeof csrfToken !== "string" || !/^[!-~]{1,4096}$/.test(csrfToken) ||
        !isPidAlive(pid)) return null;
    const baseUrl = normalizeLsBaseUrl(address);
    if (!validLsEndpoint(baseUrl) || !matchesAdvertisedSession(baseUrl, csrfToken, env)) return null;
    const version = typeof lsVersion === "string" && /^hub-[\w.-]{1,64}$/.test(lsVersion) ? lsVersion : null;
    if (version && env.ANTIGRAVITY_LS_VERSION?.trim() && version !== env.ANTIGRAVITY_LS_VERSION.trim()) return null;
    return { baseUrl, csrfToken, pid, lsVersion: version, source: "remote_handoff" };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function validLsEndpoint(baseUrl: string): boolean {
  const match = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/i.exec(baseUrl);
  return !!match && Number(match[1]) <= 65535;
}

function matchesAdvertisedSession(baseUrl: string, csrfToken: string, env: NodeJS.ProcessEnv): boolean {
  const address = env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const token = env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  const canonical = (url: string) => normalizeLsBaseUrl(url).toLowerCase().replace("//localhost:", "//127.0.0.1:");
  return (!address || canonical(address) === canonical(baseUrl)) && (!token || token === csrfToken);
}

/** Try the advertised session, a private Linux handoff, then authenticated daemon files. */
export async function discoverLocalLanguageServer(
  opts?: LsClientOptions,
): Promise<LocalLsConnection | null> {
  const env = opts?.env ?? process.env;
  const fetchImpl = opts?.fetchImpl;
  const healthTimeoutMs = opts?.healthTimeoutMs ?? 200;

  if (env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN) {
    const baseUrl = normalizeLsBaseUrl(env.ANTIGRAVITY_LS_ADDRESS);
    const csrfToken = env.ANTIGRAVITY_CSRF_TOKEN.trim();
    if (csrfToken && validLsEndpoint(baseUrl) &&
        await checkLsEndpointReachable(baseUrl, csrfToken, fetchImpl, healthTimeoutMs)) {
      return {
        baseUrl,
        csrfToken,
        lsVersion: env.ANTIGRAVITY_LS_VERSION?.trim() ?? null,
        pid: null,
        source: "env",
      };
    }
  }

  if (isRemoteHost(opts)) {
    const handoff = remoteLsHandoff(env);
    if (handoff !== undefined) {
      return handoff && await checkLsGetUserStatusReachable(
        handoff.baseUrl, handoff.csrfToken, fetchImpl, healthTimeoutMs,
      ) ? handoff : null;
    }
  }

  const home = opts?.userHomeDir ?? os.homedir();
  const defaultRoot = path.join(home, ".gemini");
  const roots = new Set([resolveAntigravityRootDir(opts), path.join(defaultRoot, "antigravity"),
    path.join(defaultRoot, "antigravity-ide"), path.join(defaultRoot, "antigravity-remote")]);
  const hubFiles: Array<{fullPath:string; mtimeMs:number}> = [];
  for (const root of roots) {
    const daemonDir = path.join(root, "daemon");
    try {
      for (const file of fs.readdirSync(daemonDir,{withFileTypes:true})) {
        if (!file.isFile() || !/^hub_\d+\.json$/i.test(file.name)) continue;
        const fullPath = path.join(daemonDir, file.name);
        const stat = fs.statSync(fullPath);
        if (stat.size > 65536 || (process.getuid && stat.uid !== process.getuid())) continue;
        hubFiles.push({fullPath,mtimeMs:stat.mtimeMs});
      }
    } catch { /* not every host has each directory */ }
  }
  hubFiles.sort((a,b) => b.mtimeMs-a.mtimeMs);

  for (const hf of hubFiles) {
    try {
      const parsed = JSON.parse(fs.readFileSync(hf.fullPath, "utf8")) as {
        pid?: number;
        httpPort?: number;
        httpsPort?: number;
        lsVersion?: string;
        csrfToken?: string;
      };
      if (
        typeof parsed.pid !== "number" ||
        typeof parsed.csrfToken !== "string" ||
        !parsed.csrfToken
      ) {
        continue;
      }
      if (!isPidAlive(parsed.pid)) {
        continue;
      }
      const candidateUrls: string[] = [];
      if (
        typeof parsed.httpPort === "number" &&
        Number.isInteger(parsed.httpPort) &&
        parsed.httpPort > 0 &&
        parsed.httpPort <= 65535
      ) {
        candidateUrls.push(`http://127.0.0.1:${parsed.httpPort}`);
      }
      if (
        typeof parsed.httpsPort === "number" &&
        Number.isInteger(parsed.httpsPort) &&
        parsed.httpsPort > 0 &&
        parsed.httpsPort <= 65535
      ) {
        candidateUrls.push(`https://127.0.0.1:${parsed.httpsPort}`);
      }
      for (const baseUrl of candidateUrls) {
        // An explicitly advertised Remote-SSH session must never attach to a different login.
        if (!matchesAdvertisedSession(baseUrl, parsed.csrfToken, env)) continue;
        if (
          await checkLsEndpointReachable(
            baseUrl,
            parsed.csrfToken,
            fetchImpl,
            healthTimeoutMs,
          )
        ) {
          return {
            baseUrl,
            csrfToken: parsed.csrfToken,
            lsVersion:
              typeof parsed.lsVersion === "string" ? parsed.lsVersion : null,
            pid: parsed.pid,
            source: "daemon_hub",
          };
        }
      }
    } catch {
      // Try next hub file
    }
  }

  return null;
}

/**
 * Resolves `agy.exe` following exact Windows 11 installation priority (`docs/03` §3.1(1)):
 * 1) `PATH` (`agy.exe`) -> 2) `%LOCALAPPDATA%\agy\bin\agy.exe` -> 3) `%USERPROFILE%\.gemini\antigravity-cli\agy.exe`.
 */
export function resolveAgyCliExecutable(opts?: LsClientOptions): string | null {
  const env = opts?.env ?? process.env;
  const home = opts?.userHomeDir ?? os.homedir();
  const localAppData =
    opts?.localAppDataDir ??
    env.LOCALAPPDATA ??
    path.join(home, "AppData", "Local");
  const binName = process.platform === "win32" ? "agy.exe" : "agy";

  const candidates: string[] = [];
  if (env.PATH) {
    for (const dir of env.PATH.split(path.delimiter)) {
      const trimmed = dir.trim();
      if (trimmed) {
        candidates.push(path.join(trimmed, binName));
      }
    }
  }
  candidates.push(path.join(localAppData, "agy", "bin", binName));
  candidates.push(path.join(home, ".gemini", "antigravity-cli", binName));

  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return cand;
      }
    } catch {
      // Ignore inaccessible PATH entry
    }
  }
  return null;
}

export const AGY_CLI_MAX_OUTPUT_BYTES = 256 * 1024; // 256 KiB cap

/**
 * Secondary offline CLI fallback (`agy.exe usage --json`):
 * Runs with `windowsHide: true`, `shell: false`, `GEMINI_API_KEY` & `GOOGLE_GEMINI_BASE_URL` stripped, and 256 KiB cap.
 */
export async function probeQuotaViaAgyCli(
  opts?: LsClientOptions & { cliExecutableOverride?: string; timeoutMs?: number },
): Promise<LocalQuotaBucketState[] | null> {
  const exe = opts?.cliExecutableOverride ?? resolveAgyCliExecutable(opts);
  if (!exe) {
    return null;
  }

  const sanitizedEnv: NodeJS.ProcessEnv = { ...(opts?.env ?? process.env) };
  delete sanitizedEnv.GEMINI_API_KEY;
  delete sanitizedEnv.GOOGLE_GEMINI_BASE_URL;

  return new Promise((resolve) => {
    const child = spawn(exe, ["usage", "--json"], {
      shell: false,
      windowsHide: true,
      env: sanitizedEnv,
      stdio: ["ignore", "pipe", "ignore"],
    });

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (val: LocalQuotaBucketState[] | null) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(val);
      }
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore
      }
      finish(null);
    }, opts?.timeoutMs ?? 12_000);

    child.stdout?.on("data", (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > AGY_CLI_MAX_OUTPUT_BYTES) {
        try {
          child.kill();
        } catch {
          // Ignore
        }
        finish(null);
        return;
      }
      chunks.push(chunk);
    });

    child.on("error", () => finish(null));
    child.on("close", (code) => {
      if (code !== 0 || settled) {
        finish(null);
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        const parsed = JSON.parse(text) as RawLsQuotaSummaryLike;
        finish(normalizeOfficialQuotaBuckets(parsed));
      } catch {
        finish(null);
      }
    });
  });
}

export async function callConnectJsonRpc<TRes>(params: {
  conn: LocalLsConnection;
  servicePath: string;
  csrfHeaderName: "x-codeium-csrf-token" | "x-antigravity-csrf-token";
  body?: Record<string, unknown>;
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
}): Promise<TRes> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), params.timeoutMs ?? 500);
  try {
    const res = await dispatchLsHttpRequest(
      `${params.conn.baseUrl}${params.servicePath}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Connect-Protocol-Version": "1",
          [params.csrfHeaderName]: params.conn.csrfToken,
        },
        body: JSON.stringify(params.body ?? {}),
        signal: ctrl.signal,
      },
      params.fetchImpl,
    );
    if (!res.ok) {
      throw new Error(`Connect RPC ${params.servicePath} returned HTTP ${res.status}`);
    }
    return (await res.json()) as TRes;
  } finally {
    clearTimeout(timer);
  }
}

export async function retrieveUserQuotaSummary(
  conn: LocalLsConnection,
  opts?: LsClientOptions & { nowMs?: number },
): Promise<LocalQuotaBucketState[]> {
  const raw = await callConnectJsonRpc<RawLsQuotaSummaryLike>({
    conn,
    servicePath:
      "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: opts?.fetchImpl,
    timeoutMs: opts?.rpcTimeoutMs ?? 2000,
  });
  return normalizeOfficialQuotaBuckets(raw, opts?.nowMs);
}

export const MAX_AVATAR_DATA_URL_CHARS = 49_152;
const SAFE_AVATAR_DATA_URL_RE =
  /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Strictly validates local base64 `data:image/*` avatars returned by local LS `GetUserStatus`.
 * Rejects `http(s)://`, `svg`, oversized strings, or malformed data URIs so zero external requests can ever occur.
 */
export function sanitizeAvatarDataUrl(raw: unknown): string {
  if (typeof raw !== "string") {
    return "";
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_AVATAR_DATA_URL_CHARS ||
    !SAFE_AVATAR_DATA_URL_RE.test(trimmed)
  ) {
    return "";
  }
  return trimmed;
}

export interface RawUserTierLike {
  readonly id?: string | null;
  readonly name?: string | null;
  readonly description?: string | null;
  readonly multiplier?: number | null;
  readonly upgradeSubscriptionText?: string | null;
  readonly upgradeSubscriptionUri?: string | null;
}

/**
 * Resolves exact subscription tier badge labels (`Ultra 20x`, `Ultra 5x`, `Ultra`, `Pro`, `Plus`, `Team`, `Free`),
 * matching `agy-powertools` `subscriptionIdentity` (`g1-ultra-tier` / `subscribed to the best Google AI plan` vs `ultra-lite` / upgrade prompt).
 */
export function resolveSubscriptionTierLabel(
  tier?: RawUserTierLike | null,
): string {
  if (!tier || typeof tier !== "object") {
    return "";
  }
  const name = typeof tier.name === "string" ? tier.name.trim() : "";
  const id = typeof tier.id === "string" ? tier.id.trim() : "";
  const description =
    typeof tier.description === "string" ? tier.description.trim() : "";
  const values = [name, id, description].filter(Boolean).join(" ");
  if (!values) {
    return "";
  }
  const family = /ultra/i.test(values)
    ? "ultra"
    : /\bpro\b/i.test(values)
      ? "pro"
      : /\bplus\b/i.test(values)
        ? "plus"
        : /\b(?:team|business|enterprise)\b/i.test(values)
          ? "team"
          : /\b(?:free|standard|default)\b/i.test(values)
            ? "free"
            : "unknown";

  if (family === "ultra") {
    const explicitMatch = values.match(
      /(?:\bultra[\s_-]*|\b)(20|5)\s*[x×](?=$|[\W_])/i,
    );
    const explicit =
      tier.multiplier === 20 || tier.multiplier === 5
        ? tier.multiplier
        : Number(explicitMatch?.[1] || 0);
    let multiplier: 20 | 5 | null =
      explicit === 20 || explicit === 5 ? explicit : null;
    if (!multiplier) {
      const upgradeText =
        typeof tier.upgradeSubscriptionText === "string"
          ? tier.upgradeSubscriptionText.trim()
          : "";
      const upgradeUri =
        typeof tier.upgradeSubscriptionUri === "string"
          ? tier.upgradeSubscriptionUri.trim()
          : "";
      if (/\bsubscribed\s+to\s+the\s+best\s+google\s+ai\s+plan\b/i.test(upgradeText)) {
        multiplier = 20;
      } else if (
        /ultra[\s_-]*lite/i.test(values) ||
        /\bupgrade\b[\s\S]*\b(?:higher\s+google\s+ai\s+ultra|highest\s+rate\s+limits)\b/i.test(
          upgradeText,
        ) ||
        Boolean(upgradeUri)
      ) {
        multiplier = 5;
      } else if (/^g1-ultra-tier$/i.test(id)) {
        multiplier = 20;
      }
    }
    return multiplier ? `Ultra ${multiplier}x` : "Ultra";
  }
  if (family === "pro") return "Pro";
  if (family === "plus") return "Plus";
  if (family === "team") return "Team";
  if (family === "free") return "Free";
  return (name || id).slice(0, 64);
}

export interface BlindedUserStatusResult {
  readonly signedIn: boolean;
  /** `HMAC-SHA256(K_blind, email)` when `kBlind` is configured, else local-only `SHA-256` fingerprint. NEVER raw email! */
  readonly accountBlindId: string | null;
  /** Local SHA-256 fingerprint of LS email for `canRecordQuota` cross-checking against `app_storage.json`. */
  readonly localIdentityFingerprint: string | null;
  /** Real SHA-256 fingerprint read from `app_storage.json` (`null` when missing/unreadable, `B-24`). */
  readonly storageConfirmedFingerprint: string | null;
  /** True when `app_storage.json` is missing or lacks `lastLoginUsername` (`B-24`). */
  readonly storageUnverified: boolean;
  readonly isPreRegisteredPersonalBypass: boolean;
  readonly credits: AiCreditsSnapshot;
  readonly modelCount: number;
}

interface RawGetUserStatusResponse {
  userStatus?: {
    name?: string;
    email?: string;
    profilePictureUrl?: string;
    userTier?: {
      id?: string;
      name?: string;
      description?: string;
      upgradeSubscriptionText?: string;
      upgradeSubscriptionUri?: string;
    };
    planStatus?: {
      planInfo?: {
        monthlyPromptCredits?: number;
        monthlyFlowCredits?: number;
      };
      availablePromptCredits?: number;
      availableFlowCredits?: number;
    };
    cascadeModelConfigData?: {
      clientModelConfigs?: unknown[];
    };
  };
}

export function resolveAntigravityAppStoragePath(opts?: LsClientOptions): string {
  return resolveAntigravityAppStoragePathFast({
    env: opts?.env,
    userHomeDir: opts?.userHomeDir,
    appDataDir: opts?.appDataDir,
  });
}

/**
 * Synchronously reads `%APPDATA%\Antigravity\app_storage.json` (`<0.2ms`) and returns ONLY
 * its local SHA-256 fingerprint + `mtimeMs` (immediately zeroing any temporary buffer).
 */
export function readAppStorageAccountInfoSync(
  opts?: LsClientOptions,
): AppStorageAccountInfo {
  return readAppStorageAccountInfoFastSync({
    env: opts?.env,
    userHomeDir: opts?.userHomeDir,
    appDataDir: opts?.appDataDir,
  });
}

/**
 * Reads `%APPDATA%\Antigravity\app_storage.json` (`agy.onboarding.lastLoginUsername` / `jetski.onboarding.lastLoginUsername`)
 * and returns ONLY its local SHA-256 fingerprint (immediately zeroing any temporary buffer).
 */
export async function readAppStorageAccountFingerprint(
  opts?: LsClientOptions,
): Promise<string | null> {
  return readAppStorageAccountInfoSync(opts).localIdentityFingerprint;
}

/**
 * Calls `LanguageServerService/GetUserStatus` (`<15ms`, zero Win32 CredMan token unpacking!),
 * computes `accountBlindId` & `localIdentityFingerprint` in transient memory, zeroes raw `email` buffer immediately,
 * and extracts paid AI Credits (`availablePromptCredits` / `availableFlowCredits`).
 *
 * v0.5.0 L3 anti-bypass invariant: `knownFamilyAccountBlindIds` ALWAYS takes strict precedence over `personalAccountBlindIds`.
 */
export async function getUserStatusAndBlindIdentity(
  conn: LocalLsConnection,
  params?: {
    kBlind?: webcrypto.CryptoKey | null;
    personalAccountBlindIds?: readonly string[];
    knownFamilyAccountBlindIds?: readonly string[];
    lsOptions?: LsClientOptions;
    /** Strictly local-only transient callback (e.g. updating local `account-profiles.json`). Never sent to cloud. */
    onLocalIdentityResolved?: (identity: {
      readonly email: string;
      readonly displayName: string | null;
      readonly avatarDataUrl: string | null;
      readonly planTier: string | null;
    }) => void;
  },
): Promise<BlindedUserStatusResult> {
  const raw = await callConnectJsonRpc<RawGetUserStatusResponse>({
    conn,
    servicePath: "/exa.language_server_pb.LanguageServerService/GetUserStatus",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: params?.lsOptions?.fetchImpl,
    timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 2000,
  });

  const us = raw.userStatus;
  const resolvedPlanTier = resolveSubscriptionTierLabel(us?.userTier ?? null);
  const resolvedAvatarDataUrl = sanitizeAvatarDataUrl(us?.profilePictureUrl);
  // v2.0 strictly records Antigravity quota only — Flow Credits are never collected or displayed
  const credits: AiCreditsSnapshot = {
    userTierId: us?.userTier?.id ?? null,
    userTierName: us?.userTier?.name ?? null,
    availablePromptCredits:
      typeof us?.planStatus?.availablePromptCredits === "number"
        ? us.planStatus.availablePromptCredits
        : null,
    availableFlowCredits: null,
    monthlyPromptCredits:
      typeof us?.planStatus?.planInfo?.monthlyPromptCredits === "number"
        ? us.planStatus.planInfo.monthlyPromptCredits
        : null,
    monthlyFlowCredits: null,
  };

  const modelCount = Array.isArray(
    us?.cascadeModelConfigData?.clientModelConfigs,
  )
    ? us.cascadeModelConfigData.clientModelConfigs.length
    : 0;

  const storageConfirmedFingerprint = await readAppStorageAccountFingerprint(
    params?.lsOptions,
  );

  if (!us?.email || typeof us.email !== "string" || !us.email.includes("@")) {
    return {
      signedIn: false,
      accountBlindId: null,
      localIdentityFingerprint: null,
      storageConfirmedFingerprint,
      storageUnverified: storageConfirmedFingerprint === null,
      isPreRegisteredPersonalBypass: false,
      credits,
      modelCount,
    };
  }

  const fpBuf = Buffer.from(
    `agy-fc-local-fp-v1:${us.email.trim().toLowerCase()}`,
    "utf8",
  );
  let localIdentityFingerprint: string;
  try {
    localIdentityFingerprint = await sha256Hex(new Uint8Array(fpBuf));
  } finally {
    zeroizeBytes(fpBuf);
  }

  const accountBlindId = params?.kBlind
    ? await computeAccountBlindId(params.kBlind, us.email)
    : localIdentityFingerprint;

  const knownFamilySet = new Set(
    (params?.knownFamilyAccountBlindIds ?? []).map((id) => id.toLowerCase()),
  );
  const isKnownFamily =
    knownFamilySet.has(accountBlindId.toLowerCase()) ||
    knownFamilySet.has(localIdentityFingerprint.toLowerCase());
  const personalSet = new Set(
    (params?.personalAccountBlindIds ?? []).map((id) => id.toLowerCase()),
  );
  const isPreRegisteredPersonalBypass =
    !isKnownFamily &&
    (personalSet.has(accountBlindId.toLowerCase()) ||
      personalSet.has(localIdentityFingerprint.toLowerCase()));

  if (params?.onLocalIdentityResolved) {
    try {
      params.onLocalIdentityResolved({
        email: us.email.trim().toLowerCase(),
        displayName:
          typeof us.name === "string" && us.name.trim().length > 0
            ? us.name.trim()
            : null,
        avatarDataUrl: resolvedAvatarDataUrl || null,
        planTier:
          resolvedPlanTier ||
          us.userTier?.name?.trim() ||
          us.userTier?.id?.trim() ||
          null,
      });
    } catch {
      // Non-fatal local identity listener failure
    }
  }

  return {
    signedIn: true,
    accountBlindId,
    localIdentityFingerprint,
    storageConfirmedFingerprint,
    storageUnverified: storageConfirmedFingerprint === null,
    isPreRegisteredPersonalBypass,
    credits,
    modelCount,
  };
}

// ============================================================================
// ConversationService + Swarm/Subagent Full-Tree & Idle Discovery (docs/03 §3.1(2))
// ============================================================================

interface RawConversationItem {
  conversationId?: string;
  id?: string;
  state?: {
    runState?: string;
  };
  metadata?: {
    parentConversationId?: string;
    rootConversationId?: string;
  };
}

interface RawListConversationsResponse {
  conversations?: RawConversationItem[];
}

interface RawGetConversationResponse {
  conversation?: RawConversationItem;
}

export interface SwarmTopologyAndActivitySnapshot {
  readonly lsReachable: boolean;
  readonly activeTopConversationIds: string[];
  readonly activeChildConversationIds: string[];
  readonly activePresenceLockFiles: string[];
  /** Maps any child subagent or Swarm worker `conversationId` -> top-level `rootConversationId`. */
  readonly rootByConversationId: ReadonlyMap<string, string>;
}

function scanSwarmMembersJsonFiles(
  brainDir: string,
  parentMap: Map<string, string>,
): { discoveredChildIds: Set<string>; parentMtimeById: Map<string, number> } {
  const discoveredChildIds = new Set<string>();
  const parentMtimeById = new Map<string, number>();
  if (!fs.existsSync(brainDir)) {
    return { discoveredChildIds, parentMtimeById };
  }

  try {
    // Sort `brain/` directories by `mtimeMs` descending BEFORE inspecting (`B-24`)
    const entries = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter((ent) => ent.isDirectory() && !ent.isSymbolicLink())
      .map((ent) => {
        const dirPath = path.join(brainDir, ent.name);
        let mtimeMs = 0;
        try {
          mtimeMs = fs.statSync(dirPath).mtimeMs;
        } catch {
          mtimeMs = 0;
        }
        return { name: ent.name, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const ent of entries) {
      const rootConvId = ent.name;
      parentMtimeById.set(rootConvId, ent.mtimeMs);
      const membersPath = path.join(
        brainDir,
        rootConvId,
        ".system_generated",
        "swarm",
        "members.json",
      );
      if (!fs.existsSync(membersPath)) {
        continue;
      }
      try {
        const membersStat = fs.statSync(membersPath);
        if (membersStat.mtimeMs > ent.mtimeMs) {
          parentMtimeById.set(rootConvId, membersStat.mtimeMs);
        }
        const parsed = JSON.parse(fs.readFileSync(membersPath, "utf8")) as
          | Array<{ conversationId?: string; sessionId?: string; id?: string }>
          | {
              members?: Array<{
                conversationId?: string;
                sessionId?: string;
                id?: string;
              }>;
            };
        const list = Array.isArray(parsed) ? parsed : (parsed.members ?? []);
        for (const m of list) {
          const childId = m.conversationId ?? m.sessionId ?? m.id;
          if (childId && childId !== rootConvId) {
            parentMap.set(childId, rootConvId);
            discoveredChildIds.add(childId);
          }
        }
      } catch {
        // Ignore malformed members.json
      }
    }
  } catch {
    // Ignore brain scan error
  }

  return { discoveredChildIds, parentMtimeById };
}

function isPresenceLockAlive(lockPath: string, fileName: string): boolean {
  try {
    const stat = fs.statSync(lockPath);
    // v0.5.0: Antigravity leaves 0-byte `<uuid>.lock` files behind after closing conversations.
    // NEVER use a 24h mtime fallback; require an explicit live PID!
    if (stat.size === 0) {
      return false;
    }
    let pid: number | null = null;
    if (stat.size > 0 && stat.size <= 4096) {
      const content = fs.readFileSync(lockPath, "utf8").trim();
      if (/^\d{1,10}$/.test(content)) {
        pid = Number.parseInt(content, 10);
      } else if (content.startsWith("{")) {
        try {
          const obj = JSON.parse(content) as { pid?: unknown };
          if (typeof obj.pid === "number" && Number.isInteger(obj.pid) && obj.pid > 0) {
            pid = obj.pid;
          }
        } catch {
          // Ignore non-JSON lock payload
        }
      }
    }
    if (pid === null) {
      const nameMatch = fileName.match(/(?:^|[_-])(\d{1,10})\.lock$/i);
      if (nameMatch?.[1]) {
        pid = Number.parseInt(nameMatch[1], 10);
      }
    }
    if (pid !== null) {
      return isPidAlive(pid);
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Combines all 3 authoritative signals (`docs/03` §3.1(2)):
 * 1) `ConversationService/ListConversations({})` for top-level conversations;
 * 2) `ListConversations({ parentConversationId })` / `GetConversation` over child IDs from `.system_generated/swarm/members.json`
 *    and lock-free `conversation_summaries.db` (`conversation_parents`, `not_fully_idle`) — because `ListConversations({})` omits agent-spawned children!
 * 3) `%USERPROFILE%\.gemini\antigravity\presence\*.lock` active file locks.
 */
export async function inspectActiveConversationsAndSwarmTree(params?: {
  conn?: LocalLsConnection | null;
  lsOptions?: LsClientOptions;
}): Promise<SwarmTopologyAndActivitySnapshot> {
  const agyRoot = resolveAntigravityRootDir(params?.lsOptions);
  const brainDir = path.join(agyRoot, "brain");
  const presenceDir = path.join(agyRoot, "presence");
  const summariesDbPath = path.join(agyRoot, "conversation_summaries.db");

  const summariesSnap = readConversationSummariesIndex(summariesDbPath);
  const parentMap = new Map<string, string>(
    summariesSnap.parentByConversationId,
  );
  const { discoveredChildIds: swarmChildIds, parentMtimeById } =
    scanSwarmMembersJsonFiles(brainDir, parentMap);

  const activeTopIds = new Set<string>();
  const activeChildIds = new Set<string>();
  const checkedIds = new Set<string>();
  let lsReachable = false;

  const isRunningState = (runState?: string) =>
    runState === "RUN_STATE_RUNNING" || runState === "RUN_STATE_CANCELLING";

  const resolvedConn =
    params?.conn !== undefined
      ? params.conn
      : await discoverLocalLanguageServer(params?.lsOptions);

  if (resolvedConn) {
    try {
      const topRes = await callConnectJsonRpc<RawListConversationsResponse>({
        conn: resolvedConn,
        servicePath: "/product.v1.ConversationService/ListConversations",
        csrfHeaderName: "x-antigravity-csrf-token",
        body: {},
        fetchImpl: params?.lsOptions?.fetchImpl,
        timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 500,
      });
      lsReachable = true;

      const potentialParents = new Set<string>();
      for (const c of topRes.conversations ?? []) {
        const cid = c.conversationId ?? c.id;
        if (!cid) {
          continue;
        }
        checkedIds.add(cid);
        if (c.metadata?.parentConversationId) {
          parentMap.set(cid, c.metadata.parentConversationId);
        }
        if (isRunningState(c.state?.runState)) {
          if (c.metadata?.parentConversationId) {
            activeChildIds.add(cid);
          } else {
            activeTopIds.add(cid);
            potentialParents.add(cid);
          }
        }
      }

      // Also query parentConversationId for parents referenced in swarm/members.json or not_fully_idle
      for (const [, pId] of parentMap.entries()) {
        potentialParents.add(pId);
      }

      // Sort by active status + brain `mtimeMs` descending BEFORE slicing (`B-24`)!
      const parentsToQuery = [...potentialParents]
        .sort((a, b) => {
          const aAct = activeTopIds.has(a) ? 1 : 0;
          const bAct = activeTopIds.has(b) ? 1 : 0;
          if (bAct !== aAct) return bAct - aAct;
          return (parentMtimeById.get(b) ?? 0) - (parentMtimeById.get(a) ?? 0);
        })
        .slice(0, 16);
      for (const parentConversationId of parentsToQuery) {
        try {
          const childRes =
            await callConnectJsonRpc<RawListConversationsResponse>({
              conn: resolvedConn,
              servicePath: "/product.v1.ConversationService/ListConversations",
              csrfHeaderName: "x-antigravity-csrf-token",
              body: { parentConversationId },
              fetchImpl: params?.lsOptions?.fetchImpl,
              timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400,
            });
          for (const child of childRes.conversations ?? []) {
            const childId = child.conversationId ?? child.id;
            if (!childId) {
              continue;
            }
            checkedIds.add(childId);
            parentMap.set(
              childId,
              child.metadata?.parentConversationId ?? parentConversationId,
            );
            if (isRunningState(child.state?.runState)) {
              activeChildIds.add(childId);
            }
          }
        } catch {
          // Ignore if parent has no children or method variant differs
        }
      }

      // Point-check any explicit swarm worker / not_fully_idle child IDs not yet seen (most recent first!)
      const uncheckedCandidates = [
        ...swarmChildIds,
        ...summariesSnap.notFullyIdleConversationIds,
      ]
        .filter((id) => !checkedIds.has(id))
        .sort((a, b) => {
          const aParent = parentMap.get(a) ?? a;
          const bParent = parentMap.get(b) ?? b;
          return (
            (parentMtimeById.get(bParent) ?? 0) -
            (parentMtimeById.get(aParent) ?? 0)
          );
        })
        .slice(0, 16);

      for (const candidateId of uncheckedCandidates) {
        try {
          const single = await callConnectJsonRpc<RawGetConversationResponse>({
            conn: resolvedConn,
            servicePath: "/product.v1.ConversationService/GetConversation",
            csrfHeaderName: "x-antigravity-csrf-token",
            body: { conversationId: candidateId },
            fetchImpl: params?.lsOptions?.fetchImpl,
            timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400,
          });
          const conv = single.conversation;
          if (conv && isRunningState(conv.state?.runState)) {
            if (parentMap.has(candidateId) || conv.metadata?.parentConversationId) {
              activeChildIds.add(candidateId);
            } else {
              activeTopIds.add(candidateId);
            }
          }
        } catch {
          // Fallback to SQLite not_fully_idle flag below
        }
      }
    } catch {
      // v0.5.0: On LS v2.39+, `ConversationService/ListConversations` may return 404/error
      // even when the local Language Server is alive! Verify true LS reachability via `/healthz` or `GetUserStatus`.
      const fetchImpl = params?.lsOptions?.fetchImpl;
      const timeoutMs = params?.lsOptions?.healthTimeoutMs ?? params?.lsOptions?.rpcTimeoutMs ?? 300;
      lsReachable = await checkLsEndpointReachable(
        resolvedConn.baseUrl,
        resolvedConn.csrfToken,
        fetchImpl,
        timeoutMs,
      );
    }
  }

  for (const notIdleId of summariesSnap.notFullyIdleConversationIds) {
    if (!checkedIds.has(notIdleId)) {
      if (parentMap.has(notIdleId)) {
        activeChildIds.add(notIdleId);
      } else {
        activeTopIds.add(notIdleId);
      }
    }
  }

  const activePresenceLockFiles: string[] = [];
  if (fs.existsSync(presenceDir)) {
    try {
      for (const name of fs.readdirSync(presenceDir)) {
        if (name.toLowerCase().endsWith(".lock")) {
          const fullLockPath = path.join(presenceDir, name);
          // Validate `.lock` PID liveness (zero-byte & PID-less lock files NEVER count as active!)
          if (isPresenceLockAlive(fullLockPath, name)) {
            activePresenceLockFiles.push(name);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  // Recompute transitive root map across combined parent edges
  const rootMap = new Map<string, string>();
  for (const childId of parentMap.keys()) {
    let curr = childId;
    const seen = new Set<string>([curr]);
    while (parentMap.has(curr)) {
      const p = parentMap.get(curr)!;
      if (seen.has(p)) {
        break;
      }
      seen.add(p);
      curr = p;
    }
    rootMap.set(childId, curr);
  }

  return {
    lsReachable,
    activeTopConversationIds: [...activeTopIds],
    activeChildConversationIds: [...activeChildIds],
    activePresenceLockFiles,
    rootByConversationId: rootMap,
  };
}
