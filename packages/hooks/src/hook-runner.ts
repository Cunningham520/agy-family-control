/**
 * Antigravity Lifecycle Hook Runner (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostInvocation`, `Stop`).
 *
 * Enforces the 3 Unbreakable Hook Engineering Rules (`docs/03` §2.1):
 *   1. Fail-Open `exit 0`: Any error, corrupt state, unknown event, or timeout outputs `{}` and exits `0`.
 *   2. `<20ms` Hot Path & `120ms` Hard Internal Timeout (`<150ms` budget): Zero external HTTP calls,
 *      zero SQLite opens on synchronous hooks; reads only `${PLUGIN_DATA}/quota-state.json` (`< 64 KiB`).
 *   3. `lsVersion >= 2.38` Gating & Per-Conversation Debounce: Never emits `metadata.user_markdown`
 *      on `lsVersion < 2.38`, NEVER emits `additionalContext` on any version, and deduplicates
 *      per-conversation threshold banners in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatBucketTitle,
  formatDualResetTime,
  isFlowBucket,
} from "@agy-family-control/core/src/bucket-labels.ts";
import {
  classifyModelBucketGroup,
  defaultFiveHourBucketForGroup,
} from "@agy-family-control/core/src/pricing-catalog.ts";
import {
  computeEffectiveMemberBudget,
  evaluateTurnGuardrail,
  PPM_SCALE,
} from "@agy-family-control/core/src/quota-engine.ts";
import type {
  AccountRuntimeMode,
  ActiveLease,
  LocalQuotaBucketState,
  MemberBucketBudgetView,
  QuotaStateSnapshot,
} from "@agy-family-control/core/src/schemas.ts";
import {
  atomicWriteFileSync,
  resolveSafeNodeExecutable,
} from "@agy-family-control/core/src/win32-fs-safe.ts";

export const HOOK_INTERNAL_TIMEOUT_MS = 120;
const MAX_STATE_FILE_BYTES = 64 * 1024;
const MAX_STDIN_BYTES = 256 * 1024;
const SESSION_WARMUP_STALE_MS = 60_000;
const POST_INVOCATION_REFRESH_STALE_MS = 30_000;
const RUNAWAY_LOOP_MIN_INVOCATIONS = 10;

export type SupportedHookEventName =
  | "SessionStart"
  | "PreInvocation"
  | "PreToolUse"
  | "PostInvocation"
  | "Stop";

export interface HookToolCallPayload {
  readonly id?: string;
  readonly name?: string;
  readonly args?: Record<string, unknown>;
}

export interface HookStdinPayload {
  readonly conversationId?: string;
  readonly workspacePaths?: readonly string[];
  readonly transcriptPath?: string;
  readonly artifactDirectoryPath?: string;
  readonly modelName?: string;
  readonly lastUserInput?: string;
  readonly hookEventName?: string;
  readonly cwd?: string;
  // PreInvocation & PostInvocation
  readonly invocationNum?: number;
  readonly initialNumSteps?: number;
  // PreToolUse
  readonly toolCall?: HookToolCallPayload;
  readonly stepIdx?: number;
  // Stop
  readonly executionNum?: number;
  readonly terminationReason?: string;
  readonly fullyIdle?: boolean;
  readonly continuationActive?: boolean;
}

export interface InjectStepItem {
  readonly errorMessage?: {
    readonly userMessage: string;
  };
  readonly systemMessage?: {
    readonly systemMessage: string;
    readonly metadata?: {
      readonly user_markdown: string;
    };
  };
}

export interface HookProtoJsonOutput {
  readonly injectSteps?: readonly InjectStepItem[];
  readonly terminationBehavior?: "" | "terminate";
  readonly decision?: "allow" | "deny" | "ask" | "force_ask";
  readonly reason?: string;
  readonly overwrite?: Record<string, unknown>;
}

export interface DetachedSpawnRequest {
  readonly transcriptPath: string;
  readonly conversationId: string;
  readonly pluginDataDir: string;
  readonly pluginRootDir: string;
  readonly reason: "session_start" | "post_invocation" | "stop_idle";
}

export interface ExecuteHookOptions {
  readonly eventName: string;
  readonly input: HookStdinPayload;
  readonly pluginDataDir?: string;
  readonly pluginRootDir?: string;
  readonly nowMs?: number;
  readonly timeoutMs?: number;
  readonly readStateFileAsync?: (stateFilePath: string) => Promise<string | null>;
  readonly onSpawnDetached?: (req: DetachedSpawnRequest) => void;
  readonly env?: NodeJS.ProcessEnv;
}

interface ConversationNotifiedRecord {
  notifiedBands: string[];
  windowResetAtMs: number | null;
  updatedAtMs: number;
}

type NotifiedStoreMap = Record<string, ConversationNotifiedRecord>;

/**
 * Returns the strict fail-open / pass-through ProtoJSON payload for a given hook event.
 * Per `hooks.md` (§1 line 221 & §6 line 464), `PreToolUse` and `Stop` require an explicit
 * non-empty `decision` string (`"allow"`), whereas `SessionStart`, `PreInvocation`, and
 * `PostInvocation` accept `{}`.
 */
