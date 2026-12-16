import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  inspectActiveConversationsAndSwarmTree,
  missingRemoteLsAuth,
  remoteLsAuthHint,
  type LocalLsConnection,
  type LsClientOptions,
} from "./ls-client.ts";
import type { ActiveLease, UiLocale } from "./schemas.ts";

export const SWITCH_COOLDOWN_MS = 0; // v0.5.0: Removed 120s cooldown block — Antigravity supports seamless mid-conversation switching

export type SwitchTargetMode = "personal" | "family";
export type SwitchSafetyStatus = "safe" | "blocked" | "unknown";

export interface SwitchSafetyCheckResult {
  readonly status: SwitchSafetyStatus;
  readonly safeToSwitch: boolean;
  readonly tier1Ready: boolean;
  readonly lsReachable: boolean;
  readonly storageUnverified: boolean;
  readonly targetMode: SwitchTargetMode;
  readonly activeLocalConversations: number;
  readonly activeChildConversations: number;
  readonly activePresenceLocks: number;
  readonly peerActiveLeases: number;
  readonly blockers: string[];
  readonly recommendedTier: 1 | 2 | 3;
  readonly steps: string[];
}

/**
 * Windows Account Switch Status Check (v0.5.0):
 * - Antigravity supports seamless mid-conversation account switching, so active local conversations,
 *   Swarm child workers, and `presence/*.lock` files NEVER block switching (`blockers` stays clear!).
 * - Exposes real `lsReachable`, `activeLocalConversations`, `activeChildConversations`, `activePresenceLocks`,
 *   and `peerActiveLeases` (filtering to `heavy_swarm | heavy_goal` excluding `isOwnOtherDevice`).
 */
export async function checkWindowsAccountSwitchSafety(params?: {
  conn?: LocalLsConnection | null;
  lsOptions?: LsClientOptions;
  peerActiveLeases?: readonly ActiveLease[];
  targetMode?: SwitchTargetMode;
  storageUnverified?: boolean;
  needConcurrentDualOpen?: boolean;
  nowMs?: number;
  locale?: UiLocale;
}): Promise<SwitchSafetyCheckResult> {
  const nowMs = params?.nowMs ?? Date.now();
  const isEn = params?.locale === "en";
  const targetMode: SwitchTargetMode = params?.targetMode ?? "family";
  const storageUnverified = Boolean(params?.storageUnverified);
  const activity = await inspectActiveConversationsAndSwarmTree({
    conn: params?.conn,
    lsOptions: params?.lsOptions,
  });

  const activeTop = activity.activeTopConversationIds.length;
  const activeChildren = activity.activeChildConversationIds.length;
  const activeLocks = activity.activePresenceLockFiles.length;
  const activeHeavyPeers = (params?.peerActiveLeases ?? []).filter(
    (l) =>
      l.expiresAtMs > nowMs &&
      !l.isOwnOtherDevice &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"),
  ).length;

  const blockers: string[] = [];
  if (targetMode === "family" && activeHeavyPeers > 0) {
    blockers.push(
      isEn
        ? `${activeHeavyPeers} peer heavy-workload lease(s) (/swarm or /goal) are active in the shared family pool. Switching into the shared family account now risks HTTP 429 contention.`
        : `家庭共享池当前有 ${activeHeavyPeers} 个他人高负载任务租约 (/swarm 或 /goal) 正在运行，此时切入家庭共享号易引发 429 撞车。`,
    );
  }
  if (!activity.lsReachable) {
    blockers.push(
      !params?.conn && missingRemoteLsAuth(params?.lsOptions)
        ? "remote_ls_auth_missing · " + remoteLsAuthHint(isEn)
        : isEn
        ? "Local Antigravity Language Server is offline or unreachable (status: unknown)."
        : "本机 Antigravity Language Server 当前离线或不可达（状态：未知）。",
    );
  }

  const peerBlocked = targetMode === "family" && activeHeavyPeers > 0;
  const status: SwitchSafetyStatus = peerBlocked
    ? "blocked"
    : !activity.lsReachable
      ? "unknown"
      : "safe";
  const safeToSwitch = status === "safe";
  const tier1Ready = !peerBlocked && activity.lsReachable;
  const recommendedTier: 1 | 2 | 3 = params?.needConcurrentDualOpen ? 2 : 1;

  const steps: string[] = isEn
    ? [
        "Antigravity allows seamless mid-conversation account switching without stopping active chats.",
        "Sign out/in via the official top-right account menu; real-time isolation updates automatically.",
      ]
    : [
        "Antigravity 支持在对话进行中随时自由切号，无需等待对话结束。",
        "在右上角官方账户菜单完成切号后，实时隔离监听器将自动切换归属边界。",
      ];

  return {
    status,
    safeToSwitch,
    tier1Ready,
    lsReachable: activity.lsReachable,
    storageUnverified,
    targetMode,
    activeLocalConversations: activeTop,
    activeChildConversations: activeChildren,
    activePresenceLocks: activeLocks,
    peerActiveLeases: activeHeavyPeers,
    blockers,
    recommendedTier,
    steps,
  };
}

