import fs from "node:fs";
import path from "node:path";
import { CORE_CLIENT_VERSION } from "./integrity.ts";
import { discoverLocalLanguageServer, missingRemoteLsAuth, remoteLsAuthHint, type LsClientOptions } from "./ls-client.ts";
import { approvedLanOrigin } from "./lan-http.ts";
import { resolveOutboundProxyUrl, validateOutboundTargetUrl } from "./outbound-auditor.ts";
import { getGlobalLsSchemaHealth } from "./protobuf-lite.ts";
import { parseSafetyClassifierLogs } from "./safety-logs.ts";
import {
  assertZeroForbiddenOutboundData,
  LocalConfigSchema,
  QuotaStateSnapshotSchema,
  type LocalConfig,
  type QuotaStateSnapshot,
  type UiLocale,
} from "./schemas.ts";

export type HealthCheckStatus = "ok" | "warning" | "error" | "skipped";

export interface HealthDoctorCheck {
  readonly id:
    | "node_version"
    | "config_integrity"
    | "ls_connectivity"
    | "protobuf_schema_health"
    | "hooks_activity"
    | "sidecar_alive"
    | "hud_passive_cdp"
    | "proxy_resolution"
    | "cloud_connectivity"
    | "clock_offset"
    | "queue_backlog"
    | "safety_classifier_local";
  readonly status: HealthCheckStatus;
  readonly summary: string;
  readonly detail: string;
  readonly metrics?: Readonly<Record<string, number | boolean | string | null>>;
}

export interface HealthDoctorReport {
  readonly generatedAtMs: number;
  readonly coreVersion: typeof CORE_CLIENT_VERSION;
  readonly platform: string;
  readonly overallStatus: "healthy" | "warning" | "error";
  readonly checks: readonly HealthDoctorCheck[];
  /** Guaranteed Zero-PII, Zero-Path, Zero-Domain, Zero-Token redacted JSON string safe to paste in issues/chat. */
  readonly redactedDiagnosticsJson: string;
}

export interface HealthDoctorOptions {
  readonly pluginDataDir: string;
  readonly locale?: UiLocale;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly localAppDataDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly checkCloudConnectivity?: boolean;
  readonly checkSafetyLogs?: boolean;
  readonly safetyLogPaths?: readonly string[];
  readonly allowLocalhostHttp?: boolean;
  readonly nodeVersionOverride?: string;
  readonly nowMs?: number;
}

function parseNodeSemver(raw: string): { major: number; minor: number; patch: number } | null {
  const m = raw.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return {
    major: Number.parseInt(m[1]!, 10),
    minor: Number.parseInt(m[2]!, 10),
    patch: Number.parseInt(m[3]!, 10),
  };
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function safeReadJsonFile(filePath: string): unknown | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  } catch {
    return null;
  }
}

/**
 * Runs a comprehensive Windows-first local health & diagnostics check (`v0.4.0`) and generates a
 * strictly redacted diagnostics JSON bundle verified through `assertZeroForbiddenOutboundData`
 * (zero emails, zero paths, zero private URLs/domains, zero IDs, zero tokens).
 */