export function defaultPassThroughOutput(
  eventName: string | null | undefined,
): HookProtoJsonOutput {
  const normalized = typeof eventName === "string" ? eventName.trim() : "";
  if (normalized === "PreToolUse" || normalized === "Stop") {
    return { decision: "allow" };
  }
  return {};
}

/**
 * Resolves `${PLUGIN_DATA}` directory consistently across Hook, MCP Server, and Sidecar environments.
 */
export function resolveHookPluginDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.PLUGIN_DATA, env.AGY_FC_PLUGIN_DATA];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  const home =
    (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0
      ? env.USERPROFILE.trim()
      : "") || os.homedir();
  return path.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
}

export function resolveHookPluginRootDir(env: NodeJS.ProcessEnv = process.env): string {
  const candidates = [env.PLUGIN_ROOT, env.AGY_FC_PLUGIN_ROOT];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  return process.cwd();
}

/**
 * Feature gate for `systemMessage.metadata.user_markdown` (`docs/03` §2.1 Rule 3):
 * returns `true` ONLY when `lsVersion` parses cleanly to `>= 2.38`.
 */
export function supportsUserMarkdownMetadata(
  lsVersion: string | null | undefined,
): boolean {
  if (typeof lsVersion !== "string") {
    return false;
  }
  const match = /^v?(\d+)\.(\d+)/.exec(lsVersion.trim());
  if (!match) {
    return false;
  }
  const major = Number.parseInt(match[1]!, 10);
  const minor = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return false;
  }
  return major > 2 || (major === 2 && minor >= 38);
}

const VALID_MODES = new Set<AccountRuntimeMode>([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family",
]);

/**
 * Lightweight `<0.2ms` defensive parser normalizing `${PLUGIN_DATA}/quota-state.json`
 * into a guaranteed `QuotaStateSnapshot` (returns `null` on corrupt/invalid JSON).
 */