export interface Tier3ProcessDrainCheckResult {
  readonly drained: boolean;
  readonly runningTargetProcesses: string[];
  readonly reason: string;
}

const MONITORED_ANTIGRAVITY_IMAGES_RE =
  /^(?:antigravity\.exe|language_server[a-z0-9_.-]*\.exe|agy\.exe)$/i;

export function parseTasklistCsvForAntigravityProcesses(
  csvOutput: string,
): string[] {
  const running: string[] = [];
  for (const rawLine of csvOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('"')) {
      continue;
    }
    const firstQuoteEnd = line.indexOf('"', 1);
    if (firstQuoteEnd <= 1) {
      continue;
    }
    const imageName = line.slice(1, firstQuoteEnd).trim();
    if (MONITORED_ANTIGRAVITY_IMAGES_RE.test(imageName)) {
      running.push(imageName);
    }
  }
  return running;
}

/**
 * Tier 3 Experimental Cold Swap Fail-Closed Process Drain Guard (`docs/01` §2.3 & `docs/02` §2.2):
 * Strictly disabled by default (`experimentalLocalColdVaultSwap: false`).
 * Even when opted in locally, refuses operation if cooldown (`120s`) has not elapsed, if `tasklist.exe` fails,
 * or if ANY `Antigravity.exe` / `language_server*.exe` / `agy.exe` process is alive!
 */
export function verifyTier3ColdSwapEligibility(params: {
  experimentalLocalColdVaultSwap: boolean;
  lastSwitchAtMs: number;
  nowMs?: number;
  tasklistCsvOverride?: string;
  locale?: UiLocale;
}): Tier3ProcessDrainCheckResult {
  const isEn = params.locale === "en";
  if (!params.experimentalLocalColdVaultSwap) {
    return {
      drained: false,
      runningTargetProcesses: [],
      reason: isEn
        ? "Tier 3 experimental local cold swap is disabled by default (use 100% official Tier 1 Sign-Out/In wizard or Tier 2 separate Windows OS user)."
        : "Tier 3 本地冷切实验开关默认严格关闭（请使用 100% 官方安全的 Tier 1 原生重登向导或 Tier 2 独立系统账户）。",
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  if (
    SWITCH_COOLDOWN_MS > 0 &&
    params.lastSwitchAtMs > 0 &&
    nowMs - params.lastSwitchAtMs < SWITCH_COOLDOWN_MS
  ) {
    const waitSec = Math.ceil(
      (SWITCH_COOLDOWN_MS - (nowMs - params.lastSwitchAtMs)) / 1000,
    );
    return {
      drained: false,
      runningTargetProcesses: [],
      reason: isEn
        ? `Within switch cooldown. Please wait ${waitSec}s before retrying.`
        : `处于切号冷却期，请等待 ${waitSec} 秒后再试。`,
    };
  }

  let csvText = params.tasklistCsvOverride;
  if (csvText === undefined) {
    if (process.platform !== "win32") {
      return {
        drained: false,
        runningTargetProcesses: [],
        reason: isEn
          ? "Tier 3 process drain verification is only supported on Windows."
          : "Tier 3 进程排空校验仅支持 Windows 平台。",
      };
    }
    const sysRoot = process.env.SystemRoot || "C:\\Windows";
    const tasklistExe = path.join(sysRoot, "System32", "tasklist.exe");
    const bin = fs.existsSync(tasklistExe) ? tasklistExe : "tasklist.exe";
    const res = spawnSync(bin, ["/FO", "CSV", "/NH"], {
      encoding: "utf8",
      shell: false,
      windowsHide: true,
      timeout: 5_000,
    });
    // Fail-Closed: if tasklist itself fails or times out, abort immediately!
    if (res.error || res.status !== 0 || typeof res.stdout !== "string") {
      return {
        drained: false,
        runningTargetProcesses: [],
        reason: isEn
          ? "Fail-Closed abort: unable to execute tasklist.exe reliably to verify process drain."
          : "Fail-Closed 中止：无法可靠执行 tasklist.exe 核验进程排空状态。",
      };
    }
    csvText = res.stdout;
  }

  const matches = parseTasklistCsvForAntigravityProcesses(csvText);
  if (matches.length > 0) {
    const procList = [...new Set(matches)].join(", ");
    return {
      drained: false,
      runningTargetProcesses: matches,
      reason: isEn
        ? `Fail-Closed abort: live Antigravity host/daemon process(es) detected (${procList}). Never touch system credentials before 100% process exit!`
        : `Fail-Closed 中止：检测到仍有存活宿主或守护进程 (${procList})，严禁在进程未 100% 退出前触碰系统凭据！`,
    };
  }

  return {
    drained: true,
    runningTargetProcesses: [],
    reason: isEn
      ? "Confirmed all Antigravity / language_server / agy processes have exited."
      : "已确认全部 Antigravity / language_server / agy 进程排空归零。",
  };
}