export async function runHealthDoctor(
  opts: HealthDoctorOptions,
): Promise<HealthDoctorReport> {
  const nowMs = opts.nowMs ?? Date.now();
  const isEn = opts.locale === "en";
  const env = opts.env ?? process.env;
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  const checks: HealthDoctorCheck[] = [];

  // 1. Node.js version check (>= 22.5.0 for node:sqlite)
  const rawNodeVer = opts.nodeVersionOverride ?? process.versions.node;
  const parsedNode = parseNodeSemver(rawNodeVer);
  const nodeOk =
    parsedNode !== null &&
    (parsedNode.major > 22 || (parsedNode.major === 22 && parsedNode.minor >= 5));
  checks.push({
    id: "node_version",
    status: nodeOk ? "ok" : "error",
    summary: isEn
      ? nodeOk
        ? `Node.js ${rawNodeVer} supported`
        : `Node.js ${rawNodeVer} is below required 22.5.0`
      : nodeOk
        ? `Node.js ${rawNodeVer} 满足要求`
        : `Node.js ${rawNodeVer} 低于最低要求 22.5.0`,
    detail: isEn
      ? "Built-in node:sqlite and WebCrypto require Node.js >= 22.5.0."
      : "内置 node:sqlite 与 WebCrypto 需要 Node.js >= 22.5.0。",
    metrics: {
      nodeMajor: parsedNode?.major ?? 0,
      nodeMinor: parsedNode?.minor ?? 0,
      meetsMinimum: nodeOk,
    },
  });

  // 2. Config integrity & backup salvage status
  const configPath = path.join(opts.pluginDataDir, "config.json");
  const configBakPath = path.join(opts.pluginDataDir, "config.json.bak");
  const hasConfig = fs.existsSync(configPath);
  const hasConfigBak = fs.existsSync(configBakPath);
  let parsedConfig: LocalConfig | null = null;
  let configInvalid = false;

  if (hasConfig) {
    const rawCfg = safeReadJsonFile(configPath);
    const validated = rawCfg ? LocalConfigSchema.safeParse(rawCfg) : null;
    if (validated?.success) {
      parsedConfig = validated.data;
    } else {
      configInvalid = true;
    }
  }

  checks.push({
    id: "config_integrity",
    status: configInvalid
      ? "error"
      : !hasConfig
        ? "warning"
        : parsedConfig?.lastConfigSalvageWarning || hasConfigBak
          ? "warning"
          : "ok",
    summary: configInvalid
      ? isEn
        ? "config.json failed validation"
        : "config.json 校验失败"
      : !hasConfig
        ? isEn
          ? "Not enrolled yet (no local config)"
          : "尚未完成入组配置"
        : parsedConfig?.lastConfigSalvageWarning
          ? isEn
            ? "Config salvaged from corrupted file"
            : "配置文件曾触发损坏抢救"
          : isEn
            ? "Local configuration valid"
            : "本地配置文件完整有效",
    detail: isEn
      ? "Validates local config schema integrity and checks for recovery backups."
      : "检查本地配置结构完整性以及是否存在自动抢救备份。",
    metrics: {
      hasConfig,
      configValid: parsedConfig !== null,
      enrolled: Boolean(parsedConfig?.familyId && parsedConfig?.hubApiBaseUrl),
      hasBackupFile: hasConfigBak,
      reportingPaused: Boolean(parsedConfig?.reportingPaused),
    },
  });

  // Load cached quota-state.json for subsequent checks
  const statePath = path.join(opts.pluginDataDir, "quota-state.json");
  let snapshot: QuotaStateSnapshot | null = null;
  if (fs.existsSync(statePath)) {
    const rawState = safeReadJsonFile(statePath);
    const validatedState = rawState
      ? QuotaStateSnapshotSchema.safeParse(rawState)
      : null;
    if (validatedState?.success) {
      snapshot = validatedState.data;
    }
  }

  // 3. Local Language Server connectivity & latency
  const lsOpts: LsClientOptions = {
    env,
    userHomeDir: opts.userHomeDir,
    appDataDir: opts.appDataDir,
    localAppDataDir: opts.localAppDataDir,
    fetchImpl: fetchFn,
    healthTimeoutMs: 300,
  };
  const lsStartMs = Date.now();
  const lsConn = await discoverLocalLanguageServer(lsOpts);
  const missingAuth = !lsConn && missingRemoteLsAuth(lsOpts);
  const lsLatencyMs = Math.max(0, Date.now() - lsStartMs);
  checks.push({
    id: "ls_connectivity",
    status: lsConn ? "ok" : "warning",
    summary: lsConn
      ? isEn
        ? `Local Language Server online (${lsLatencyMs}ms)`
        : `本地 Language Server 在线（${lsLatencyMs}ms）`
      : missingAuth ? "remote_ls_auth_missing" : isEn
        ? "Local Language Server offline"
        : "未检测到运行中的本地 Language Server",
    detail: missingAuth ? remoteLsAuthHint(isEn) : isEn
      ? "Discovers local Antigravity Language Server via loopback health check."
      : "通过本机回环健康检查探测 Antigravity Language Server 连接状态。",
    metrics: {
      online: lsConn !== null,
      ...(missingAuth ? { reason: "remote_ls_auth_missing" } : {}),
      latencyMs: lsLatencyMs,
      source: lsConn?.source ?? "none",
      hasLsVersion: Boolean(lsConn?.lsVersion),
    },
  });

  // 4. Protobuf / LS schema drift health (`D-10`)
  const liveSchema = getGlobalLsSchemaHealth();
  const effectiveSchema =
    liveSchema.totalDecoded > 0 || liveSchema.unknownTagCount > 0 || liveSchema.fallbackStreak > 0
      ? liveSchema
      : (snapshot?.lsSchemaHealth ?? liveSchema);
  checks.push({
    id: "protobuf_schema_health",
    status:
      effectiveSchema.status === "drift_detected"
        ? "error"
        : effectiveSchema.status === "degraded"
          ? "warning"
          : "ok",
    summary:
      effectiveSchema.status === "ok"
        ? isEn
          ? "Protobuf metadata schema healthy"
          : "Protobuf 元数据解析正常"
        : isEn
          ? `Protobuf schema status: ${effectiveSchema.status}`
          : `检测到元数据协议偏移：${effectiveSchema.status}`,
    detail: isEn
      ? "Monitors unknown wire tags and fallback streaks in local SQLite metadata decoding."
      : "监测本地 SQLite Protobuf 元数据中的未知字段与连续回退次数。",
    metrics: {
      status: effectiveSchema.status,
      unknownTagCount: effectiveSchema.unknownTagCount,
      fallbackStreak: effectiveSchema.fallbackStreak,
      totalDecoded: effectiveSchema.totalDecoded,
    },
  });

  // 5. Hooks & quota snapshot freshness
  const quotaTs = (snapshot?.quotaUpdatedAtMs ?? snapshot?.updatedAtMs) || null;
  const quotaAgeSec =
    quotaTs !== null ? Math.max(0, Math.round((nowMs - quotaTs) / 1000)) : null;
  const hooksStatus: HealthCheckStatus =
    quotaAgeSec === null
      ? "warning"
      : quotaAgeSec <= 900
        ? "ok"
        : "warning";
  checks.push({
    id: "hooks_activity",
    status: hooksStatus,
    summary:
      quotaAgeSec === null
        ? isEn
          ? "No quota snapshot recorded yet"
          : "尚未生成本地配额快照"
        : quotaAgeSec <= 900
          ? isEn
            ? `Quota state fresh (${quotaAgeSec}s ago)`
            : `配额快照活跃（${quotaAgeSec} 秒前更新）`
          : isEn
            ? `Quota state stale (${Math.round(quotaAgeSec / 60)}m ago)`
            : `配额快照较旧（${Math.round(quotaAgeSec / 60)} 分钟前更新）`,
    detail: isEn
      ? "Checks freshness of local quota-state.json written by hooks/sidecar."
      : "检查本地 hooks 或后台服务写入的配额快照新鲜度。",
    metrics: {
      hasSnapshot: snapshot !== null,
      ageSeconds: quotaAgeSec,
      bucketCount: snapshot?.buckets.length ?? 0,
      storageUnverified: Boolean(snapshot?.storageUnverified),
    },
  });

  // 6. Sidecar liveness & 7. Passive CDP HUD optional status (`#16`)
  // Primary source: `sidecar-heartbeat.json` written by `sidecars/monitor/main.mjs`
  // Fallback: legacy `sidecar-status.json` / `hud-status.json`
  const sidecarHeartbeatRaw = safeReadJsonFile(
    path.join(opts.pluginDataDir, "sidecar-heartbeat.json"),
  ) as {
    pid?: number;
    version?: string;
    heartbeatMs?: number;
    heartbeatAtMs?: number;
    updatedAtMs?: number;
    wsConnected?: boolean;
    hudAttached?: boolean;
    activeTargets?: number;
    passiveCdpAttached?: boolean;
    cdpAttached?: boolean;
  } | null;
  const sidecarStatusRaw = safeReadJsonFile(
    path.join(opts.pluginDataDir, "sidecar-status.json"),
  ) as {
    pid?: number;
    heartbeatMs?: number;
    heartbeatAtMs?: number;
    updatedAtMs?: number;
    wsConnected?: boolean;
    hudAttached?: boolean;
    activeTargets?: number;
    passiveCdpAttached?: boolean;
    cdpAttached?: boolean;
  } | null;
  const hudStatusRaw = safeReadJsonFile(
    path.join(opts.pluginDataDir, "hud-status.json"),
  ) as {
    attached?: boolean;
    hudAttached?: boolean;
    activeTargets?: number;
    passiveCdpAttached?: boolean;
    updatedAtMs?: number;
  } | null;

  const primaryPid =
    typeof sidecarHeartbeatRaw?.pid === "number"
      ? sidecarHeartbeatRaw.pid
      : typeof sidecarStatusRaw?.pid === "number"
        ? sidecarStatusRaw.pid
        : null;
  const sidecarPidAlive = primaryPid !== null && isPidAlive(primaryPid);
  const sidecarHbMs =
    typeof sidecarHeartbeatRaw?.heartbeatMs === "number"
      ? sidecarHeartbeatRaw.heartbeatMs
      : typeof sidecarHeartbeatRaw?.heartbeatAtMs === "number"
        ? sidecarHeartbeatRaw.heartbeatAtMs
        : typeof sidecarHeartbeatRaw?.updatedAtMs === "number"
          ? sidecarHeartbeatRaw.updatedAtMs
          : typeof sidecarStatusRaw?.heartbeatMs === "number"
            ? sidecarStatusRaw.heartbeatMs
            : typeof sidecarStatusRaw?.heartbeatAtMs === "number"
              ? sidecarStatusRaw.heartbeatAtMs
              : typeof sidecarStatusRaw?.updatedAtMs === "number"
                ? sidecarStatusRaw.updatedAtMs
                : null;
  const sidecarHbFresh = sidecarHbMs !== null && nowMs - sidecarHbMs <= 120_000;
  const sidecarAlive = sidecarPidAlive || sidecarHbFresh;
  const sidecarSource = sidecarHeartbeatRaw
    ? "sidecar_heartbeat"
    : sidecarStatusRaw
      ? "sidecar_status"
      : "none";

  checks.push({
    id: "sidecar_alive",
    status: sidecarAlive ? "ok" : "warning",
    summary: sidecarAlive
      ? isEn
        ? "Background sidecar active"
        : "后台同步守护进程运行中"
      : isEn
        ? "Background sidecar not detected"
        : "未检测到运行中的后台守护进程",
    detail: isEn
      ? "Checks sidecar-heartbeat.json (primary) and sidecar-status.json (fallback) in plugin data directory."
      : "优先检查插件数据目录中的 sidecar-heartbeat.json（并兼容回退 sidecar-status.json）心跳与进程存活状态。",
    metrics: {
      alive: sidecarAlive,
      source: sidecarSource,
      wsConnected: Boolean(
        sidecarHeartbeatRaw?.wsConnected ?? sidecarStatusRaw?.wsConnected ?? false,
      ),
      heartbeatAgeSeconds:
        sidecarHbMs !== null ? Math.max(0, Math.round((nowMs - sidecarHbMs) / 1000)) : null,
    },
  });

  const passiveCdpAttached = Boolean(
    sidecarHeartbeatRaw?.hudAttached ??
      sidecarHeartbeatRaw?.passiveCdpAttached ??
      sidecarHeartbeatRaw?.cdpAttached ??
      hudStatusRaw?.attached ??
      hudStatusRaw?.hudAttached ??
      hudStatusRaw?.passiveCdpAttached ??
      sidecarStatusRaw?.hudAttached ??
      sidecarStatusRaw?.passiveCdpAttached ??
      sidecarStatusRaw?.cdpAttached ??
      false,
  );
  const rawActiveTargets =
    typeof sidecarHeartbeatRaw?.activeTargets === "number"
      ? sidecarHeartbeatRaw.activeTargets
      : typeof hudStatusRaw?.activeTargets === "number"
        ? hudStatusRaw.activeTargets
        : typeof sidecarStatusRaw?.activeTargets === "number"
          ? sidecarStatusRaw.activeTargets
          : passiveCdpAttached
            ? 1
            : 0;
  const activeTargets = Math.max(0, Math.trunc(rawActiveTargets));

  checks.push({
    id: "hud_passive_cdp",
    status: "ok",
    summary: passiveCdpAttached
      ? isEn
        ? `Optional passive CDP HUD attached (${activeTargets} target${activeTargets === 1 ? "" : "s"})`
        : `可选被动 CDP 悬浮条已挂载（${activeTargets} 个窗口目标）`
      : isEn
        ? "Optional passive CDP HUD not attached (core & MCP UI unaffected)"
        : "可选被动 CDP 悬浮条未挂载（不影响核心护栏与侧边栏）",
    detail: isEn
      ? "Passive CDP HUD is an optional enhancement; official Hooks + MCP App + Web Dashboard always remain primary."
      : "被动 CDP HUD 仅为可选增强层，官方 Hooks、MCP 面板与网页仪表盘始终作为主控面。",
    metrics: {
      optionalEnhancement: true,
      attached: passiveCdpAttached,
      activeTargets,
    },
  });

  // 8. Proxy resolution (never expose private URLs or proxy credentials)
  const hubUrl = parsedConfig?.hubApiBaseUrl ?? null;
  const lanHttpOrigin = approvedLanOrigin(opts.pluginDataDir, parsedConfig?.familyId, hubUrl);
  const resolvedProxy = hubUrl && !lanHttpOrigin
    ? await resolveOutboundProxyUrl({
        targetUrl: hubUrl,
        proxyUrl: parsedConfig?.proxyUrl ?? null,
        env,
        detectSystemProxy: true,
        probeCommonLocalPorts: false,
      })
    : null;
  const proxyActive = Boolean(resolvedProxy || snapshot?.syncHealth?.proxyActive);
  checks.push({
    id: "proxy_resolution",
    status: "ok",
    summary: proxyActive
      ? isEn
        ? "Outbound HTTP/HTTPS proxy active for Hub (LS stays direct)"
        : "云端同步已启用代理（本地 LS 保持直连）"
      : isEn
        ? "Direct connection mode (no proxy configured)"
        : "直连模式（未启用代理）",
    detail: isEn
      ? "External Hub requests respect configured/system proxy while 127.0.0.1 LS RPC always bypasses proxies."
      : "云端同步遵循显式或系统代理配置，127.0.0.1 本地 LS 通信强制直连。",
    metrics: {
      proxyActive,
      explicitProxyConfigured: Boolean(parsedConfig?.proxyUrl),
    },
  });

  // 9. Cloud Hub connectivity check (optional, redacted — zero domain/URL output)
  if (opts.checkCloudConnectivity === false || !hubUrl) {
    checks.push({
      id: "cloud_connectivity",
      status: "skipped",
      summary: isEn
        ? "Cloud connectivity check skipped"
        : "已跳过云端连通性探测",
      detail: isEn
        ? "Skipped because Hub URL is not configured or cloud check was disabled."
        : "尚未配置云端中心地址或已禁用联网探测。",
      metrics: {
        configured: Boolean(hubUrl),
      },
    });
  } else {
    let healthPath = lanHttpOrigin ? "/health" : "/healthz";
    const cloudStart = Date.now();
    let httpStatus: number | null = null;
    let reachable = false;
    try {
      const hubBase = hubUrl.replace(/\/+$/, "");
      const target = hubBase + healthPath;
      validateOutboundTargetUrl(target, { lanHttpOrigin, allowLocalhostHttp: opts.allowLocalhostHttp });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      try {
        let res = await fetchFn(target, {
          method: "GET",
          redirect: "error",
          signal: ctrl.signal,
        });
        // Fallback to `/health` ONLY when an older HTTPS single-origin hub lacks `/healthz` (HTTP 404).
        if (!lanHttpOrigin && res.status === 404) {
          const fallbackTarget = `${hubBase}/health`;
          validateOutboundTargetUrl(fallbackTarget, { allowLocalhostHttp: opts.allowLocalhostHttp });
          const fallbackRes = await fetchFn(fallbackTarget, {
            method: "GET",
            redirect: "error",
            signal: ctrl.signal,
          });
          if (fallbackRes.ok) {
            res = fallbackRes;
            healthPath = "/health";
          }
        }
        httpStatus = res.status;
        reachable = res.ok;
      } finally {
        clearTimeout(timer);
      }
    } catch {
      reachable = false;
    }
    const cloudLatencyMs = Math.max(0, Date.now() - cloudStart);
    checks.push({
      id: "cloud_connectivity",
      status: reachable ? "ok" : "error",
      summary: reachable
        ? isEn
          ? `Family Hub reachable (${cloudLatencyMs}ms)`
          : `家庭云端中心连通正常（${cloudLatencyMs}ms）`
        : isEn
          ? "Family Hub unreachable"
          : "无法连通家庭云端中心",
      detail: isEn
        ? `Performs a lightweight GET ${healthPath} check without disclosing the Hub domain.`
        : `执行轻量 ${healthPath} 连通性检测（诊断输出已自动脱敏隐藏域名）。`,
      metrics: {
        reachable,
        httpStatus,
        healthPath,
        latencyMs: cloudLatencyMs,
      },
    });
  }

  // 10. Clock offset check
  const clockOffsetMs =
    parsedConfig?.clockOffsetMs ?? snapshot?.syncHealth?.clockOffsetMs ?? 0;
  const absClockMs = Math.abs(clockOffsetMs);
  checks.push({
    id: "clock_offset",
    status: absClockMs > 300_000 ? "error" : absClockMs > 60_000 ? "warning" : "ok",
    summary:
      absClockMs <= 60_000
        ? isEn
          ? `System clock aligned (offset ${clockOffsetMs}ms)`
          : `系统时钟偏差正常（${clockOffsetMs}ms）`
        : isEn
          ? `Clock offset detected (${Math.round(clockOffsetMs / 1000)}s)`
          : `检测到系统时钟偏移（${Math.round(clockOffsetMs / 1000)} 秒）`,
    detail: isEn
      ? "Signed Hub requests allow bounded clock skew and auto-calibrate on 401 clock_skew."
      : "签名请求内置时钟校准机制，偏差过大时请校准 Windows 系统时间。",
    metrics: {
      clockOffsetMs,
    },
  });

  // 11. Outbound sync queue backlog & failure streak
  const pendingQueueCount = snapshot?.syncHealth?.pendingQueueCount ?? 0;
  const consecutiveFailures = snapshot?.syncHealth?.consecutiveFailures ?? 0;
  const lastErrorCode = snapshot?.syncHealth?.lastErrorCode ?? null;
  checks.push({
    id: "queue_backlog",
    status:
      consecutiveFailures >= 5 || pendingQueueCount >= 200
        ? "error"
        : consecutiveFailures > 0 || pendingQueueCount >= 50
          ? "warning"
          : "ok",
    summary:
      consecutiveFailures === 0 && pendingQueueCount < 50
        ? isEn
          ? `Sync queue healthy (${pendingQueueCount} pending)`
          : `同步队列畅通（待传 ${pendingQueueCount} 条）`
        : isEn
          ? `Sync backlog: ${pendingQueueCount} pending, ${consecutiveFailures} consecutive failure(s)`
          : `同步积压：待传 ${pendingQueueCount} 条，连续失败 ${consecutiveFailures} 次`,
    detail: isEn
      ? "Tracks local pending telemetry queue depth and consecutive sync errors."
      : "跟踪本地待同步队列深度与连续失败计数。",
    metrics: {
      pendingQueueCount,
      consecutiveFailures,
      lastErrorCode,
    },
  });

  // 12. Optional local safety classifier enum counters
  if (opts.checkSafetyLogs) {
    const safety = parseSafetyClassifierLogs({
      logPaths: opts.safetyLogPaths,
      userHomeDir: opts.userHomeDir,
      appDataDir: opts.appDataDir,
      localAppDataDir: opts.localAppDataDir,
      env,
      nowMs,
    });
    const flagged =
      safety.total429Count > 0 ||
      safety.sirFlashLiteCount > 0 ||
      safety.severeInternalRisksAgyCount > 0;
    checks.push({
      id: "safety_classifier_local",
      status: flagged ? "warning" : "ok",
      summary: flagged
        ? isEn
          ? `Local logs recorded ${safety.total429Count} HTTP 429 and ${safety.sirFlashLiteCount + safety.severeInternalRisksAgyCount} classifier events`
          : `本地日志记录到 ${safety.total429Count} 次 429 与 ${safety.sirFlashLiteCount + safety.severeInternalRisksAgyCount} 次分类器事件`
        : isEn
          ? "No 429 or safety classifier events in scanned local logs"
          : "本地日志未检测到 429 或安全分类器触发事件",
      detail: isEn
        ? "Enum counts only — zero raw log lines or paths are exported."
        : "仅输出枚举计数，绝不包含任何原始日志文本或文件路径。",
      metrics: {
        scannedFilesCount: safety.scannedFilesCount,
        total429Count: safety.total429Count,
        sirFlashLiteCount: safety.sirFlashLiteCount,
        severeInternalRisksAgyCount: safety.severeInternalRisksAgyCount,
        toolSafetyTriggeredCount: safety.toolSafetyTriggeredCount,
        rateLimitedClassifierCount: safety.rateLimitedClassifierCount,
      },
    });
  }

  const hasError = checks.some((c) => c.status === "error");
  const hasWarning = checks.some((c) => c.status === "warning");
  const overallStatus: HealthDoctorReport["overallStatus"] = hasError
    ? "error"
    : hasWarning
      ? "warning"
      : "healthy";

  // Build strictly redacted diagnostics object (verified via assertZeroForbiddenOutboundData!)
  const redactedPayload = {
    schemaVersion: 1,
    coreVersion: CORE_CLIENT_VERSION,
    generatedAtMs: nowMs,
    platform: process.platform,
    overallStatus,
    checks: checks.map((c) => ({
      id: c.id,
      status: c.status,
      metrics: c.metrics ?? {},
    })),
  };

  assertZeroForbiddenOutboundData(redactedPayload, "healthDoctorDiagnostics");

  return {
    generatedAtMs: nowMs,
    coreVersion: CORE_CLIENT_VERSION,
    platform: process.platform,
    overallStatus,
    checks,
    redactedDiagnosticsJson: JSON.stringify(redactedPayload, null, 2),
  };
}