export function parseQuotaStateSnapshotFast(rawText: string): QuotaStateSnapshot | null {
  if (!rawText || rawText.length > MAX_STATE_FILE_BYTES) {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== 2) {
    return null;
  }
  const rawMode = obj.mode;
  if (typeof rawMode !== "string" || !VALID_MODES.has(rawMode as AccountRuntimeMode)) {
    return null;
  }
  if (obj.buckets !== undefined && !Array.isArray(obj.buckets)) {
    return null;
  }

  const buckets: LocalQuotaBucketState[] = [];
  for (const item of (obj.buckets as unknown[] | undefined) ?? []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const b = item as Record<string, unknown>;
    if (typeof b.bucketId !== "string" || b.bucketId.length < 2 || isFlowBucket(b.bucketId)) {
      continue;
    }
    const remainingPpm =
      typeof b.remainingPpm === "number" && Number.isFinite(b.remainingPpm)
        ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingPpm)))
        : typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction)
          ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingFraction * PPM_SCALE)))
          : null;
    if (remainingPpm === null) {
      continue;
    }
    const remainingFraction =
      typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction)
        ? Math.max(0, Math.min(1, b.remainingFraction))
        : remainingPpm / PPM_SCALE;
    const resetAtMs =
      typeof b.resetAtMs === "number" && Number.isFinite(b.resetAtMs) && b.resetAtMs >= 0
        ? b.resetAtMs
        : null;

    buckets.push({
      bucketId: b.bucketId,
      displayName: typeof b.displayName === "string" && b.displayName ? b.displayName : b.bucketId,
      groupName: typeof b.groupName === "string" && b.groupName ? b.groupName : "Models",
      window:
        typeof b.window === "string" && b.window
          ? b.window
          : b.bucketId.includes("weekly")
            ? "7d"
            : "5h",
      remainingFraction,
      remainingPpm,
      resetTimeIso: typeof b.resetTimeIso === "string" ? b.resetTimeIso : null,
      resetAtMs,
      untouched: Boolean(b.untouched),
      likelyReset: Boolean(b.likelyReset),
    });
  }

  const myBucketBudgets: MemberBucketBudgetView[] = [];
  for (const item of (Array.isArray(obj.myBucketBudgets) ? obj.myBucketBudgets : []) as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const mb = item as Record<string, unknown>;
    if (typeof mb.bucketId !== "string" || typeof mb.windowResetAtMs !== "number") {
      continue;
    }
    myBucketBudgets.push({
      bucketId: mb.bucketId,
      windowResetAtMs: mb.windowResetAtMs,
      allocatedPpm: typeof mb.allocatedPpm === "number" ? mb.allocatedPpm : 250_000,
      burstMaxPpm: typeof mb.burstMaxPpm === "number" ? mb.burstMaxPpm : 500_000,
      approvedExtraPpm: typeof mb.approvedExtraPpm === "number" ? mb.approvedExtraPpm : 0,
      myUsedPpm: typeof mb.myUsedPpm === "number" ? mb.myUsedPpm : 0,
      poolOfficialRemainingPpm:
        typeof mb.poolOfficialRemainingPpm === "number" ? mb.poolOfficialRemainingPpm : null,
      elasticFrozen: Boolean(mb.elasticFrozen),
      hardBlockEnabled: mb.hardBlockEnabled !== false,
    });
  }

  const peerActiveLeases: ActiveLease[] = [];
  for (const item of (Array.isArray(obj.peerActiveLeases) ? obj.peerActiveLeases : []) as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const l = item as Record<string, unknown>;
    if (
      typeof l.leaseId !== "string" ||
      typeof l.bucketId !== "string" ||
      typeof l.expiresAtMs !== "number"
    ) {
      continue;
    }
    const kind =
      l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"
        ? l.workloadKind
        : "interactive";
    peerActiveLeases.push({
      leaseId: l.leaseId,
      bucketId: l.bucketId,
      workloadKind: kind,
      estBurnPpmPerMin: typeof l.estBurnPpmPerMin === "number" ? l.estBurnPpmPerMin : 0,
      expiresAtMs: l.expiresAtMs,
      e2eeHintBlob: typeof l.e2eeHintBlob === "string" ? l.e2eeHintBlob : null,
    });
  }

  const rawCredits =
    obj.credits && typeof obj.credits === "object" && !Array.isArray(obj.credits)
      ? (obj.credits as Record<string, unknown>)
      : null;

  const locale: "zh-CN" | "en" = obj.locale === "en" ? "en" : "zh-CN";

  return {
    schemaVersion: 2,
    locale,
    updatedAtMs: typeof obj.updatedAtMs === "number" && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0,
    lsVersion: typeof obj.lsVersion === "string" ? obj.lsVersion : null,
    mode: rawMode as AccountRuntimeMode,
    activeAccountBlindId: typeof obj.activeAccountBlindId === "string" ? obj.activeAccountBlindId : null,
    confirmedAccountFingerprint:
      typeof obj.confirmedAccountFingerprint === "string" ? obj.confirmedAccountFingerprint : null,
    pendingSwitch: Boolean(obj.pendingSwitch),
    zeroCreditBurnEnabled: obj.zeroCreditBurnEnabled !== false,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm:
      typeof obj.economyAutoActivateBelowPpm === "number" ? obj.economyAutoActivateBelowPpm : 150_000,
    economyTargetModel:
      typeof obj.economyTargetModel === "string" && obj.economyTargetModel.trim()
        ? obj.economyTargetModel.trim()
        : "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm:
      typeof obj.swarmPreflightMinRemainingPpm === "number" ? obj.swarmPreflightMinRemainingPpm : 200_000,
    softWarn80Ppm: typeof obj.softWarn80Ppm === "number" ? obj.softWarn80Ppm : 800_000,
    sprintWarn95Ppm: typeof obj.sprintWarn95Ppm === "number" ? obj.sprintWarn95Ppm : 950_000,
    hardBlock100Ppm: typeof obj.hardBlock100Ppm === "number" ? obj.hardBlock100Ppm : 1_000_000,
    runawayLoopHardCapPpm:
      typeof obj.runawayLoopHardCapPpm === "number" ? obj.runawayLoopHardCapPpm : 1_050_000,
    composerHudEnabled: obj.composerHudEnabled !== false,
    composerLocalStatsEnabled: obj.composerLocalStatsEnabled !== false,
    composerCoexistCompact: obj.composerCoexistCompact !== false,
    sidebarAccountSwitcherEnabled: obj.sidebarAccountSwitcherEnabled !== false,
    votePopupEnabled: obj.votePopupEnabled !== false,
    credits: rawCredits
      ? {
          userTierId: typeof rawCredits.userTierId === "string" ? rawCredits.userTierId : null,
          userTierName: typeof rawCredits.userTierName === "string" ? rawCredits.userTierName : null,
          availablePromptCredits:
            typeof rawCredits.availablePromptCredits === "number"
              ? rawCredits.availablePromptCredits
              : null,
          availableFlowCredits: null,
          monthlyPromptCredits:
            typeof rawCredits.monthlyPromptCredits === "number"
              ? rawCredits.monthlyPromptCredits
              : null,
          monthlyFlowCredits: null,
        }
      : null,
    buckets,
    myBucketBudgets,
    peerActiveLeases,
    ...(Array.isArray(obj.reconciliation) ? { reconciliation: obj.reconciliation as QuotaStateSnapshot["reconciliation"] } : {}),
    ...(Array.isArray(obj.pendingGrants) ? { pendingGrants: obj.pendingGrants as QuotaStateSnapshot["pendingGrants"] } : {}),
    ...(typeof obj.unreadChatCount === "number" ? { unreadChatCount: obj.unreadChatCount } : {}),
    ...(typeof obj.activeLocalContextTokens === "number"
      ? { activeLocalContextTokens: obj.activeLocalContextTokens }
      : {}),
    ...(typeof obj.activeLocalCacheHitRatio === "number"
      ? { activeLocalCacheHitRatio: obj.activeLocalCacheHitRatio }
      : {}),
  };
}

