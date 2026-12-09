import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  inspectActiveConversationsAndSwarmTree,
  type LocalLsConnection,
  type LsClientOptions,
} from "./ls-client.ts";
import type { ActiveLease } from "./schemas.ts";

export const SWITCH_COOLDOWN_MS = 120_000; // 120s mandatory anti-automation cooldown (`docs/02` §2.2)

export interface SwitchSafetyCheckResult {
  readonly safeToSwitch: boolean;
  readonly tier1Ready: boolean;
  readonly activeLocalConversations: number;
  readonly activeChildConversations: number;
  readonly activePresenceLocks: number;
  readonly peerActiveLeases: number;
  readonly blockers: string[];
  readonly recommendedTier: 1 | 2 | 3;
  readonly steps: string[];
}

/**
 * Windows 3-Tier Compliant Account Switch Preflight (`docs/01` §2.3 & `docs/02` §2.2):
 * Verifies `RUN_STATE_RUNNING === 0` across both top-level conversations and Swarm/Subagent child conversations,
 * checks `presence/*.lock` files, and checks remote `FamilyHubDO` peer active leases before guiding Tier 1 Sign-Out/In.
 */
export async function checkWindowsAccountSwitchSafety(params?: {
  conn?: LocalLsConnection | null;
  lsOptions?: LsClientOptions;
  peerActiveLeases?: readonly ActiveLease[];
  needConcurrentDualOpen?: boolean;
  nowMs?: number;
}): Promise<SwitchSafetyCheckResult> {
  const nowMs = params?.nowMs ?? Date.now();
  const activity = await inspectActiveConversationsAndSwarmTree({
    conn: params?.conn,
    lsOptions: params?.lsOptions,
  });

  const activeTop = activity.activeTopConversationIds.length;
  const activeChildren = activity.activeChildConversationIds.length;
  const activeLocks = activity.activePresenceLockFiles.length;
  const activePeers = (params?.peerActiveLeases ?? []).filter(
    (l) => l.expiresAtMs > nowMs,
  ).length;

  const blockers: string[] = [];
  if (activeTop > 0) {
    blockers.push(
      `本机仍有 ${activeTop} 个主对话处于运行态 (RUN_STATE_RUNNING)，请等待当前回复收尾后再切号。`,
    );
  }
  if (activeChildren > 0) {
    blockers.push(
      `本机仍有 ${activeChildren} 个子代理 / Swarm Worker 正在后台执行，强行切号会导致任务中断与凭据串号。`,
    );
  }
  if (activeLocks > 0) {
    blockers.push(
      `检测到 ${activeLocks} 个活跃会话占用锁 (presence/*.lock)，请先结束活跃任务。`,
    );
  }
  if (activePeers > 0) {
    blockers.push(
      `家庭共享池当前有 ${activePeers} 个他人高负载任务租约 (/swarm 或 /goal) 正在运行，切入该共享号易引发 429 撞车（若切往您的个人非家庭号则不受影响）。`,
    );
  }

  const localIdle =
    activeTop === 0 && activeChildren === 0 && activeLocks === 0;
  const safeToSwitch = localIdle;
  const tier1Ready = localIdle;
  const recommendedTier: 1 | 2 | 3 = params?.needConcurrentDualOpen ? 2 : 1;

  const steps: string[] = params?.needConcurrentDualOpen
    ? [
        "【Tier 2 真并发双开指引】Windows 下主账号凭据位于当前系统用户全局 Win32 CredMan 固定键 gemini:antigravity，切勿在同一 Windows 用户下用 --user-data-dir 双开不同账号！",
        "方案 A：创建独立的 Windows 本地系统账户（使用 Windows 快速用户切换），实现内核与凭据管理器 100% 物理隔离。",
        "方案 B：在独立 WSL2 Linux 发行版内登录并运行 agy CLI 承载个人号任务，与 Windows 桌面家庭号互不干扰。",
      ]
    : localIdle
      ? [
          "1. 预检已通过（本机主对话、Swarm 子代理与文件锁全部空闲）。",
          "2. 在 Antigravity 右上角账户设置中点击原生「Sign Out（退出登录）」。",
          "3. 通过自动弹出的系统默认浏览器完成目标 Google 账号官方 OAuth 登录。",
          "4. 若切换至个人非家庭账号，插件检测到新身份后将 0 秒物理断开家庭云连接并进入无限制直通模式（Bypass）。",
        ]
      : [
          "请先等待上方列出的运行中对话或 Swarm 子代理自然停机（Stop），重新运行预检全绿后再执行原生登出/重登。",
        ];

  return {
    safeToSwitch,
    tier1Ready,
    activeLocalConversations: activeTop,
    activeChildConversations: activeChildren,
    activePresenceLocks: activeLocks,
    peerActiveLeases: activePeers,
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
}): Tier3ProcessDrainCheckResult {
  if (!params.experimentalLocalColdVaultSwap) {
    return {
      drained: false,
      runningTargetProcesses: [],
      reason:
        "Tier 3 本地冷切实验开关默认严格关闭（请使用 100% 官方安全的 Tier 1 原生重登向导或 Tier 2 独立系统账户）。",
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  if (
    params.lastSwitchAtMs > 0 &&
    nowMs - params.lastSwitchAtMs < SWITCH_COOLDOWN_MS
  ) {
    const waitSec = Math.ceil(
      (SWITCH_COOLDOWN_MS - (nowMs - params.lastSwitchAtMs)) / 1000,
    );
    return {
      drained: false,
      runningTargetProcesses: [],
      reason: `处于 120 秒防风控切号冷却期，请等待 ${waitSec} 秒后再试。`,
    };
  }

  let csvText = params.tasklistCsvOverride;
  if (csvText === undefined) {
    if (process.platform !== "win32") {
      return {
        drained: false,
        runningTargetProcesses: [],
        reason: "Tier 3 进程排空校验仅支持 Windows 平台。",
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
        reason: "Fail-Closed 中止：无法可靠执行 tasklist.exe 核验进程排空状态。",
      };
    }
    csvText = res.stdout;
  }

  const matches = parseTasklistCsvForAntigravityProcesses(csvText);
  if (matches.length > 0) {
    return {
      drained: false,
      runningTargetProcesses: matches,
      reason: `Fail-Closed 中止：检测到仍有存活宿主或守护进程 (${[...new Set(matches)].join(", ")})，严禁在进程未 100% 退出前触碰系统凭据！`,
    };
  }

  return {
    drained: true,
    runningTargetProcesses: [],
    reason: "已确认全部 Antigravity / language_server / agy 进程排空归零。",
  };
}
