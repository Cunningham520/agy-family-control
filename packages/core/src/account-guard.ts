import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  inspectActiveConversationsAndSwarmTree,
  type LocalLsConnection,
  type LsClientOptions,
} from "./ls-client.ts";
import type { ActiveLease, UiLocale } from "./schemas.ts";

export const SWITCH_COOLDOWN_MS = 120_000; // 120s mandatory anti-automation cooldown (`docs/02` §2.2)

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
 * Windows 3-Tier Compliant Account Switch Preflight (`docs/01` §2.3, `docs/02` §2.2 & `B-24`):
 * - Distinguishes `targetMode: "personal" | "family"` (family peer leases only block switching into a shared family account!)
 * - Filters peer leases strictly to `heavy_swarm | heavy_goal` excluding `isOwnOtherDevice`
 * - Reports `status: "unknown"` (and `safeToSwitch: false`) when LS is offline/unreachable rather than fail-open `safe`
 * - Exposes `storageUnverified` when `app_storage.json` is absent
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
  if (activeTop > 0) {
    blockers.push(
      isEn
        ? `${activeTop} top-level conversation(s) are still running locally (RUN_STATE_RUNNING). Wait for active replies to finish before switching accounts.`
        : `本机仍有 ${activeTop} 个主对话处于运行态 (RUN_STATE_RUNNING)，请等待当前回复收尾后再切号。`,
    );
  }
  if (activeChildren > 0) {
    blockers.push(
      isEn
        ? `${activeChildren} subagent / Swarm worker(s) are still running in the background. Switching now would interrupt tasks and risk credential collision.`
        : `本机仍有 ${activeChildren} 个子代理 / Swarm Worker 正在后台执行，强行切号会导致任务中断与凭据串号。`,
    );
  }
  if (activeLocks > 0) {
    blockers.push(
      isEn
        ? `Detected ${activeLocks} active session presence lock(s) (presence/*.lock). Finish active tasks before switching.`
        : `检测到 ${activeLocks} 个活跃会话占用锁 (presence/*.lock)，请先结束活跃任务。`,
    );
  }
  if (targetMode === "family" && activeHeavyPeers > 0) {
    blockers.push(
      isEn
        ? `${activeHeavyPeers} peer heavy-workload lease(s) (/swarm or /goal) are active in the shared family pool. Switching into the shared family account now risks HTTP 429 contention (or queue in Slot Queue first).`
        : `家庭共享池当前有 ${activeHeavyPeers} 个他人高负载任务租约 (/swarm 或 /goal) 正在运行，此时切入家庭共享号易引发 429 撞车（建议先在「排麦队列」预约或稍候）。`,
    );
  }
  if (!activity.lsReachable) {
    blockers.push(
      isEn
        ? "Local Antigravity Language Server is offline or unreachable; active conversation state is unverified (status: unknown)."
        : "本机 Antigravity Language Server 当前离线或不可达，无法实时核验活跃对话状态（状态：未知）。",
    );
  }

  const localIdle =
    activeTop === 0 && activeChildren === 0 && activeLocks === 0;
  const peerBlocked = targetMode === "family" && activeHeavyPeers > 0;
  const status: SwitchSafetyStatus =
    !localIdle || peerBlocked
      ? "blocked"
      : !activity.lsReachable
        ? "unknown"
        : "safe";
  const safeToSwitch = status === "safe";
  const tier1Ready = localIdle && !peerBlocked && activity.lsReachable;
  const recommendedTier: 1 | 2 | 3 = params?.needConcurrentDualOpen ? 2 : 1;

  const steps: string[] = params?.needConcurrentDualOpen
    ? isEn
      ? [
          "[Tier 2 Concurrent Dual-Account Guide] On Windows, the primary OAuth token is stored in OS-user-scoped Win32 Credential Manager under fixed key gemini:antigravity. Never dual-open different accounts under the same Windows user via --user-data-dir alone!",
          "Option A: Create a separate local Windows OS user account (using Windows Fast User Switching) for 100% kernel and Credential Manager isolation.",
          "Option B: Sign in and run agy CLI inside a separate WSL2 Linux distribution for your personal account without affecting the Windows desktop family account.",
        ]
      : [
          "【Tier 2 真并发双开指引】Windows 下主账号凭据位于当前系统用户全局 Win32 CredMan 固定键 gemini:antigravity，切勿在同一 Windows 用户下用 --user-data-dir 双开不同账号！",
          "方案 A：创建独立的 Windows 本地系统账户（使用 Windows 快速用户切换），实现内核与凭据管理器 100% 物理隔离。",
          "方案 B：在独立 WSL2 Linux 发行版内登录并运行 agy CLI 承载个人号任务，与 Windows 桌面家庭号互不干扰。",
        ]
    : status === "safe" || status === "unknown"
      ? isEn
        ? [
            status === "safe"
              ? "1. Preflight passed (top-level conversations, Swarm workers, presence locks, and peer heavy leases are clear)."
              : "1. Preflight passed locally, but Language Server is offline (status: unknown — visually confirm all IDE windows are idle before signing out).",
            '2. Click official "Sign Out" in Antigravity top-right Account Settings.',
            "3. Complete official Google OAuth sign-in for the target account in your system browser.",
            "4. If you sign into a personal non-family account, the plugin immediately disconnects from the family cloud hub (0 network telemetry) and enters silent Personal Bypass mode.",
          ]
        : [
            status === "safe"
              ? "1. 预检已通过（本机主对话、Swarm 子代理、文件锁与同伴重型租约全部空闲）。"
              : "1. 本地文件锁预检已通过，但 Language Server 离线（状态未知——请在登出前人工确认所有 IDE 窗口均已停机）。",
            "2. 在 Antigravity 右上角账户设置中点击原生「Sign Out（退出登录）」。",
            "3. 通过自动弹出的系统默认浏览器完成目标 Google 账号官方 OAuth 登录。",
            "4. 若切换至个人非家庭账号，插件检测到新身份后将 0 秒物理断开家庭云连接并进入无限制直通模式（Bypass）。",
          ]
      : isEn
        ? [
            "Resolve the active local conversations, Swarm workers, or peer heavy-workload lease blockers listed above, re-run preflight until green, and then perform official Sign-Out / Sign-In.",
          ]
        : [
            "请先等待上方列出的本机对话、Swarm 子代理或同伴重型租约收尾，重新运行预检全绿后再执行原生登出/重登。",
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
        ? `Within 120s anti-automation switch cooldown. Please wait ${waitSec}s before retrying.`
        : `处于 120 秒防风控切号冷却期，请等待 ${waitSec} 秒后再试。`,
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