async function defaultReadStateFileAsync(
  stateFilePath: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  const simulatedHangMs = Number.parseInt(String(env.AGY_FC_SIMULATE_HANG_MS ?? "0"), 10);
  if (Number.isFinite(simulatedHangMs) && simulatedHangMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, simulatedHangMs));
  }
  try {
    const stat = await fsp.stat(stateFilePath);
    if (!stat.isFile() || stat.size > MAX_STATE_FILE_BYTES) {
      return null;
    }
    return await fsp.readFile(stateFilePath, "utf8");
  } catch {
    return null;
  }
}

function resolveNotifiedFilePath(artifactDirectoryPath: string | undefined): string | null {
  if (typeof artifactDirectoryPath !== "string" || artifactDirectoryPath.trim().length === 0) {
    return null;
  }
  return path.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
}

function readNotifiedStore(notifiedPath: string): NotifiedStoreMap {
  try {
    if (!fs.existsSync(notifiedPath)) {
      return {};
    }
    const raw = fs.readFileSync(notifiedPath, "utf8");
    if (!raw || raw.length > 64 * 1024) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as NotifiedStoreMap;
  } catch {
    return {};
  }
}

function writeNotifiedStore(notifiedPath: string, store: NotifiedStoreMap): void {
  try {
    atomicWriteFileSync(notifiedPath, JSON.stringify(store));
  } catch {
    // Non-fatal: never block a hook if scratch dir is read-only
  }
}

/**
 * Checks and updates per-conversation debounce state in `<artifactDirectoryPath>/scratch/.agy-fc-notified.json`.
 * Clears prior records automatically when the quota window resets or usage returns to healthy levels.
 */
function filterAndRecordDebouncedBands(params: {
  artifactDirectoryPath: string | undefined;
  conversationId: string | undefined;
  candidateBands: readonly string[];
  windowResetAtMs: number | null;
  allClearNow: boolean;
  nowMs: number;
}): Set<string> {
  const { artifactDirectoryPath, conversationId, candidateBands, windowResetAtMs, allClearNow, nowMs } =
    params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath);
  if (!notifiedPath || !conversationId) {
    return new Set(candidateBands);
  }

  const store = readNotifiedStore(notifiedPath);
  const existing = store[conversationId];

  if (allClearNow) {
    if (existing) {
      delete store[conversationId];
      writeNotifiedStore(notifiedPath, store);
    }
    return new Set();
  }

  const windowChanged =
    existing !== undefined &&
    existing.windowResetAtMs !== null &&
    windowResetAtMs !== null &&
    existing.windowResetAtMs !== windowResetAtMs;

  const alreadyNotified = new Set<string>(
    !existing || windowChanged || !Array.isArray(existing.notifiedBands)
      ? []
      : existing.notifiedBands,
  );

  const newlyTriggered = new Set<string>();
  for (const band of candidateBands) {
    if (!alreadyNotified.has(band)) {
      newlyTriggered.add(band);
      alreadyNotified.add(band);
    }
  }

  if (newlyTriggered.size > 0 || windowChanged) {
    store[conversationId] = {
      notifiedBands: [...alreadyNotified],
      windowResetAtMs,
      updatedAtMs: nowMs,
    };
    writeNotifiedStore(notifiedPath, store);
  }

  return newlyTriggered;
}

function formatResetCountdownHint(
  resetAtMs: number | null,
  nowMs: number,
  locale: "zh-CN" | "en",
): string {
  if (resetAtMs === null) {
    return locale === "en" ? "Awaiting reset window" : "即将自动重置";
  }
  return formatDualResetTime(resetAtMs, nowMs, locale).combined;
}

function wrapParenthetical(text: string, locale: "zh-CN" | "en"): string {
  return locale === "en" ? ` (${text})` : `（${text}）`;
}

function buildTerminationMessage(
  baseMessage: string | null,
  targetBucketId: string,
  resetAtMs: number | null,
  nowMs: number,
  locale: "zh-CN" | "en",
): string {
  const isEn = locale === "en";
  const bucketLabel = formatBucketTitle(targetBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs, locale);
  if (baseMessage && (baseMessage.includes("出路") || baseMessage.includes("Options to continue:"))) {
    return `${baseMessage}${wrapParenthetical(resetHint, locale)}`;
  }
  const header =
    baseMessage
      ? `${baseMessage}${resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}`
      : isEn
        ? `🟣 [Family Quota Locked · 0-Token Block] Your allocation for ${bucketLabel} has reached its limit (${resetHint}).`
        : `🟣 [家庭配额触顶锁定 · 0-Token 安全拦截] 当前 ${bucketLabel} 的个人限额已达上限（${resetHint}）。`;
  if (isEn) {
    return (
      `${header}\n\n` +
      "Choose any option in the Family Quota side panel to continue:\n" +
      "1. Request a single-window temporary override vote (>50% approval from eligible family members unlocks immediately);\n" +
      "2. Switch cleanly to a personal non-family account (instant zero-network bypass);\n" +
      "3. Wait for this window to reset automatically."
    );
  }
  return (
    `${header}\n\n` +
    "您可通过右侧「家庭配额」面板任选以下出路立即恢复工作：\n" +
    "1. 一键发起「单窗口临时提额申请」（说明用途，超过半数有权限的家庭成员同意后秒级开放限额）；\n" +
    "2. 合规切换至个人非家庭账号（0 秒进入物理断连直通模式）；\n" +
    "3. 等待本窗口自动重置。"
  );
}

function spawnDetachedSyncWorker(
  req: DetachedSpawnRequest,
  env: NodeJS.ProcessEnv,
  customSpawner?: (req: DetachedSpawnRequest) => void,
): void {
  if (customSpawner) {
    customSpawner(req);
    return;
  }
  if (env.AGY_FC_DISABLE_DETACHED_SPAWN === "1") {
    return;
  }
  try {
    const syncScriptPath = path.resolve(req.pluginRootDir, "dist", "hooks", "sync-detached.mjs");
    if (!fs.existsSync(syncScriptPath)) {
      return;
    }
    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn(
      nodeExe,
      [syncScriptPath, req.transcriptPath, req.conversationId],
      {
        cwd: req.pluginRootDir,
        detached: true,
        stdio: "ignore",
        shell: false,
        windowsHide: true,
        env: {
          ...env,
          PLUGIN_DATA: req.pluginDataDir,
          PLUGIN_ROOT: req.pluginRootDir,
          AGY_FC_SYNC_REASON: req.reason,
        },
      },
    );
    child.unref();
  } catch {
    // Fail-Open: background sync failure must never disrupt IDE interaction
  }
}

function computeEffectiveRemainingForModel(
  state: QuotaStateSnapshot,
  modelName: string | null | undefined,
  nowMs: number,
): {
  targetBucketId: string;
  effectiveRemainingPpm: number;
  officialRemainingPpm: number | null;
  resetAtMs: number | null;
  bucketGroup: "gemini" | "3p" | "argon";
} {
  const bucketGroup = classifyModelBucketGroup(modelName);
  const preferred5h = defaultFiveHourBucketForGroup(bucketGroup);
  const bucket =
    state.buckets.find((b) => b.bucketId === preferred5h) ??
    state.buckets.find((b) => b.bucketId.startsWith(bucketGroup) && b.window === "5h") ??
    (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : undefined);

  const activeBucket =
    bucket && !(bucket.resetAtMs !== null && bucket.resetAtMs <= nowMs) ? bucket : undefined;

  const targetBucketId = activeBucket?.bucketId ?? preferred5h;
  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;

  let effectiveRemainingPpm = officialRemainingPpm ?? PPM_SCALE;

  const memberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId && mb.windowResetAtMs > nowMs,
  );
  if (memberBudget) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: memberBudget.allocatedPpm,
      burstMaxPpm: memberBudget.burstMaxPpm,
      approvedExtraPpm: memberBudget.approvedExtraPpm,
      myUsedPpm: memberBudget.myUsedPpm,
      poolOfficialRemainingPpm: memberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
    });
    effectiveRemainingPpm = Math.min(
      effectiveRemainingPpm,
      Math.max(0, PPM_SCALE - eff.utilizationPpm),
    );
  }

  return {
    targetBucketId,
    effectiveRemainingPpm,
    officialRemainingPpm,
    resetAtMs: activeBucket?.resetAtMs ?? memberBudget?.windowResetAtMs ?? null,
    bucketGroup,
  };
}

function handleSessionStart(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;

  if (state?.mode === "personal_bypass") {
    return {};
  }

  // Trigger non-blocking background snapshot warmup when missing or older than 60s
  if (!state || nowMs - state.updatedAtMs > SESSION_WARMUP_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start",
      },
      env,
      onSpawnDetached,
    );
  }

  if (!state) {
    return {};
  }

  const activeHeavyPeerLeases = state.peerActiveLeases.filter(
    (l) =>
      l.expiresAtMs > nowMs &&
      (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal"),
  );

  if (activeHeavyPeerLeases.length > 0 && supportsUserMarkdownMetadata(state.lsVersion)) {
    const fired = filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      conversationId: input.conversationId,
      candidateBands: ["session_peer_lease"],
      windowResetAtMs: activeHeavyPeerLeases[0]!.expiresAtMs,
      allClearNow: false,
      nowMs,
    });
    if (fired.has("session_peer_lease")) {
      const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
      const bucketsText = [
        ...new Set(activeHeavyPeerLeases.map((l) => formatBucketTitle(l.bucketId, locale, "full"))),
      ].join(locale === "en" ? ", " : "、");
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "",
              metadata: {
                user_markdown:
                  locale === "en"
                    ? `🟠 **Shared Family Pool Busy**: Another family member is running a heavy task (\`/swarm\` or \`/goal\`) on **${bucketsText}**. Consider staggering concurrent runs or check the [Family Quota Panel](sidecar://agy-family-control/monitor/).`
                    : `🟠 **家庭共享号忙碌提示**：当前其他家庭成员正在 **${bucketsText}** 运行高负载任务（\`/swarm\` 或 \`/goal\`）。` +
                      "建议错峰并发或查看右侧 [家庭配额面板](sidecar://agy-family-control/monitor/)。",
              },
            },
          },
        ],
      };
    }
  }

  return {};
}

function handlePreInvocation(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  nowMs: number;
}): HookProtoJsonOutput {
  const { input, state, nowMs } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }

  const invocationNum =
    typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum)
      ? Math.max(0, Math.floor(input.invocationNum))
      : 0;

  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    lastUserInput: input.lastUserInput ?? null,
    nowMs,
  });

  if (decision.action === "allow_silent_bypass") {
    return {};
  }

  const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";

  // Branch A: 0-Token Gentle Circuit-Breaker on Turn Start (or Runaway >= 105% Fuse at >= 10 loops)
  if (decision.action === "block_terminate") {
    if (
      invocationNum === 0 ||
      (invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS &&
        decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE")
    ) {
      return {
        injectSteps: [
          {
            errorMessage: {
              userMessage: buildTerminationMessage(
                decision.userMessage,
                decision.targetBucketId,
                decision.resetAtMs,
                nowMs,
                locale,
              ),
            },
          },
        ],
        terminationBehavior: "terminate",
      };
    }
    return {};
  }

  // Only emit soft advisories on turn start (`invocationNum === 0`) to avoid mid-turn noise
  if (invocationNum > 0) {
    return {};
  }

  const candidateBands: string[] = [];
  if (decision.action === "warn_95_sprint") {
    candidateBands.push("warn_l5");
  } else if (decision.action === "warn_80_advisory") {
    candidateBands.push("warn_l4");
  } else if (decision.action === "warn_l3_notice") {
    candidateBands.push("warn_l3");
  }
  if (decision.peerCollisionLeases.length > 0) {
    candidateBands.push("peer_lease");
  }
  const activeDriftAlert = (state.reconciliation ?? []).find(
    (r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop",
  );
  if (activeDriftAlert) {
    candidateBands.push("drift_alert");
  }

  const allClearNow = candidateBands.length === 0;
  const newlyTriggered = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    conversationId: input.conversationId,
    candidateBands,
    windowResetAtMs: decision.resetAtMs,
    allClearNow,
    nowMs,
  });

  if (newlyTriggered.size === 0) {
    return {};
  }

  const markdownSegments: string[] = [];
  if (
    (newlyTriggered.has("warn_l5") ||
      newlyTriggered.has("warn_l4") ||
      newlyTriggered.has("warn_l3")) &&
    decision.userMessage
  ) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    markdownSegments.push(`${decision.userMessage}${wrapParenthetical(resetHint, locale)}`);
  }

  if (newlyTriggered.has("peer_lease")) {
    const targetLabel = formatBucketTitle(decision.targetBucketId, locale, "full");
    markdownSegments.push(
      locale === "en"
        ? `🟠 **Peer Lease Contention Notice**: Another family member holds an active heavy-workload lease (\`/swarm\` / \`/goal\`) on **${targetLabel}**. Concurrent runs may hit HTTP 429 rate limits.`
        : `🟠 **协同租约防撞车提醒**：共享池 **${targetLabel}** 正有其他家庭成员持有活跃高负载租约（\`/swarm\` / \`/goal\`），并发大任务可能触发 429 限流。`,
    );
  }

  if (newlyTriggered.has("drift_alert") && activeDriftAlert) {
    const driftLabel = formatBucketTitle(activeDriftAlert.bucketId, locale, "full");
    markdownSegments.push(
      locale === "en"
        ? `🚨 **Family Quota Reconciliation Alert (${driftLabel})**: Official usage is **${activeDriftAlert.officialUsedPct.toFixed(1)}%**, while enrolled devices reported **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%** (**${activeDriftAlert.unattributedGapPct.toFixed(1)}%** unattributed gap). Check the web dashboard for investigation.`
        : `🚨 **家庭配额防偷跑对账告警（${driftLabel}）**：官方实际已耗 **${activeDriftAlert.officialUsedPct.toFixed(1)}%**，已装载插件成员合计上报 **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%**，存在 **${activeDriftAlert.unattributedGapPct.toFixed(1)}%** 未归因消耗，疑似存在未装插件成员或拼车偷跑，请前往网页控制台排查！`,
    );
  }

  const canRenderUserMarkdown = supportsUserMarkdownMetadata(state.lsVersion);
  // Strict lsVersion < 2.38 downgrade: NEVER emit `metadata.user_markdown` or `additionalContext`!
  if (!canRenderUserMarkdown) {
    return {};
  }

  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: {
              user_markdown: markdownSegments.join("\n\n"),
            },
          },
        },
      ],
      terminationBehavior: "",
    };
  }

  return {};
}

function handlePreToolUse(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  nowMs: number;
}): HookProtoJsonOutput {
  const { input, state, nowMs } = params;
  if (!state || state.mode === "personal_bypass") {
    return { decision: "allow" };
  }

  const toolName = input.toolCall?.name;
  if (
    toolName !== "swarm" &&
    toolName !== "invoke_subagent" &&
    toolName !== "run_workflow"
  ) {
    return { decision: "allow" };
  }

  const args =
    input.toolCall?.args &&
    typeof input.toolCall.args === "object" &&
    !Array.isArray(input.toolCall.args)
      ? input.toolCall.args
      : {};

  // Non-spawning swarm management calls (`status`, `models`, `kill`, `title`) pass straight through
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action !== "add" && action !== "model") {
      return { decision: "allow" };
    }
  }

  const requestedModel =
    typeof args.model === "string" && args.model.trim().length > 0
      ? args.model.trim()
      : input.modelName ?? null;

  const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
  const { targetBucketId, effectiveRemainingPpm, officialRemainingPpm, resetAtMs } =
    computeEffectiveRemainingForModel(state, requestedModel, nowMs);
  const bucketLabel = formatBucketTitle(targetBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs, locale);

  // Hard block if account is restricted 0-quota or Zero-Credit-Burn lock is active
  if (state.mode === "restricted_family") {
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? "This shared family account is restricted (0 quota); subagent/swarm spawning is blocked."
          : "当前家庭共享账号处于受限 0 配额状态，已拦截子代理/群智派生。",
    };
  }
  if (
    state.zeroCreditBurnEnabled &&
    officialRemainingPpm !== null &&
    officialRemainingPpm <= 10_000
  ) {
    return {
      decision: "deny",
      reason:
        locale === "en"
          ? `Antigravity free pool (${bucketLabel}) has less than 1% remaining (${resetHint}). Paid AI Credits protection lock engaged; subagent spawning is blocked.`
          : `Antigravity 免费配额池（${bucketLabel}）剩余不足 1%（${resetHint}），已触发付费 AI Credits 防扣硬锁，禁止派生子代理。`,
    };
  }

  let fanOutCount = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      fanOutCount = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      fanOutCount = Math.floor(args.n);
    }
  } else if (toolName === "run_workflow") {
    fanOutCount = 2;
  }

  // Strictly alert-only: NEVER auto-downgrade models (`overwrite.model` permanently removed!)
  // High-risk multi-worker fan-out usage alert confirmation (`decision: "ask"`) when budget < 25%
  if (
    effectiveRemainingPpm < 250_000 &&
    (fanOutCount >= 2 || effectiveRemainingPpm < 120_000)
  ) {
    const remPct = (effectiveRemainingPpm / 10_000).toFixed(0);
    const estLow = Math.min(90, Math.max(4, fanOutCount * 4));
    const estHigh = Math.min(99, Math.max(8, fanOutCount * 6 + 1));
    return {
      decision: "ask",
      reason:
        locale === "en"
          ? `🟠 [Antigravity Quota Alert] ${bucketLabel} has only ${remPct}% remaining (${resetHint}). Spawning ${fanOutCount} worker(s) is estimated to use ~${estLow}%–${estHigh}% quota (this plugin never auto-downgrades your model). Continue?`
          : `🟠 [Antigravity 用量警醒] 当前家庭 ${bucketLabel} 可用限额仅剩 ${remPct}%（${resetHint}），本次操作将并发派生 ${fanOutCount} 个子代理，预计消耗约 ${estLow}%~${estHigh}% 配额（插件绝不自动降档您的模型）。是否确认继续？`,
    };
  }

  return { decision: "allow" };
}

function handlePostInvocation(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  nowMs: number;
  env: NodeJS.ProcessEnv;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }

  // Non-blocking background incremental telemetry refresh if > 30s stale
  if (nowMs - state.updatedAtMs > POST_INVOCATION_REFRESH_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation",
      },
      env,
      onSpawnDetached,
    );
  }

  const invocationNum =
    typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum)
      ? Math.max(0, Math.floor(input.invocationNum))
      : 0;

  if (invocationNum < RUNAWAY_LOOP_MIN_INVOCATIONS) {
    return {};
  }

  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    nowMs,
  });

  if (
    decision.action === "block_terminate" &&
    (decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE" ||
      decision.reasonCode === "ZERO_CREDIT_BURN_HARD_LOCK")
  ) {
    const locale: "zh-CN" | "en" = state.locale === "en" ? "en" : "zh-CN";
    const bucketLabel = formatBucketTitle(decision.targetBucketId, locale, "full");
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    return {
      injectSteps: [
        {
          errorMessage: {
            userMessage: decision.userMessage
              ? `${decision.userMessage}${decision.resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}`
              : locale === "en"
                ? `🟣 [Runaway Loop Hard Fuse Triggered] Unattended loop exceeded the safety limit for ${bucketLabel} (${resetHint}) and was stopped safely.`
                : `🟣 [长循环硬缓冲保险丝触发] 当前无人值守循环已穿透 ${bucketLabel} 安全上限（${resetHint}），已自动安全停机。`,
          },
        },
      ],
      terminationBehavior: "terminate",
    };
  }

  return {};
}

function handleStop(params: {
  input: HookStdinPayload;
  state: QuotaStateSnapshot | null;
  pluginDataDir: string;
  pluginRootDir: string;
  env: NodeJS.ProcessEnv;
  onSpawnDetached?: (req: DetachedSpawnRequest) => void;
}): HookProtoJsonOutput {
  const { input, state, pluginDataDir, pluginRootDir, env, onSpawnDetached } = params;

  if (input.fullyIdle === true && state?.mode !== "personal_bypass") {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "stop_idle",
      },
      env,
      onSpawnDetached,
    );
  }

  // Stop hook NEVER blocks IDE idle transition (`hooks.md` §6: any non-"continue" decision allows stop)
  return { decision: "allow" };
}

/**
 * Pure programmatic entry point for executing any of the 5 lifecycle hook events
 * with an internal `120ms` fail-open deadline. Never throws.
 */
export async function executeHookEvent(
  options: ExecuteHookOptions,
): Promise<HookProtoJsonOutput> {
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? HOOK_INTERNAL_TIMEOUT_MS;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const stateFilePath = path.join(pluginDataDir, "quota-state.json");
  const reader =
    options.readStateFileAsync ?? ((p: string) => defaultReadStateFileAsync(p, env));
  const initialEventName = (options.eventName || options.input?.hookEventName || "").trim();
  const failOpenPayload = defaultPassThroughOutput(initialEventName);

  let timerHandle: ReturnType<typeof setTimeout> | undefined;
  const timeoutFallback = new Promise<HookProtoJsonOutput>((resolve) => {
    timerHandle = setTimeout(() => resolve(failOpenPayload), timeoutMs);
    timerHandle.unref?.();
  });

  const evaluationTask = (async (): Promise<HookProtoJsonOutput> => {
    const rawStateText = await reader(stateFilePath);
    const state = rawStateText ? parseQuotaStateSnapshotFast(rawStateText) : null;
    const eventName = (options.eventName || options.input.hookEventName || "").trim();

    switch (eventName) {
      case "SessionStart":
        return handleSessionStart({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "PreInvocation":
        return handlePreInvocation({
          input: options.input,
          state,
          nowMs,
        });
      case "PreToolUse":
        return handlePreToolUse({
          input: options.input,
          state,
          nowMs,
        });
      case "PostInvocation":
        return handlePostInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached,
        });
      case "Stop":
        return handleStop({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          env,
          onSpawnDetached: options.onSpawnDetached,
        });
      default:
        return defaultPassThroughOutput(eventName);
    }
  })().catch((): HookProtoJsonOutput => failOpenPayload);

  try {
    return await Promise.race([evaluationTask, timeoutFallback]);
  } catch {
    return failOpenPayload;
  } finally {
    if (timerHandle !== undefined) {
      clearTimeout(timerHandle);
    }
  }
}

function readStdinWithLimit(maxBytes: number): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    const done = (text: string) => {
      if (settled) return;
      settled = true;
      resolve(text);
    };

    process.stdin.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      total += buf.length;
      if (total > maxBytes) {
        done("");
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("end", () => {
      done(Buffer.concat(chunks).toString("utf8"));
    });
    process.stdin.on("error", () => {
      done("");
    });
  });
}

async function runCliMain(): Promise<void> {
  const cliEventArg = (process.argv[2] ?? "").trim();
  let currentEventName = cliEventArg;
  let finalized = false;

  const finishAndExitZero = (payload?: HookProtoJsonOutput): never => {
    if (!finalized) {
      finalized = true;
      const effectivePayload = payload ?? defaultPassThroughOutput(currentEventName);
      let serialized = JSON.stringify(defaultPassThroughOutput(currentEventName));
      try {
        serialized = JSON.stringify(effectivePayload);
      } catch {
        // Keep safe event-aware pass-through fallback
      }
      try {
        process.stdout.write(`${serialized}\n`);
      } catch {
        // Ignore broken pipe
      }
    }
    process.exit(0);
  };

  process.on("uncaughtException", () => finishAndExitZero());
  process.on("unhandledRejection", () => finishAndExitZero());

  // Hard 120ms process-level safety timer (`<150ms` total budget guarantee)
  const hardDeadline = setTimeout(() => {
    finishAndExitZero();
  }, HOOK_INTERNAL_TIMEOUT_MS);
  hardDeadline.unref?.();

  try {
    const rawStdin = await readStdinWithLimit(MAX_STDIN_BYTES);
    let parsedInput: HookStdinPayload = {};
    if (rawStdin.trim().length > 0) {
      try {
        const candidate = JSON.parse(rawStdin) as unknown;
        if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
          parsedInput = candidate as HookStdinPayload;
          if (!currentEventName && typeof parsedInput.hookEventName === "string") {
            currentEventName = parsedInput.hookEventName.trim();
          }
        }
      } catch {
        // Corrupt stdin -> Fail-Open event-aware pass-through object
        clearTimeout(hardDeadline);
        finishAndExitZero();
      }
    }

    const result = await executeHookEvent({
      eventName: currentEventName,
      input: parsedInput,
    });
    clearTimeout(hardDeadline);
    finishAndExitZero(result);
  } catch {
    clearTimeout(hardDeadline);
    finishAndExitZero();
  }
}

const isDirectCliExecution = (() => {
  const entryArg = process.argv[1];
  if (!entryArg || /sync-detached\.[cm]?[jt]s$/i.test(entryArg)) {
    return false;
  }
  const normalize = (p: string): string => {
    let resolved = path.resolve(p);
    try {
      resolved = fs.realpathSync(resolved);
    } catch {
      // Keep path.resolve fallback
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(import.meta.url)) === normalize(entryArg);
})();

if (isDirectCliExecution) {
  void runCliMain();
}
