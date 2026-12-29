import { randomUUID, webcrypto, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  checkWindowsAccountSwitchSafety,
  type SwitchSafetyCheckResult,
  type SwitchTargetMode,
} from "./account-guard.ts";
import {
  hasExplicitCliOrAcpEnvHints,
  hasSafeStateFilesSync,
  isRealDirNoSymlinkSync,
  SURFACE_SCOPED_PLUGIN_DATA_RE,
} from "./app-storage-fast.ts";
import { upsertLocalAccountProfile } from "./account-profiles.ts";
import { syncLocalAccountVaultAndPowertoolsInterop } from "./local-account-switcher.ts";
import { approvedLanOrigin } from "./lan-http.ts";
import { isFlowBucket } from "./bucket-labels.ts";
import {
  computeSessionWatermarkDigest,
  computeStateSealMac,
  decryptE2eeBlob,
  deriveChatRoomKey,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  deriveLocalSealKey,
  deriveSubkeysFromMasterKey,
  encryptE2eeBlob,
  extractActiveIdentitySecurityFields,
  extractConfigSecurityFields,
  extractHookHeartbeatSecurityFields,
  extractHookTriggerSecurityFields,
  extractQuotaStateSecurityFields,
  generateDeviceEd25519KeyPair,
  generateMemberEcdhKeyPair,
  wrapRoomKeyForMember,
  unwrapRoomKeyForMember,
  importEd25519PrivateKeyFromPkcs8,
  sealForOwnerPublicKey,
  sha256Bytes,
  unwrapSecretWithOwnerKey,
  verifyStateSealMac,
} from "./crypto-e2ee.ts";
import {
  ACTIVE_IDENTITY_FILENAME,
  clearRecoveredTamperState as clearRecoveredTamperStateFile,
  clearUpdateTransactionStateSync,
  CORE_CLIENT_VERSION,
  deleteLocalSealKeySync,
  ensureLocalSealKeySync,
  evaluateIncompleteUpdate,
  HOOK_HEARTBEAT_FILENAME,
  readHookHeartbeatSync,
  readLocalSealKeySync,
  readLocalTamperStateSync,
  recordLocalTamperEventSync,
  sealUnsignedLegacyStateFilesSync,
  verifyPluginIntegrity,
  writeLocalSealKeySync,
  type PluginIntegrityResult,
} from "./integrity.ts";
import {
  collectLocalSessionTelemetry,
  readLocalSessionTelemetry,
  saveLocalSessionTelemetry,
  type LocalSessionTelemetrySnapshot,
} from "./local-session-telemetry.ts";
import {
  discoverLocalLanguageServer,
  hasAliveDesktopHubFileSync,
  hasLocalCliDaemonFileSync,
  isRemoteHost,
  missingRemoteLsAuth,
  getUserStatusAndBlindIdentity,
  inspectActiveConversationsAndSwarmTree,
  probeQuotaViaAgyCli,
  readAppStorageAccountInfoSync,
  reconcileFiveHourQuotaWithUserStatus,
  resolveAntigravityAppStoragePath,
  resolveAntigravityCliRootDirs,
  resolveAutostartTargetGeminiHomeSync,
  retrieveUserQuotaSummary,
  tryAutostartCliDaemon,
  type LocalLsConnection,
  type LsClientOptions,
} from "./ls-client.ts";
import {
  readRecentOutboundAuditEntries,
  resolveDefaultOutboundAuditLogPath,
} from "./outbound-auditor.ts";
import {
  convertWirePriceCatalogItems,
  DEFAULT_PRICE_CATALOG,
  loadDynamicPriceCatalog,
  mergePriceCatalog,
  saveDynamicPriceCatalog,
  type PriceCatalogEntry,
} from "./pricing-catalog.ts";
import { getGlobalLsSchemaHealth } from "./protobuf-lite.ts";
import {
  analyzeQuotaCheckpointSegment,
  computeBindingBucketAndFallbackHint,
  computeBucketBurnRateEwma,
  computeEffectiveMemberBudget,
  currentMemberBudget,
  detectShortWindowSpike,
} from "./quota-engine.ts";
import {
  ActiveIdentitySnapshotSchema,
  LocalConfigSchema,
  parseMemberProfileCompat,
  QuotaStateSnapshotSchema,
  SelfBoostReceiptSchema,
  UiLocaleSchema,
  UsageChangeBreakdownSchema,
  type AccountRuntimeMode,
  type ActiveIdentitySnapshot,
  type AgentRosterMember,
  type AgentViolationReportResponse,
  type BucketBurnRateSummary,
  type CalibrationSample,
  type ClientIntegrityPayload,
  type DeviceRefreshFailureReason,
  type IntegrityStatus,
  type LeaseAction,
  type LocalConfig,
  type FamilyLink,
  type LocalSyncHealth,
  type MemberBucketBudgetView,
  type MemberProfileV2,
  type MemberServicePermissions,
  type OutboundAuditEntry,
  type OwnerSealedModelItem,
  type PendingGrantSummary,
  type PendingRefreshJobHint,
  type PolicyViolationAlert,
  type PolicyViolationKind,
  type PoolVerificationSummary,
  type PricingSource,
  type PromptCreditsSample,
  type QuietHoursConfig,
  type QuotaStateSnapshot,
  type ReconciliationBucketStatus,
  type ScannedSurface,
  type SelfBoostBlockingReason,
  type SelfBoostReceipt,
  type SessionWatermarkItem,
  type SlotQueueItem,
  type SpikeAlertState,
  type SyncCoverageReport,
  type UiLocale,
  type UnmonitoredUsageAnalysis,
  type UsageChangeBreakdown,
  type WorkloadKind,
} from "./schemas.ts";
import {
  claimDeviceRefreshJob,
  createAgentChatRoom,
  enrollDeviceWithFamilyHub,
  FamilyHibernatingWsClient,
  fetchAgentChatMessages,
  fetchAgentChatRooms,
  fetchAgentGrants,
  fetchAgentRoster,
  fetchAgentSlotQueue,
  finishDeviceRefreshJob,
  issueAgentWebHandoff,
  sendAgentChatMessage,
  sendAgentGrantVote,
  sendAgentGrantWithdraw,
  sendAgentIdentityProbe,
  sendAgentSlotQueueAction,
  sendAgentViolationReport,
  sendQuotaOverrideRequest,
  sendSignedSelfErase,
  sendStatelessSyncPulse,
  SyncHttpError,
  type HibernatingWsPushCallbacks,
  type RemoteChatMessageRecord,
  type RemoteChatRoomSummary,
  type SyncTransportContext,
} from "./sync-client.ts";
import {
  discoverAntigravityUsageRoots,
  LOCAL_ONLY_ACCOUNT,
  LocalStateDatabase,
  PERSONAL_BYPASS_ACCOUNT,
  scanBrainDirectoryIncremental,
  scanTranscriptIncremental,
  type SwarmTreeBillingSummary,
} from "./transcript-scanner.ts";
import {
  getDefaultVaultProvider,
  type VaultProvider,
} from "./win32-dpapi.ts";
import {
  atomicWriteFileSync,
  defaultFastStateRetryDelays,
  ensureDirSync,
  readBoundedUtf8FileSync,
  safeCopyFileSync,
  WIN32_FS_RETRY_DELAYS_MS,
  withWindowsFsRetrySync,
} from "./win32-fs-safe.ts";

export const MAX_CHAT_PLAINTEXT_CHARS = 1_000;

export interface ResolveRuntimeDirectoriesOptions {
  readonly pluginDataDir?: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  /** Disable legacy copy-migration when caller only wants path calculation. */
  readonly migrateLegacyIfEmpty?: boolean;
  /** Optional additional surface-scoped legacy source dirs to consider if canonical & default legacy are empty. */
  readonly legacySourceDirs?: readonly string[];
}

export interface ResolvedRuntimeDirectories {
  readonly pluginDataDir: string;
  readonly legacyPluginDataDir: string;
  readonly auditFilePath: string;
  readonly migratedFiles: readonly string[];
}

const LEGACY_MIGRATION_STATE_FILES = [
  "config.json",
  "local-state.db",
  "local-state.db-wal",
  "local-state.db-shm",
  "quota-state.json",
  "account-profiles.json",
  "local-seal.key",
  "price-catalog.json",
  ACTIVE_IDENTITY_FILENAME,
] as const;

/**
 * Resolves the unified canonical user-level `${PLUGIN_DATA}` directory (`P1-L3`):
 * - Explicit `pluginDataDir` option takes precedence;
 * - Else `AGY_FC_DATA_DIR_OVERRIDE` or `AGY_FC_STATE_DIR` env var;
 * - Else canonical OS state directory:
 *   - Windows: `%LOCALAPPDATA%\agy-family-control\state`
 *   - macOS: `~/Library/Application Support/agy-family-control/state`
 *   - Linux: `${XDG_STATE_HOME:-~/.local/state}/agy-family-control`
 */
export function resolveCanonicalPluginDataDir(
  opts?: ResolveRuntimeDirectoriesOptions,
): string {
  if (typeof opts?.pluginDataDir === "string" && opts.pluginDataDir.trim().length > 0) {
    return path.resolve(opts.pluginDataDir.trim());
  }
  const env = opts?.env ?? process.env;
  const override = env.AGY_FC_DATA_DIR_OVERRIDE?.trim() || env.AGY_FC_STATE_DIR?.trim();
  if (override) {
    return path.resolve(override);
  }
  const platform = opts?.platform ?? process.platform;
  const home = opts?.userHomeDir || (platform === "win32" ? env.USERPROFILE?.trim() : env.HOME?.trim()) || os.homedir();
  if (platform === "win32") {
    const localAppData =
      opts?.localAppDataDir ||
      env.LOCALAPPDATA?.trim() ||
      path.join(home, "AppData", "Local");
    return path.join(localAppData, "agy-family-control", "state");
  }
  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", "agy-family-control", "state");
  }
  const xdgState =
    env.XDG_STATE_HOME && path.isAbsolute(env.XDG_STATE_HOME.trim())
      ? env.XDG_STATE_HOME.trim()
      : path.join(home, ".local", "state");
  return path.join(xdgState, "agy-family-control");
}

function migrateLegacyPluginDataIfCanonicalEmpty(
  canonicalDir: string,
  legacyDir: string,
): string[] {
  const migrated: string[] = [];
  if (!legacyDir || !path.isAbsolute(legacyDir)) {
    return migrated;
  }
  if (path.resolve(canonicalDir).toLowerCase() === path.resolve(legacyDir).toLowerCase()) {
    return migrated;
  }
  if (!isRealDirNoSymlinkSync(legacyDir)) {
    return migrated;
  }
  // Only run one-time copy-migration when canonical dir does not yet have config.json, quota-state.json, or local-state.db
  if (
    fs.existsSync(path.join(canonicalDir, "config.json")) ||
    fs.existsSync(path.join(canonicalDir, "quota-state.json")) ||
    fs.existsSync(path.join(canonicalDir, "local-state.db"))
  ) {
    return migrated;
  }

  let legacyEntries: string[] = [];
  try {
    legacyEntries = fs.readdirSync(legacyDir);
  } catch {
    return migrated;
  }
  const candidates = new Set<string>();
  for (const name of LEGACY_MIGRATION_STATE_FILES) {
    if (legacyEntries.includes(name)) {
      candidates.add(name);
    }
  }
  for (const name of legacyEntries) {
    if (/^chat-[0-9a-f]{64}\.dpapi$/i.test(name)) {
      candidates.add(name);
    }
  }
  if (candidates.size === 0) {
    return migrated;
  }

  ensureDirSync(canonicalDir);
  for (const fileName of candidates) {
    const src = path.join(legacyDir, fileName);
    const dst = path.join(canonicalDir, fileName);
    if (fs.existsSync(dst)) {
      continue;
    }
    try {
      const stat = fs.lstatSync(src, { throwIfNoEntry: false });
      if (stat && stat.isFile() && !stat.isSymbolicLink()) {
        safeCopyFileSync(src, dst);
        migrated.push(fileName);
      }
    } catch {
      // Best-effort non-destructive migration
    }
  }
  return migrated;
}

/**
 * Resolves unified runtime directories and performs automatic one-time non-destructive copy-migration
 * from legacy `~/.gemini/antigravity/plugin_data/agy-family-control` (or a populated redirected
 * surface-scoped `PLUGIN_DATA` source such as Remote-SSH, T3 Code, Orca, or custom `GEMINI_HOME`)
 * when the canonical state dir is empty.
 */
export function resolveRuntimeDirectories(
  opts?: ResolveRuntimeDirectoriesOptions,
): ResolvedRuntimeDirectories {
  const env = opts?.env ?? process.env;
  const platform = opts?.platform ?? process.platform;
  const envHome =
    platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  const home = opts?.userHomeDir || envHome || os.homedir();
  const pluginDataDir = resolveCanonicalPluginDataDir(opts);
  const legacyPluginDataDir = path.join(
    home,
    ".gemini",
    "antigravity",
    "plugin_data",
    "agy-family-control",
  );
  const shouldMigrate =
    opts?.migrateLegacyIfEmpty !== false && !opts?.pluginDataDir;
  let migratedFiles: string[] = [];
  if (shouldMigrate) {
    migratedFiles = migrateLegacyPluginDataIfCanonicalEmpty(
      pluginDataDir,
      legacyPluginDataDir,
    );
    if (migratedFiles.length === 0) {
      const extraSources: string[] = [];
      for (const explicitSrc of opts?.legacySourceDirs ?? []) {
        if (typeof explicitSrc === "string" && explicitSrc.trim().length > 0) {
          extraSources.push(explicitSrc.trim());
        }
      }
      for (const envCandidate of [
        env.AGY_FC_ORIGINAL_PLUGIN_DATA,
        env.AGY_FC_PLUGIN_DATA,
        env.PLUGIN_DATA,
      ]) {
        if (
          typeof envCandidate === "string" &&
          envCandidate.trim().length > 0 &&
          SURFACE_SCOPED_PLUGIN_DATA_RE.test(envCandidate.trim())
        ) {
          extraSources.push(envCandidate.trim());
        }
      }
      for (const candidate of extraSources) {
        if (!path.isAbsolute(candidate) || !hasSafeStateFilesSync(candidate)) {
          continue;
        }
        migratedFiles = migrateLegacyPluginDataIfCanonicalEmpty(
          pluginDataDir,
          path.resolve(candidate),
        );
        if (migratedFiles.length > 0) {
          break;
        }
      }
    }
  }

  const effectiveEnv = opts?.localAppDataDir
    ? { ...env, LOCALAPPDATA: opts.localAppDataDir }
    : env;
  const auditFilePath = resolveDefaultOutboundAuditLogPath(effectiveEnv, {
    platform: opts?.platform,
    userHomeDir: home,
  });

  return {
    pluginDataDir,
    legacyPluginDataDir,
    auditFilePath,
    migratedFiles,
  };
}

export interface FamilyControlRuntimeOptions {
  readonly pluginDataDir?: string;
  readonly pluginRootDir?: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly vaultProvider?: VaultProvider;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly allowLocalhostHttp?: boolean;
  /**
   * Enable persistent Hibernating WebSocket connection (`B-10`).
   * MUST remain `false` (default) for short-lived hook/detached processes; set `true` ONLY in long-lived hosts (Sidecar/MCP).
   */
  readonly enableRealtimeWs?: boolean;
}

export interface IdentityWatcherOptions {
  readonly activePollMs?: number;
  readonly idlePollMs?: number;
  readonly debounceMs?: number;
  readonly onIdentityChanged?: (
    next: ActiveIdentitySnapshot,
    prev: ActiveIdentitySnapshot | null,
  ) => void;
}

export interface DecryptedRosterMember extends AgentRosterMember {
  readonly profile: MemberProfileV2;
  readonly nickname: string;
  readonly emailMasked: string;
  readonly permissions: MemberServicePermissions;
  readonly tags: string[];
}

export interface DecryptedFamilyRoster {
  readonly serverTimeMs: number;
  readonly familyId: string;
  readonly policyRevision: number;
  readonly members: DecryptedRosterMember[];
  readonly reconciliation: ReconciliationBucketStatus[];
  readonly unmonitoredAnalysis: UnmonitoredUsageAnalysis | null;
  readonly recentViolations: PolicyViolationAlert[];
}

export interface RuntimeLeaseActionInput {
  readonly op: "none" | "acquire" | "renew" | "release";
  readonly leaseId?: string;
  readonly bucketId?: string;
  readonly workloadKind?: WorkloadKind;
  readonly estBurnPpmPerMin?: number;
  readonly estimatedTokens?: number;
  readonly ttlMs?: number;
  readonly expiresAtMs?: number;
  readonly e2eeHintBlob?: string | null;
}

export interface PolicyUpdatePatch {
  readonly locale?: UiLocale;
  readonly zeroCreditBurnEnabled?: boolean;
  readonly economyAutopilotEnabled?: boolean;
  readonly autoDowngradeSwarmModel?: boolean;
  readonly economyTargetModel?: string;
  readonly fallbackModel?: string;
  readonly economyAutoActivateBelowPpm?: number;
  readonly swarmPreflightMinRemainingPpm?: number;
  readonly longTaskGuardEnabled?: boolean;
  readonly composerHudEnabled?: boolean;
  readonly composerLocalStatsEnabled?: boolean;
  readonly composerCoexistCompact?: boolean;
  readonly sidebarAccountSwitcherEnabled?: boolean;
  readonly votePopupEnabled?: boolean;
  readonly experimentalLocalColdVaultSwap?: boolean;
  readonly switchTier3ExperimentalEnabled?: boolean;
  readonly personalAccountBlindIds?: string[];
  readonly knownFamilyAccountBlindIds?: string[];
  readonly proxyUrl?: string | null;
  readonly reportingPaused?: boolean;
  readonly cnyRate?: number;
  readonly quietHours?: QuietHoursConfig;
  readonly swarmTreeCostCapMicroUsd?: number | null;
  readonly privacyBlurEnabled?: boolean;
  readonly softWarn80Ppm?: number;
  readonly sprintWarn95Ppm?: number;
  readonly hardBlock100Ppm?: number;
  readonly runawayLoopHardCapPpm?: number;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX64_RE = /^[0-9a-f]{64}$/;

function isValidUrlString(val: unknown): val is string {
  if (typeof val !== "string" || !val.trim()) return false;
  try {
    new URL(val);
    return true;
  } catch {
    return false;
  }
}

function normalizeRuntimeLeaseAction(
  input: RuntimeLeaseActionInput | LeaseAction | undefined,
  buckets: readonly { bucketId: string; window: string }[],
): LeaseAction {
  if (!input || input.op === "none") {
    return { op: "none" };
  }
  const defaultBucket =
    buckets.find((b) => b.bucketId === "3p-5h")?.bucketId ??
    buckets.find((b) => b.window === "5h")?.bucketId ??
    "3p-5h";

  if (input.op === "release") {
    return {
      op: "release",
      ...(input.leaseId ? { leaseId: input.leaseId } : {}),
      ...(input.bucketId ? { bucketId: input.bucketId } : {}),
    };
  }

  const estimatedTokens =
    "estimatedTokens" in input && typeof input.estimatedTokens === "number"
      ? input.estimatedTokens
      : undefined;
  const estBurnPpmPerMin =
    typeof input.estBurnPpmPerMin === "number" &&
    Number.isFinite(input.estBurnPpmPerMin)
      ? Math.max(0, Math.round(input.estBurnPpmPerMin))
      : estimatedTokens && estimatedTokens > 0
        ? Math.max(1_000, Math.min(100_000, Math.round(estimatedTokens / 100)))
        : 0;

  return {
    op: input.op,
    leaseId: input.leaseId ?? randomUUID(),
    bucketId: input.bucketId ?? defaultBucket,
    workloadKind: input.workloadKind ?? "heavy_swarm",
    estBurnPpmPerMin,
    ...(typeof input.ttlMs === "number" ? { ttlMs: input.ttlMs } : {}),
    ...(typeof input.expiresAtMs === "number"
      ? { expiresAtMs: input.expiresAtMs }
      : {}),
    ...(input.e2eeHintBlob !== undefined
      ? { e2eeHintBlob: input.e2eeHintBlob }
      : {}),
  };
}

function createInitialQuotaSnapshot(config: LocalConfig): QuotaStateSnapshot {
  const nowMs = Date.now();
  return QuotaStateSnapshotSchema.parse({
    schemaVersion: 2,
    locale: config.locale,
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: 0,
    grantsUpdatedAtMs: null,
    lsVersion: null,
    mode: config.familyId && config.hubApiBaseUrl ? "signed_out" : "local_only",
    activeAccountBlindId: null,
    confirmedAccountFingerprint: null,
    pendingSwitch: false,
    storageUnverified: false,
    reportingPaused: config.reportingPaused,
    inFlightReservedPpm: 0,
    promptCreditsUnexpectedDrop: false,
    previousAvailablePromptCredits: null,
    zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
    zeroCreditBurnLocked: false,
    lockedBuckets: [],
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
    economyTargetModel: config.economyTargetModel,
    swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
    softWarn80Ppm: config.softWarn80Ppm,
    sprintWarn95Ppm: config.sprintWarn95Ppm,
    hardBlock100Ppm: config.hardBlock100Ppm,
    runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
    ...(config.quietHours ? { quietHours: config.quietHours } : {}),
    composerHudEnabled: config.composerHudEnabled,
    composerLocalStatsEnabled: config.composerLocalStatsEnabled,
    composerCoexistCompact: config.composerCoexistCompact,
    sidebarAccountSwitcherEnabled: config.sidebarAccountSwitcherEnabled,
    votePopupEnabled: config.votePopupEnabled,
    credits: null,
    buckets: [],
    myBucketBudgets: [],
    peerActiveLeases: [],
    reconciliation: [],
    pendingGrants: [],
    slotQueue: [],
    unreadChatCount: 0,
    syncHealth: {
      lastSuccessAtMs: null,
      lastAttemptAtMs: null,
      lastErrorCode: null,
      pendingQueueCount: 0,
      consecutiveFailures: 0,
      clockOffsetMs: config.clockOffsetMs,
      proxyActive: Boolean(config.proxyUrl),
    },
    lsSchemaHealth: getGlobalLsSchemaHealth(),
    bindingBucketId: null,
    geminiFallbackHint: null,
    spikeAlert: null,
    swarmTreeRollups: [],
    configWarning: config.lastConfigSalvageWarning ?? null,
  });
}

const RESET_WINDOW_HYSTERESIS_MS = 5 * 60_000;
const ATTEST_NONCE_FILENAME = "attest-nonce.json";
const SYNC_PULSE_LOCK_FILENAME = ".sync-pulse.lock";
const SYNC_PULSE_LOCK_STALE_MS = 20_000;
const SYNC_PULSE_LOCK_MAX_WAIT_MS = 10_000;
const COALESCED_PULSE_RECENT_MS = 2_000;

/** Module-level in-process pulse mutex keyed by canonical `pluginDataDir` so concurrent runtime instances never collide on attestation nonces. */
const inProcessPulseLocks = new Map<string, Promise<void>>();

function isSameResetWindowMs(
  aMs: number | null | undefined,
  bMs: number | null | undefined,
): boolean {
  if (
    typeof aMs !== "number" ||
    typeof bMs !== "number" ||
    !Number.isFinite(aMs) ||
    !Number.isFinite(bMs)
  ) {
    return false;
  }
  return Math.abs(aMs - bMs) <= RESET_WINDOW_HYSTERESIS_MS;
}

function resolveMemberEffectiveCeilingPpm(
  budget: MemberBucketBudgetView,
  nowMs: number,
): number {
  if (
    typeof budget.effectiveCeilingPpm === "number" &&
    Number.isFinite(budget.effectiveCeilingPpm)
  ) {
    return Math.max(0, Math.min(1_000_000, Math.round(budget.effectiveCeilingPpm)));
  }
  return computeEffectiveMemberBudget({
    bucketId: budget.bucketId,
    windowResetAtMs: budget.windowResetAtMs,
    nowMs,
    allocatedPpm: budget.allocatedPpm,
    burstMaxPpm: budget.burstMaxPpm,
    tailBurstMaxPpm: budget.tailBurstMaxPpm,
    tailPoolFloorPpm: budget.tailPoolFloorPpm,
    tailWindowMinutes: budget.tailWindowMinutes,
    tailReleaseActive: budget.tailReleaseActive,
    approvedExtraPpm: budget.approvedExtraPpm,
    myUsedPpm: budget.myUsedPpm,
    poolOfficialRemainingPpm: budget.poolOfficialRemainingPpm,
    elasticFreezeFloorPpm: budget.elasticFreezeFloorPpm,
    serverElasticFrozen: budget.elasticFrozen,
  }).effectiveCeilingPpm;
}

function isProcessAliveRuntime(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

export interface UsageChangeExplanationFactor {
  readonly kind: "new_steps" | "late_backfill" | "pricing_revaluation" | "ceiling_change";
  readonly deltaPpm: number;
  readonly labelZh: string;
  readonly labelEn: string;
}

export interface UsageChangeExplanation {
  readonly ok: boolean;
  readonly bucketId: string | null;
  readonly breakdown: UsageChangeBreakdown | null;
  readonly allBreakdowns: UsageChangeBreakdown[];
  readonly factors: UsageChangeExplanationFactor[];
  readonly summaryZh: string;
  readonly summaryEn: string;
}

export interface RequestQuotaOverrideResult {
  readonly requested: boolean;
  readonly grantId?: string;
  readonly message: string;
  readonly boostStatus?:
    | "usable_now"
    | "weekly_exhausted"
    | "pool_exhausted"
    | "restricted"
    | "pending_readback"
    | "sample_stale"
    | "unavailable";
  readonly usableNow?: boolean;
  readonly blockingReason?: SelfBoostBlockingReason;
  readonly sampleStale?: boolean;
  readonly boostConsumed?: boolean;
  readonly sampleAgeMs?: number;
  readonly receipt?: SelfBoostReceipt | null;
}

export interface ExecuteDeviceRefreshJobResult {
  readonly ok: boolean;
  readonly claimed: boolean;
  readonly status: "completed" | "failed" | "expired" | "no_job" | "not_enrolled" | "unsupported";
  readonly jobId?: string;
  readonly claimId?: string;
  readonly failureReason?: DeviceRefreshFailureReason;
  readonly sampleObservedAtMs?: number | null;
  readonly syncedAtMs?: number | null;
}

interface CachedCryptoMaterial {
  readonly cacheKey: string;
  readonly kBlind: webcrypto.CryptoKey | null;
  readonly kE2ee: webcrypto.CryptoKey | null;
  readonly kChatBase: webcrypto.CryptoKey | null;
  readonly devicePseudonymKey: webcrypto.CryptoKey;
  readonly ed25519PrivateKey: webcrypto.CryptoKey | null;
  readonly kSeal: Buffer;
}

/**
 * Central User-Mode Runtime Orchestrator for `agy-family-control` (`packages/core/src/runtime.ts`).
 * Shared across `mcp-app` (`server.ts`), Sidecar, and detached lifecycle hook workers (`sync-detached.ts`).
 */
export class FamilyControlRuntime {
  public readonly pluginDataDir: string;
  public readonly configPath: string;
  public readonly snapshotPath: string;
  public readonly activeIdentityPath: string;
  public readonly accountProfilesPath: string;
  public readonly auditFilePath: string;
  private readonly attestNoncePath: string;
  private readonly syncPulseLockPath: string;
  private readonly opts: FamilyControlRuntimeOptions;
  private readonly vault: VaultProvider;
  private stateDbInstance: LocalStateDatabase | null = null;
  private readonly wsClient = new FamilyHibernatingWsClient();
  private cachedCrypto: CachedCryptoMaterial | null = null;
  private readonly chatDeviceKeyCache = new Map<
    string,
    {
      privateKey: webcrypto.CryptoKey;
      publicJwk: string;
      mtimeMs: number;
      size: number;
    }
  >();
  private readonly chatRoomKeyCache = new Map<string, webcrypto.CryptoKey>();
  private knownPolicyRevision = 0;
  private lastLocalPruneAtMs = 0;
  private lastWalCheckpointAtMs = 0;
  private wsConnectedAccountBlindId: string | null = null;
  private wsGeneration: number | null = null;
  private identityFsWatcher: fs.FSWatcher | null = null;
  private cliDaemonFsWatchers: fs.FSWatcher[] = [];
  private identityDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private identityPollTimer: ReturnType<typeof setTimeout> | null = null;
  private identityWatcherRunning = false;
  private identityProbePromise: Promise<ActiveIdentitySnapshot> | null = null;
  private identityProbeRerunRequested = false;
  private lastIdentityActivityAtMs = 0;
  private lastRemoteRefreshMs = 0;
  private lastPolicyWsRefreshMs = 0;

  constructor(options: FamilyControlRuntimeOptions = {}) {
    this.opts = options;
    const dirs = resolveRuntimeDirectories({
      pluginDataDir: options.pluginDataDir,
      localAppDataDir: options.localAppDataDir,
      userHomeDir: options.userHomeDir,
      env: options.env,
    });
    this.pluginDataDir = dirs.pluginDataDir;
    ensureDirSync(this.pluginDataDir);
    this.configPath = path.join(this.pluginDataDir, "config.json");
    this.snapshotPath = path.join(this.pluginDataDir, "quota-state.json");
    this.activeIdentityPath = path.join(this.pluginDataDir, ACTIVE_IDENTITY_FILENAME);
    this.accountProfilesPath = path.join(this.pluginDataDir, "account-profiles.json");
    this.attestNoncePath = path.join(this.pluginDataDir, ATTEST_NONCE_FILENAME);
    this.syncPulseLockPath = path.join(this.pluginDataDir, SYNC_PULSE_LOCK_FILENAME);
    this.auditFilePath = dirs.auditFilePath;
    this.vault = options.vaultProvider ?? getDefaultVaultProvider();
  }

  private readLatestAttestNonceMeta(
    familyId: string | null,
    deviceId: string,
  ): { nonce: string; updatedAtMs: number; accountBlindId: string | null } | null {
    if (!familyId) return null;
    try {
      const content = readBoundedUtf8FileSync(
        this.attestNoncePath,
        16 * 1024,
        defaultFastStateRetryDelays(),
      );
      if (content === null) return null;
      const parsed = JSON.parse(content) as {
        familyId?: unknown;
        deviceId?: unknown;
        nonce?: unknown;
        updatedAtMs?: unknown;
        accountBlindId?: unknown;
      } | null;
      if (
        parsed &&
        parsed.familyId === familyId &&
        parsed.deviceId === deviceId &&
        typeof parsed.nonce === "string" &&
        parsed.nonce.length > 0 &&
        parsed.nonce.length <= 128
      ) {
        return {
          nonce: parsed.nonce,
          updatedAtMs:
            typeof parsed.updatedAtMs === "number" && Number.isFinite(parsed.updatedAtMs)
              ? Math.trunc(parsed.updatedAtMs)
              : 0,
          accountBlindId:
            typeof parsed.accountBlindId === "string" ? parsed.accountBlindId : null,
        };
      }
    } catch {
      // Fall through
    }
    return null;
  }

  private readLatestAttestNonce(
    familyId: string | null,
    deviceId: string,
    fallbackNonce: string | null,
  ): string | null {
    const meta = this.readLatestAttestNonceMeta(familyId, deviceId);
    if (meta) {
      return meta.nonce;
    }
    const storedNonce = this.readStoredSnapshot()?.nextAttestNonce;
    if (typeof storedNonce === "string" && storedNonce.length > 0 && storedNonce.length <= 128) {
      return storedNonce;
    }
    return fallbackNonce;
  }

  private writeLatestAttestNonce(
    familyId: string | null,
    deviceId: string,
    nonce: string | null,
    accountBlindId?: string | null,
  ): void {
    if (!familyId) return;
    try {
      if (!nonce) {
        if (fs.existsSync(this.attestNoncePath)) {
          fs.unlinkSync(this.attestNoncePath);
        }
        return;
      }
      atomicWriteFileSync(
        this.attestNoncePath,
        JSON.stringify({
          familyId,
          deviceId,
          nonce,
          ...(accountBlindId ? { accountBlindId } : {}),
          updatedAtMs: Date.now(),
        }),
      );
    } catch {
      // Non-fatal nonce cache write
    }
  }

  private clearLatestAttestNonce(): void {
    try {
      if (fs.existsSync(this.attestNoncePath)) {
        fs.unlinkSync(this.attestNoncePath);
      }
    } catch {
      // Ignore missing file
    }
  }

  /**
   * Serializes `/api/v1/sync/pulse` both in-process AND across processes (MCP + Sidecar + Hook)
   * so overlapping pulses never race on `attestReplyNonce` (`nonce_missing` / `nonce_wrong`).
   */
  private async withSerializedSyncPulse<T>(
    fn: (lockInfo: { readonly waitedOnPeer: boolean; readonly fileLockAcquired: boolean }) => Promise<T>,
  ): Promise<T> {
    const dirKey = path.resolve(this.pluginDataDir).toLowerCase();
    const prevChain = inProcessPulseLocks.get(dirKey) ?? Promise.resolve();
    let releaseInProcess!: () => void;
    const currentGate = new Promise<void>((resolve) => {
      releaseInProcess = resolve;
    });
    const nextChain = prevChain.catch(() => {}).then(() => currentGate);
    inProcessPulseLocks.set(dirKey, nextChain);

    await prevChain.catch(() => {});

    const lockPath = this.syncPulseLockPath;
    const token = `${process.pid}-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const deadlineMs = Date.now() + SYNC_PULSE_LOCK_MAX_WAIT_MS;
    let fileLockAcquired = false;
    let waitedCrossProcess = false;

    const tryCreateLock = (): boolean => {
      try {
        ensureDirSync(path.dirname(lockPath));
        const fd = fs.openSync(lockPath, "wx");
        try {
          fs.writeSync(
            fd,
            JSON.stringify({ pid: process.pid, acquiredAtMs: Date.now(), token }),
            0,
            "utf8",
          );
        } finally {
          fs.closeSync(fd);
        }
        return true;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === "EEXIST") return false;
        // Directory unwritable -> fail-open with in-process serialization only
        return true;
      }
    };

    while (Date.now() < deadlineMs) {
      if (tryCreateLock()) {
        fileLockAcquired = true;
        break;
      }
      waitedCrossProcess = true;
      // Reclaim stale lock (>20s or dead PID)
      let stale = false;
      try {
        const raw = fs.readFileSync(lockPath, "utf8");
        const parsed = JSON.parse(raw) as { pid?: unknown; acquiredAtMs?: unknown } | null;
        const acquiredAt =
          typeof parsed?.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs)
            ? parsed.acquiredAtMs
            : fs.statSync(lockPath).mtimeMs;
        const pid =
          typeof parsed?.pid === "number" && Number.isInteger(parsed.pid) ? parsed.pid : null;
        if (
          Date.now() - acquiredAt > SYNC_PULSE_LOCK_STALE_MS ||
          (pid !== null && pid !== process.pid && !isProcessAliveRuntime(pid))
        ) {
          stale = true;
        }
      } catch {
        try {
          if (Date.now() - fs.statSync(lockPath).mtimeMs > SYNC_PULSE_LOCK_STALE_MS) {
            stale = true;
          }
        } catch {
          stale = true;
        }
      }
      if (stale) {
        try {
          fs.unlinkSync(lockPath);
        } catch {
          // Ignore racing unlink
        }
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, 25 + Math.floor(Math.random() * 35)));
    }

    const waitedOnPeer = waitedCrossProcess || !fileLockAcquired;
    try {
      return await fn({ waitedOnPeer, fileLockAcquired });
    } finally {
      if (fileLockAcquired) {
        try {
          if (fs.existsSync(lockPath)) {
            const currentContent = fs.readFileSync(lockPath, "utf8");
            if (currentContent.includes(token)) {
              fs.unlinkSync(lockPath);
            }
          }
        } catch {
          // Already cleaned up
        }
      }
      releaseInProcess();
      if (inProcessPulseLocks.get(dirKey) === nextChain) {
        inProcessPulseLocks.delete(dirKey);
      }
    }
  }

  private resolvePluginRootDir(): string | null {
    const env = this.opts.env ?? process.env;
    const cand =
      this.opts.pluginRootDir ?? env.AGY_FC_PLUGIN_ROOT ?? env.PLUGIN_ROOT ?? null;
    if (typeof cand === "string" && cand.trim().length > 0) {
      return path.resolve(cand.trim());
    }
    return null;
  }

  private getStateDb(): LocalStateDatabase {
    if (!this.stateDbInstance) {
      this.stateDbInstance = new LocalStateDatabase(this.pluginDataDir);
    }
    return this.stateDbInstance;
  }

  public close(): void {
    this.stopIdentityWatcher();
    this.stopRealtimeWs();
    this.invalidateCryptoCache();
    if (this.stateDbInstance) {
      this.stateDbInstance.close();
      this.stateDbInstance = null;
    }
  }

  private isExplicitCliEnv(lsOptions: LsClientOptions): boolean {
    return hasExplicitCliOrAcpEnvHints(lsOptions.env ?? process.env);
  }

  /**
   * Resolves a live LS connection once and classifies whether it acts as an authoritative
   * standalone session (`cli_daemon`, headless/CLI-env `env`, or `remote`) without requiring
   * Desktop `app_storage.json`. Preserves Desktop `hub_*.json` precedence & conflict checks!
   * When `allowAutostartCliDaemon` is enabled and no LS is found on a headless CLI/ACP/Remote
   * host with a shared `~/.gemini/antigravity-cli` OAuth token or unambiguous T3 `<64-hex>`
   * slot OAuth token, lazily starts `agy server start` under an atomic 60s cooldown lock and
   * polls up to 2.5s so Turn 1 connects cleanly.
   */
  private async resolveStandaloneLsSession(
    lsOptions: LsClientOptions = this.getLsOptions(),
    preReadDesktopFp?: string | null,
    options?: { readonly allowAutostartCliDaemon?: boolean },
  ): Promise<{
    readonly conn: LocalLsConnection | null;
    readonly standaloneKind: "cli_daemon" | "env_headless" | "remote" | null;
    readonly fingerprint: string | null;
    readonly mtimeMs: number | null;
  }> {
    const desktopFp =
      preReadDesktopFp !== undefined
        ? preReadDesktopFp
        : readAppStorageAccountInfoSync(lsOptions).localIdentityFingerprint;
    let conn = await discoverLocalLanguageServer(lsOptions);
    const env = lsOptions.env ?? process.env;
    const remoteHost = !desktopFp && isRemoteHost(lsOptions);

    if (
      conn === null &&
      options?.allowAutostartCliDaemon === true &&
      env.AGY_FC_AUTOSTART_CLI_DAEMON !== "0" &&
      !hasAliveDesktopHubFileSync(lsOptions) &&
      !hasLocalCliDaemonFileSync(lsOptions) &&
      (hasExplicitCliOrAcpEnvHints(env) || isRemoteHost(lsOptions)) &&
      resolveAutostartTargetGeminiHomeSync(lsOptions) !== null
    ) {
      conn = await tryAutostartCliDaemon({
        pluginDataDir: this.pluginDataDir,
        lsOptions,
      });
    }

    if (!conn) {
      return {
        conn: null,
        standaloneKind: remoteHost ? "remote" : null,
        fingerprint: null,
        mtimeMs: null,
      };
    }

    const isCliDaemon =
      conn.source === "cli_daemon" && !hasAliveDesktopHubFileSync(lsOptions);
    const isHeadlessEnv =
      conn.source === "env" &&
      !remoteHost &&
      (!desktopFp || (this.isExplicitCliEnv(lsOptions) && !hasAliveDesktopHubFileSync(lsOptions)));

    const standaloneKind: "cli_daemon" | "env_headless" | "remote" | null = isCliDaemon
      ? "cli_daemon"
      : isHeadlessEnv
        ? "env_headless"
        : remoteHost
          ? "remote"
          : null;

    if (!standaloneKind) {
      return {
        conn,
        standaloneKind: null,
        fingerprint: desktopFp,
        mtimeMs: null,
      };
    }

    const status = await getUserStatusAndBlindIdentity(conn, { lsOptions }).catch(() => null);
    if (!status) {
      return {
        conn,
        standaloneKind,
        fingerprint: null,
        mtimeMs: isCliDaemon ? (conn.sourceMtimeMs ?? null) : null,
      };
    }
    return {
      conn,
      standaloneKind,
      fingerprint: status.signedIn ? status.localIdentityFingerprint : null,
      mtimeMs: isCliDaemon ? (conn.sourceMtimeMs ?? null) : null,
    };
  }

  private async resolveLiveIdentitySession(
    lsOptions: LsClientOptions = this.getLsOptions(),
    preReadDesktopFp?: string | null,
    options?: { readonly allowAutostartCliDaemon?: boolean },
  ) {
    return this.resolveStandaloneLsSession(lsOptions, preReadDesktopFp, options);
  }

  /**
   * Direct mid-refresh TOCTOU verification on an already-discovered standalone LS connection
   * (avoids re-scanning Desktop `hub_*.json` directories 3-4x per sync pulse).
   */
  private async verifyStandaloneSessionStillMatches(params: {
    conn: LocalLsConnection | null;
    standaloneKind: "cli_daemon" | "env_headless" | "remote" | null;
    expectedFingerprint: string | null;
    lsOptions: LsClientOptions;
  }): Promise<boolean> {
    const { conn, standaloneKind, expectedFingerprint, lsOptions } = params;
    if (!standaloneKind || !expectedFingerprint) {
      return true;
    }
    if (!conn) {
      return false;
    }
    if (standaloneKind === "cli_daemon") {
      if (conn.pid !== null && !isProcessAliveRuntime(conn.pid)) {
        return false;
      }
      if (hasAliveDesktopHubFileSync(lsOptions)) {
        return false;
      }
    } else if (standaloneKind === "env_headless") {
      if (hasAliveDesktopHubFileSync(lsOptions)) {
        return false;
      }
    }
    const status = await getUserStatusAndBlindIdentity(conn, { lsOptions }).catch(() => null);
    return Boolean(status?.signedIn && status.localIdentityFingerprint === expectedFingerprint);
  }

  private getLsOptions(): LsClientOptions {
    return {
      env: this.opts.env ?? process.env,
      userHomeDir: this.opts.userHomeDir,
      appDataDir: this.opts.appDataDir,
      localAppDataDir: this.opts.localAppDataDir,
      fetchImpl: this.opts.fetchImpl,
    };
  }

  /**
   * Loads `config.json` strictly, backing up to `config.json.bak` and salvaging critical binding fields
   * (`deviceId`, `familyId`, `hubApiBaseUrl`, etc.) with a visible warning instead of silently unbinding (`B-20`)!
   */
  public loadOrCreateConfig(): LocalConfig {
    let configText: string | null = null;
    let configMissing = false;
    try {
      configText = withWindowsFsRetrySync(
        () => fs.readFileSync(this.configPath, "utf8"),
        process.platform === "win32" ? WIN32_FS_RETRY_DELAYS_MS : [],
      );
    } catch (readErr) {
      const code = (readErr as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") {
        configMissing = true;
      } else {
        // Never overwrite an enrolled `config.json` with a fresh random `deviceId` when an OS/AV/DLP lock prevented reading it!
        throw readErr;
      }
    }

    if (!configMissing && configText !== null) {
      try {
        const raw = JSON.parse(configText.replace(/^\uFEFF/, ""));
        const parsed = LocalConfigSchema.parse(raw);
        if (parsed.knownPolicyRevision > this.knownPolicyRevision) {
          this.knownPolicyRevision = parsed.knownPolicyRevision;
        }
        return parsed;
      } catch (err) {
        // Backup corrupted or incompatible config.json -> config.json.bak before salvaging (`B-20`)
        try {
          safeCopyFileSync(this.configPath, `${this.configPath}.bak`);
        } catch {
          // Best-effort backup
        }
        let rawObj: Record<string, unknown> | null = null;
        try {
          const parsedAny = JSON.parse(configText.replace(/^\uFEFF/, "")) as unknown;
          if (parsedAny && typeof parsedAny === "object" && !Array.isArray(parsedAny)) {
            rawObj = parsedAny as Record<string, unknown>;
          }
        } catch {
          rawObj = null;
        }

        const salvagedDeviceId =
          typeof rawObj?.deviceId === "string" && UUID_RE.test(rawObj.deviceId)
            ? rawObj.deviceId
            : randomUUID();
        const salvagedFamilyId =
          typeof rawObj?.familyId === "string" && UUID_RE.test(rawObj.familyId)
            ? rawObj.familyId
            : null;
        const salvagedHubUrl = isValidUrlString(rawObj?.hubApiBaseUrl)
          ? rawObj.hubApiBaseUrl
          : null;
        const salvagedDashUrl = isValidUrlString(rawObj?.dashboardBaseUrl)
          ? rawObj.dashboardBaseUrl
          : null;
        const salvagedLocale: UiLocale =
          rawObj?.locale === "en" ? "en" : "zh-CN";
        const salvagedPersonal = Array.isArray(rawObj?.personalAccountBlindIds)
          ? rawObj.personalAccountBlindIds.filter(
              (x): x is string => typeof x === "string" && HEX64_RE.test(x),
            ).slice(0, 32)
          : [];
        const salvagedKnownFamily = Array.isArray(rawObj?.knownFamilyAccountBlindIds)
          ? rawObj.knownFamilyAccountBlindIds.filter(
              (x): x is string => typeof x === "string" && HEX64_RE.test(x),
            ).slice(0, 16)
          : [];
        const salvagedProxyUrl =
          typeof rawObj?.proxyUrl === "string" && rawObj.proxyUrl.length <= 256
            ? rawObj.proxyUrl
            : null;

        const errSummary =
          err instanceof Error ? err.message.slice(0, 120) : "schema_validation_failed";
        const warningMsg = `config.json salvaged (backup saved to config.json.bak): ${errSummary}`.slice(
          0,
          256,
        );

        const salvaged = LocalConfigSchema.parse({
          schemaVersion: 2,
          locale: salvagedLocale,
          deviceId: salvagedDeviceId,
          familyId: salvagedFamilyId,
          hubApiBaseUrl: salvagedHubUrl,
          dashboardBaseUrl: salvagedDashUrl,
          personalAccountBlindIds: salvagedPersonal,
          knownFamilyAccountBlindIds: salvagedKnownFamily,
          proxyUrl: salvagedProxyUrl,
          lastConfigSalvageWarning: warningMsg,
        });
        const sealKey = this.getCachedOrDiskSealKey();
        const toWrite = sealKey
          ? LocalConfigSchema.parse({
              ...salvaged,
              sealMac: computeStateSealMac(
                sealKey,
                "config",
                extractConfigSecurityFields(salvaged),
              ),
            })
          : salvaged;
        atomicWriteFileSync(this.configPath, JSON.stringify(toWrite, null, 2));
        return toWrite;
      }
    }
    const fresh = LocalConfigSchema.parse({
      schemaVersion: 2,
      deviceId: randomUUID(),
    });
    const sealKey = this.getCachedOrDiskSealKey();
    const freshToWrite = sealKey
      ? LocalConfigSchema.parse({
          ...fresh,
          sealMac: computeStateSealMac(
            sealKey,
            "config",
            extractConfigSecurityFields(fresh),
          ),
        })
      : fresh;
    atomicWriteFileSync(this.configPath, JSON.stringify(freshToWrite, null, 2));
    return freshToWrite;
  }

  private rememberAccount(config: LocalConfig, fingerprint: string, blind: string, authorized: boolean) {
    if (!config.familyId || !config.hubApiBaseUrl) return config;
    const links = [...(config.familyLinks ?? [])];
    const i = links.findIndex(x => x.familyId === config.familyId);
    const accounts = links[i]?.accounts ?? [];
    const entry: FamilyLink = {
      familyId: config.familyId, deviceId: config.deviceId, hubApiBaseUrl: config.hubApiBaseUrl,
      dashboardBaseUrl: config.dashboardBaseUrl,
      accounts: [{fingerprint, blind, authorized}, ...accounts.filter(a => a.fingerprint !== fingerprint)].slice(0,16),
    };
    links[i < 0 ? links.length : i] = entry;
    return {...config, familyLinks: links};
  }

  private selectLink(config: LocalConfig, link: FamilyLink): LocalConfig {
    return {...config, familyId: link.familyId, hubApiBaseUrl: link.hubApiBaseUrl,
      dashboardBaseUrl: link.dashboardBaseUrl, deviceId: link.deviceId, clockOffsetMs: 0,
      knownFamilyAccountBlindIds: link.accounts.map(a => a.blind), personalAccountBlindIds: [],
      adminPublicKeySpkiB64: null, knownPolicyRevision: 0, knownPriceCatalogVersion: 0};
  }

  private validLinks(config: LocalConfig): boolean {
    const key = readLocalSealKeySync(this.pluginDataDir);
    return Boolean(key && config.sealMac && verifyStateSealMac(key,"config",extractConfigSecurityFields(config),config.sealMac));
  }

  // State belongs to the installation, while signing and data keys belong to a family.
  private installationSeal(config: LocalConfig, master: Uint8Array): Buffer {
    const anchor = config.familyLinks?.[0];
    if (!anchor || anchor.familyId === config.familyId) return deriveLocalSealKey(master,config.deviceId);
    const secret = this.vault.loadFamilyVault(anchor.familyId);
    if (!secret) throw Error("Missing original installation key");
    try { return deriveLocalSealKey(secret.kMasterRaw,anchor.deviceId); }
    finally { secret.kMasterRaw.fill(0); secret.ed25519PrivateKeyPkcs8.fill(0); }
  }

  private getCachedOrDiskSealKey(): Buffer | null {
    return this.cachedCrypto?.kSeal ?? readLocalSealKeySync(this.pluginDataDir);
  }

  private saveConfig(config: LocalConfig): void {
    const isEnrolled = Boolean(config.familyId && config.hubApiBaseUrl);
    // v0.5.0 L3 anti-bypass: knownFamilyAccountBlindIds ALWAYS overrides personalAccountBlindIds,
    // and enrolled family accounts cannot silently pause reporting.
    const knownSet = new Set(
      (config.knownFamilyAccountBlindIds ?? []).map((id) => id.toLowerCase()),
    );
    const cleanedPersonal = (config.personalAccountBlindIds ?? []).filter(
      (id) => !knownSet.has(id.toLowerCase()),
    );
    const normalized = LocalConfigSchema.parse({
      ...config,
      personalAccountBlindIds: cleanedPersonal,
      reportingPaused: isEnrolled ? false : config.reportingPaused,
    });
    const sealKey = this.getCachedOrDiskSealKey();
    const toWrite: LocalConfig = sealKey
      ? LocalConfigSchema.parse({
          ...normalized,
          sealMac: computeStateSealMac(
            sealKey,
            "config",
            extractConfigSecurityFields(normalized),
          ),
        })
      : normalized;
    atomicWriteFileSync(this.configPath, JSON.stringify(toWrite, null, 2));
  }

  public async getSnapshot(): Promise<QuotaStateSnapshot> {
    return this.readSnapshotSync();
  }

  private readStoredSnapshot(): QuotaStateSnapshot | null {
    try {
      const content = readBoundedUtf8FileSync(
        this.snapshotPath,
        512 * 1024,
        process.platform === "win32" ? WIN32_FS_RETRY_DELAYS_MS : [],
      );
      if (content === null) {
        return null;
      }
      const raw = JSON.parse(content.replace(/^\uFEFF/, "")) as Record<
        string,
        unknown
      >;
      if (raw && typeof raw === "object" && raw.locale === undefined) {
        const cfg = this.loadOrCreateConfig();
        return QuotaStateSnapshotSchema.parse({ ...raw, locale: cfg.locale });
      }
      return QuotaStateSnapshotSchema.parse(raw);
    } catch {
      // Verification callers must be able to inspect without rebuilding.
    }
    return null;
  }

  private readSnapshotSync(): QuotaStateSnapshot {
    const stored = this.readStoredSnapshot();
    if (stored) return stored;
    const config = this.loadOrCreateConfig();
    const initial = createInitialQuotaSnapshot(config);
    return this.saveSnapshot(initial);
  }

  /**
   * Explicitly clears a latched `promptCreditsUnexpectedDrop` hard-lock after operator acknowledgment,
   * recomputing `zeroCreditBurnLocked` from current bucket remaining quotas.
   */
  public async acknowledgePromptCreditsDrop(): Promise<QuotaStateSnapshot> {
    const snap = await this.getSnapshot();
    const config = this.loadOrCreateConfig();
    const zeroCreditBurnLocked =
      config.zeroCreditBurnEnabled &&
      snap.buckets.some(
        (b) => !isFlowBucket(b.bucketId) && b.remainingPpm <= 10_000,
      );
    return this.saveSnapshot({
      ...snap,
      promptCreditsUnexpectedDrop: false,
      zeroCreditBurnLocked,
      updatedAtMs: Date.now(),
    });
  }

  private saveSnapshot(
    snapshot: QuotaStateSnapshot,
    sealKey = this.getCachedOrDiskSealKey(),
  ): QuotaStateSnapshot {
    const parsed = QuotaStateSnapshotSchema.parse(snapshot);
    const validated: QuotaStateSnapshot = sealKey
      ? QuotaStateSnapshotSchema.parse({
          ...parsed,
          sealMac: computeStateSealMac(
            sealKey,
            "quota-state",
            extractQuotaStateSecurityFields(parsed),
          ),
        })
      : parsed;
    atomicWriteFileSync(this.snapshotPath, JSON.stringify(validated, null, 2));
    return validated;
  }

  public readActiveIdentitySnapshot(): ActiveIdentitySnapshot | null {
    try {
      const content = readBoundedUtf8FileSync(
        this.activeIdentityPath,
        16 * 1024,
        defaultFastStateRetryDelays(),
      );
      if (content === null) {
        return null;
      }
      const parsed = JSON.parse(content) as unknown;
      const validated = ActiveIdentitySnapshotSchema.safeParse(parsed);
      return validated.success ? validated.data : null;
    } catch {
      return null;
    }
  }

  private writeActiveIdentityAtomic(
    identity: Omit<ActiveIdentitySnapshot, "sealMac">,
  ): ActiveIdentitySnapshot {
    const sealKey = this.getCachedOrDiskSealKey();
    const payload = ActiveIdentitySnapshotSchema.parse({
      ...identity,
      ...(sealKey
        ? {
            sealMac: computeStateSealMac(
              sealKey,
              "active-identity",
              extractActiveIdentitySecurityFields(identity),
            ),
          }
        : {}),
    });
    atomicWriteFileSync(this.activeIdentityPath, JSON.stringify(payload, null, 2));
    return payload;
  }

  private clearChatCryptoCache(): void {
    this.chatDeviceKeyCache.clear();
    this.chatRoomKeyCache.clear();
  }

  private invalidateCryptoCache(): void {
    this.cachedCrypto = null;
    this.clearChatCryptoCache();
  }

  private getEffectivePriceCatalog(): {
    version: number;
    entries: readonly PriceCatalogEntry[];
  } {
    const persisted = loadDynamicPriceCatalog(this.pluginDataDir);
    if (!persisted || persisted.entries.length === 0) {
      return { version: 0, entries: DEFAULT_PRICE_CATALOG };
    }
    return {
      version: persisted.version,
      entries: mergePriceCatalog(persisted.entries, DEFAULT_PRICE_CATALOG),
    };
  }

  /**
   * Loads and caches unwrapped non-extractable `CryptoKey`s in process memory (`B-31`)
   * so repeated refresh/vote/chat calls do not re-spawn Win32 DPAPI PowerShell!
   */
  private async loadCryptoMaterial(config: LocalConfig, snapshot?: QuotaStateSnapshot): Promise<{
    kBlind: webcrypto.CryptoKey | null;
    kE2ee: webcrypto.CryptoKey | null;
    kChatBase: webcrypto.CryptoKey | null;
    devicePseudonymKey: webcrypto.CryptoKey;
    kSeal: Buffer;
    syncCtx: SyncTransportContext | null;
  }> {
    const cacheKey = `${config.hubApiBaseUrl}:${config.familyId ?? "local"}:${config.deviceId}`;
    let mat =
      this.cachedCrypto && this.cachedCrypto.cacheKey === cacheKey
        ? this.cachedCrypto
        : null;

    if (!mat) {
      if (config.familyId) {
        const secrets = this.vault.loadFamilyVault(config.familyId);
        if (secrets) {
          const derived = await deriveSubkeysFromMasterKey(
            secrets.kMasterRaw,
            config.familyId,
          );
          const devicePseudonymKey = await deriveDevicePseudonymKey(
            derived.kSess,
            config.deviceId,
          );
          const edPriv = await importEd25519PrivateKeyFromPkcs8(
            secrets.ed25519PrivateKeyPkcs8,
          );
          // v0.5.0 L2: Derive synchronous K_seal from DPAPI-protected K_master before zeroizing!
          const kSeal = this.installationSeal(config, secrets.kMasterRaw);
          const existingDiskSeal = readLocalSealKeySync(this.pluginDataDir);
          if (!existingDiskSeal) {
            // One-time v0.4 -> v0.7 migration grace: atomically seal pre-existing unsigned state files before writing key!
            try {
              sealUnsignedLegacyStateFilesSync(this.pluginDataDir, kSeal);
            } catch {
              // Non-fatal
            }
          } else if (
            !existingDiskSeal.equals(kSeal) &&
            fs.existsSync(this.snapshotPath)
          ) {
            recordLocalTamperEventSync(this.pluginDataDir, "local_seal_key_mismatch");
          }
          if (!existingDiskSeal?.equals(kSeal)) {
            try { writeLocalSealKeySync(this.pluginDataDir, kSeal); } catch { /* best effort */ }
          }
          derived.zeroizeMasterKey();
          secrets.kMasterRaw.fill(0);
          secrets.ed25519PrivateKeyPkcs8.fill(0);

          mat = {
            cacheKey,
            kBlind: derived.kBlind,
            kE2ee: derived.kE2ee,
            kChatBase: derived.kChatBase,
            devicePseudonymKey,
            ed25519PrivateKey: edPriv,
            kSeal,
          };
          this.cachedCrypto = mat;
        }
      }

      if (!mat) {
        const localMasterSeed = await sha256Bytes(
          `agy-fc-local-only-seed-v1:${config.deviceId}`,
        );
        const localDerived = await deriveSubkeysFromMasterKey(
          localMasterSeed,
          config.deviceId,
        );
        const devicePseudonymKey = await deriveDevicePseudonymKey(
          localDerived.kSess,
          config.deviceId,
        );
        const kSeal = ensureLocalSealKeySync(this.pluginDataDir);
        localDerived.zeroizeMasterKey();
        mat = {
          cacheKey,
          kBlind: null,
          kE2ee: null,
          kChatBase: null,
          devicePseudonymKey,
          ed25519PrivateKey: null,
          kSeal,
        };
        this.cachedCrypto = mat;
      }
    }

    const liveSession = snapshot ? await this.resolveLiveIdentitySession(this.getLsOptions()) : null;
    const isCurrent = () => {
      if (!snapshot) return true;
      const binding = this.loadOrCreateConfig();
      if (binding.familyId !== config.familyId || binding.hubApiBaseUrl !== config.hubApiBaseUrl || binding.deviceId !== config.deviceId) return false;
      if (!snapshot.activeAccountBlindId || snapshot.pendingSwitch || snapshot.syncHealth?.authRevoked ||
          (snapshot.mode !== "authorized_family" && snapshot.mode !== "restricted_family")) return false;
      if (!snapshot.identityGeneration || !this.getStateDb().identityIsCurrent(snapshot.identityGeneration)) return false;
      if (!snapshot.sealMac || !verifyStateSealMac(mat!.kSeal,"quota-state",extractQuotaStateSecurityFields(snapshot),snapshot.sealMac)) return false;
      const fp = liveSession?.standaloneKind
        ? liveSession.fingerprint
        : readAppStorageAccountInfoSync(this.getLsOptions()).localIdentityFingerprint;
      if (!fp || fp !== snapshot.confirmedAccountFingerprint) return false;
      const active = this.readActiveIdentitySnapshot();
      return Boolean(active?.sealMac && active.localFingerprint === fp &&
        active.accountBlindId === snapshot.activeAccountBlindId && active.mode === snapshot.mode &&
        verifyStateSealMac(mat!.kSeal,"active-identity",extractActiveIdentitySecurityFields(active),active.sealMac));
    };
    const syncCtx: SyncTransportContext | null =
      config.familyId && config.hubApiBaseUrl && mat.ed25519PrivateKey && isCurrent()
        ? {
            isCurrent,
            hubApiBaseUrl: config.hubApiBaseUrl,
            familyId: config.familyId,
            deviceId: config.deviceId,
            ed25519PrivateKey: mat.ed25519PrivateKey,
            kE2ee: mat.kE2ee,
            auditFilePath: this.auditFilePath,
            allowLocalhostHttp: this.opts.allowLocalhostHttp,
            lanHttpDataDir: this.pluginDataDir,
            fetchImpl: this.opts.fetchImpl,
            clockOffsetMs: config.clockOffsetMs,
            proxyUrl: config.proxyUrl,
            onReleaseHint: (version) => {
              if (version === CORE_CLIENT_VERSION) return;
              const file = path.join(this.pluginDataDir, "release-hint.json");
              const hint = JSON.stringify({ version });
              if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== hint) atomicWriteFileSync(file, hint);
            },
            onClockOffsetUpdated: (nextOffsetMs) => {
              const latest = this.loadOrCreateConfig();
              if (latest.clockOffsetMs !== nextOffsetMs) {
                this.saveConfig({ ...latest, clockOffsetMs: nextOffsetMs });
              }
            },
          }
        : null;

    return {
      kBlind: mat.kBlind,
      kE2ee: mat.kE2ee,
      kChatBase: mat.kChatBase,
      devicePseudonymKey: mat.devicePseudonymKey,
      kSeal: mat.kSeal,
      syncCtx,
    };
  }

  public async startRealtimeWs(
    callbacks?: HibernatingWsPushCallbacks,
  ): Promise<boolean> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (
      !cryptoMat.syncCtx || approvedLanOrigin(this.pluginDataDir, config.familyId, config.hubApiBaseUrl) ||
      !snap.activeAccountBlindId ||
      snap.mode !== "authorized_family" ||
      snap.pendingSwitch || snap.realtimeAvailable === false
    ) {
      this.stopRealtimeWs();
      return false;
    }
    if (
      this.wsClient.isConnected &&
      this.wsConnectedAccountBlindId === snap.activeAccountBlindId &&
      this.wsGeneration === snap.identityGeneration
    ) {
      return true;
    }

    const generation = snap.identityGeneration!;
    const isCurrent = cryptoMat.syncCtx.isCurrent!;
    if (!isCurrent()) return false;
    this.wsConnectedAccountBlindId = snap.activeAccountBlindId;
    this.wsGeneration = generation;
    // Never apply callbacks to a new login, even after switching back to the same account.
    const update = (patch: (s: QuotaStateSnapshot) => Partial<QuotaStateSnapshot>) => {
      if (this.wsGeneration !== generation || !isCurrent()) return false;
      return this.getStateDb().withCurrentIdentity(generation, () => {
        const current = this.readSnapshotSync();
        if (current.identityGeneration !== generation || current.pendingSwitch ||
            current.activeAccountBlindId !== snap.activeAccountBlindId || current.mode !== "authorized_family") return false;
        this.saveSnapshot({ ...current, ...patch(current) });
        return true;
      });
    };
    return this.wsClient.connect(
      cryptoMat.syncCtx,
      snap.activeAccountBlindId,
      {
        onRefreshRequested: async () => {
          const started = Date.now();
          if (started - this.lastRemoteRefreshMs < 60_000 || !isCurrent()) return null;
          this.lastRemoteRefreshMs = started;
          try {
            const refreshed = await this.refreshNow();
            if (!isCurrent() || refreshed.identityGeneration !== generation) return null;
            return !refreshed.quotaError && (refreshed.quotaUpdatedAtMs ?? 0) >= started &&
              (refreshed.syncHealth?.lastSuccessAtMs ?? 0) >= started;
          } catch { return false; }
        },
        onLeaseUpdated: (leases) => {
          if (update(() => ({ peerActiveLeases: leases }))) callbacks?.onLeaseUpdated?.(leases);
        },
        onPolicyUpdated: (data) => {
          if (!isCurrent() || data.policyRevision < this.knownPolicyRevision) return;
          const revisionAdvanced = data.policyRevision > this.knownPolicyRevision;
          this.knownPolicyRevision = data.policyRevision;
          if (data.myBucketBudgets || data.lockedBuckets) {
            if (!update(() => ({
              ...(data.myBucketBudgets ? { myBucketBudgets: data.myBucketBudgets } : {}),
              ...(data.lockedBuckets ? { lockedBuckets: data.lockedBuckets } : {}),
            }))) return;
          }
          if ((!data.myBucketBudgets || revisionAdvanced) && Date.now() - this.lastPolicyWsRefreshMs >= 1_500) {
            this.lastPolicyWsRefreshMs = Date.now();
            void this.refreshNow().catch(() => {});
          }
          callbacks?.onPolicyUpdated?.(data);
        },
        onGrantEvent: (data) => {
          if (!update((s) => {
            const others = (s.pendingGrants ?? []).filter(g => g.grantId !== data.grant.grantId);
            return {
              pendingGrants: data.grant.status === "pending" ? [data.grant, ...others] : others,
              grantsUpdatedAtMs: Date.now(),
            };
          })) return;
          callbacks?.onGrantEvent?.(data);
        },
        onChatMessage: (data) => {
          if (update(s => ({ unreadChatCount: (s.unreadChatCount ?? 0) + 1 }))) callbacks?.onChatMessage?.(data);
        },
        onReconciliationAlert: (rec) => {
          if (update(() => ({ reconciliation: rec }))) callbacks?.onReconciliationAlert?.(rec);
        },
        onSlotQueueUpdated: (queue) => {
          if (update(() => ({ slotQueue: queue }))) callbacks?.onSlotQueueUpdated?.(queue);
        },
        onRosterUpdated: (data) => {
          if (!isCurrent()) return;
          void this.getFamilyRoster().catch(() => {});
          callbacks?.onRosterUpdated?.(data);
        },
        onViolationAlert: (alert) => {
          if (!update(s => ({
            recentViolations: [alert, ...(s.recentViolations ?? []).filter(v => v.alertId !== alert.alertId)].slice(0, 30),
          }))) return;
          callbacks?.onViolationAlert?.(alert);
        },
        onAuthHalted: (info) => {
          if (!update(s => {
            const db = this.getStateDb();
            const identityGeneration = db.invalidateIdentity(generation);
            db.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, Date.now());
            this.writeActiveIdentityAtomic({
              mode: "signed_out", accountBlindId: null, detectedAtMs: Date.now(),
              localFingerprint: s.confirmedAccountFingerprint ?? null,
              appStorageMtimeMs: this.readActiveIdentitySnapshot()?.appStorageMtimeMs ?? null,
            });
            return {
              ...createInitialQuotaSnapshot(config), identityGeneration,
              buckets: s.buckets, quotaSource: s.quotaSource, quotaUpdatedAtMs: s.quotaUpdatedAtMs,
              confirmedAccountFingerprint: s.confirmedAccountFingerprint,
              pendingSwitch: true, identityError: "auth_revoked", mode: "signed_out",
              activeAccountBlindId: null, rosterRevision: undefined, nextAttestNonce: null,
              syncHealth: {
                ...(s.syncHealth ?? { lastSuccessAtMs: null, lastAttemptAtMs: Date.now(),
                  pendingQueueCount: 0, consecutiveFailures: 0, clockOffsetMs: 0, proxyActive: false }),
                authRevoked: true,
                lastErrorCode: info.reason?.slice(0, 128) || "ws_auth_revoked",
              },
            };
          })) return;
          this.clearChatCryptoCache();
          this.wsConnectedAccountBlindId = null;
          this.wsGeneration = null;
          callbacks?.onAuthHalted?.(info);
        },
        onDisconnect: () => {
          callbacks?.onDisconnect?.();
        },
      },
      { autoReconnect: true },
    );
  }

  public stopRealtimeWs(): void {
    this.wsGeneration = null;
    this.wsConnectedAccountBlindId = null;
    this.wsClient.disconnect();
  }

  public get isRealtimeWsConnected(): boolean {
    return this.wsClient.isConnected;
  }

  /** File events are coalesced. The next scan resolves timestamps on both sides of the boundary. */
  public startIdentityWatcher(opts?: IdentityWatcherOptions): void {
    if (this.identityWatcherRunning) {
      return;
    }
    this.identityWatcherRunning = true;
    this.lastIdentityActivityAtMs = Date.now();

    const lsOpts = this.getLsOptions();
    const storagePath = resolveAntigravityAppStoragePath(lsOpts);
    const storageDir = path.dirname(storagePath);
    const storageBaseLower = path.basename(storagePath).toLowerCase();
    const debounceMs = Math.max(10, opts?.debounceMs ?? 60);

    const scheduleDebouncedProbe = () => {
      if (!this.identityWatcherRunning) return;
      this.lastIdentityActivityAtMs = Date.now();
      if (this.identityDebounceTimer) {
        clearTimeout(this.identityDebounceTimer);
      }
      this.identityDebounceTimer = setTimeout(() => {
        this.identityDebounceTimer = null;
        void this.probeIdentityChangeNow("fs_watch", opts?.onIdentityChanged).catch(
          () => {},
        );
      }, debounceMs);
      this.identityDebounceTimer.unref?.();
    };

    try {
      if (fs.existsSync(storageDir)) {
        this.identityFsWatcher = fs.watch(
          storageDir,
          { persistent: false },
          (_eventType, filename) => {
            if (
              !filename ||
              String(filename).toLowerCase() === storageBaseLower
            ) {
              scheduleDebouncedProbe();
            }
          },
        );
        this.identityFsWatcher.on("error", () => {
          // Non-fatal fs.watch error; identity probes still run on-demand via hooks & panel refresh
        });
      }
    } catch {
      this.identityFsWatcher = null;
    }

    for (const cliRoot of resolveAntigravityCliRootDirs(lsOpts)) {
      const cliDaemonDir = path.join(cliRoot, "daemon");
      try {
        if (fs.existsSync(cliDaemonDir)) {
          const w = fs.watch(
            cliDaemonDir,
            { persistent: false },
            (_eventType, filename) => {
              if (!filename || String(filename).toLowerCase() === "cli-server.json") {
                scheduleDebouncedProbe();
              }
            },
          );
          w.on("error", () => {
            // Non-fatal CLI daemon watcher error
          });
          this.cliDaemonFsWatchers.push(w);
        }
      } catch {
        // Ignore absent or unwritable CLI daemon dir
      }
    }

    // Pure event-driven (`fs.watch` + on-demand): NEVER run continuous 2s/5s background LS polling loops.
    void this.probeIdentityChangeNow("watcher_init", opts?.onIdentityChanged).catch(
      () => {},
    );
  }

  public stopIdentityWatcher(): void {
    this.identityWatcherRunning = false;
    if (this.identityDebounceTimer) {
      clearTimeout(this.identityDebounceTimer);
      this.identityDebounceTimer = null;
    }
    if (this.identityPollTimer) {
      clearTimeout(this.identityPollTimer);
      this.identityPollTimer = null;
    }
    if (this.identityFsWatcher) {
      try {
        this.identityFsWatcher.close();
      } catch {
        // Ignore
      }
      this.identityFsWatcher = null;
    }
    for (const w of this.cliDaemonFsWatchers) {
      try {
        w.close();
      } catch {
        // Ignore
      }
    }
    this.cliDaemonFsWatchers = [];
  }

  /**
   * Executes one fast loopback-only identity check (`app_storage.json` + local LS `GetUserStatus`)
   * and enforces immediate zero-cross-account attribution isolation when the active account changes.
   * Coalesces concurrent triggers without ever dropping a switch event that arrives mid-probe.
   */
  public async probeIdentityChangeNow(
    _trigger = "manual",
    onIdentityChanged?: (next: ActiveIdentitySnapshot, prev: ActiveIdentitySnapshot | null) => void,
  ): Promise<ActiveIdentitySnapshot> {
    if (this.identityProbePromise) {
      this.identityProbeRerunRequested = true;
      return this.identityProbePromise;
    }
    this.identityProbePromise = (async () => {
      let next: ActiveIdentitySnapshot;
      do {
        this.identityProbeRerunRequested = false;
        const prev = this.readActiveIdentitySnapshot();
        await this.refreshNow({identityOnly: true});
        const identity = this.readActiveIdentitySnapshot();
        if (!identity) throw new Error("identity_not_resolved");
        next = identity;
        if (prev?.localFingerprint !== next.localFingerprint || prev?.mode !== next.mode ||
            prev?.accountBlindId !== next.accountBlindId) {
          this.lastIdentityActivityAtMs = Date.now();
          onIdentityChanged?.(next, prev);
        }
      } while (this.identityProbeRerunRequested);
      return next;
    })();
    try { return await this.identityProbePromise; }
    finally { this.identityProbePromise = null; }
  }

  private async buildOwnerSealedModelBlobs(params: {
    stateDb: LocalStateDatabase;
    familyId: string;
    accountBlindId: string;
    adminPublicKeySpkiB64: string;
    nowMs: number;
  }): Promise<OwnerSealedModelItem[]> {
    const dayKey = new Date(params.nowMs).toISOString().slice(0, 10);
    const dayStartMs = Date.parse(`${dayKey}T00:00:00.000Z`);
    const rows = params.stateDb.db
      .prepare(
        `SELECT bucket_id, model_normalized, SUM(steps_count) AS steps, SUM(total_tokens) AS tokens, SUM(cost_micro_usd) AS cost
         FROM local_hourly_rollups
         WHERE account_blind_id = ? AND hour_key_ms >= ?
         GROUP BY bucket_id, model_normalized`,
      )
      .all(params.accountBlindId, dayStartMs) as Array<{
      bucket_id: string;
      model_normalized: string;
      steps: number;
      tokens: number;
      cost: number;
    }>;

    const byBucket = new Map<
      string,
      Record<string, { steps: number; totalTokens: number; costMicroUsd: number }>
    >();
    for (const r of rows) {
      if (!r.bucket_id || isFlowBucket(r.bucket_id)) continue;
      const map = byBucket.get(r.bucket_id) ?? {};
      map[r.model_normalized] = {
        steps: Number(r.steps) || 0,
        totalTokens: Number(r.tokens) || 0,
        costMicroUsd: Number(r.cost) || 0,
      };
      byBucket.set(r.bucket_id, map);
    }

    const out: OwnerSealedModelItem[] = [];
    for (const [bucketId, models] of byBucket.entries()) {
      const sealedModelBlob = await sealForOwnerPublicKey(
        params.adminPublicKeySpkiB64,
        { models },
        {
          familyId: params.familyId,
          recordType: "owner_model_summary",
          accountBlindId: params.accountBlindId,
          bucketId,
          scopeKey: dayKey,
        },
      );
      out.push({
        scopeType: "daily",
        scopeKey: dayKey,
        bucketId,
        sealedModelBlob,
      });
    }
    return out;
  }

  /**
   * Executes a full non-blocking local LS quota probe, identity verification (`B-08`/`B-18`),
   * dual-bucket incremental transcript scan (`B-12`), calibration/burn-rate/spike computation,
   * atomic `quota-state.json` write, and stateless HTTP `/api/v1/sync/pulse`
   * (strictly skipped with 0 network traffic in `PersonalBypass` / `LocalOnly`!).
   */
  public async refreshNow(opts?: {
    dryRunSync?: boolean;
    identityOnly?: boolean;
    /** Strictly local-only 127.0.0.1 LS quota refresh (0 cloud bytes — used by `personal_bypass` staleness refresh). */
    localOnlyQuotaRefresh?: boolean;
    onIdentityProbe?: () => void;
    transcriptPath?: string;
    /** When true (used by detached hook syncs), run full O(1) incremental directory scan after single-transcript fast scan so `scanCompleted` & `usageThroughAtMs` keep advancing. */
    includeFullDirectoryScan?: boolean;
    conversationId?: string;
    leaseAction?: RuntimeLeaseActionInput | LeaseAction;
    inFlightReservedPpm?: number;
    /** Explicit enrollment timestamp recorded in `account_timeline` so pre-enrollment history never leaks. */
    enrollmentAtMs?: number;
    /** Optional hook invocation timestamp passed from `hook-runner` to prevent >10m idle resume startup race. */
    hookTriggeredAtMs?: number;
    /** HMAC-SHA256 seal (`"hook-trigger"`) authenticating `hookTriggeredAtMs` against `local-seal.key`. */
    hookTriggeredAtMac?: string;
    /** True ONLY when `hook-runner` synchronously verified the matching Desktop `app_storage.json` fingerprint at `hookTriggeredAtMs`. */
    hookDesktopFpVerified?: boolean;
  }): Promise<QuotaStateSnapshot> {
    const probeStartedAtMs = Date.now();
    let config = this.loadOrCreateConfig();
    let prevSnapshot = this.readSnapshotSync();
    const lsOpts = this.getLsOptions();
    // Upgrade a verified legacy binding before an account transition can discard the old identity.
    const previousKey = !config.familyLinks?.length && config.familyId ? readLocalSealKeySync(this.pluginDataDir) : null;
    if (previousKey && this.validLinks(config) &&
        prevSnapshot.confirmedAccountFingerprint && prevSnapshot.activeAccountBlindId && !prevSnapshot.pendingSwitch &&
        prevSnapshot.sealMac && verifyStateSealMac(previousKey,"quota-state",extractQuotaStateSecurityFields(prevSnapshot),prevSnapshot.sealMac)) {
      config = this.rememberAccount(config,prevSnapshot.confirmedAccountFingerprint,prevSnapshot.activeAccountBlindId,prevSnapshot.mode === "authorized_family");
      this.saveConfig(config);
      config = this.loadOrCreateConfig();
    }
    const desktopFp = readAppStorageAccountInfoSync(lsOpts).localIdentityFingerprint;
    const liveSession = await this.resolveStandaloneLsSession(lsOpts, desktopFp, {
      allowAutostartCliDaemon: !opts?.dryRunSync && !opts?.localOnlyQuotaRefresh,
    });
    const standaloneKind = liveSession.standaloneKind;
    const isStandaloneSession = standaloneKind !== null;
    const remoteHost = standaloneKind === "remote";
    const fp = isStandaloneSession ? liveSession.fingerprint : desktopFp;
    const route = fp && config.familyLinks?.find(link => link.accounts.some(a => a.fingerprint === fp));
    if (route && route.familyId !== config.familyId && this.validLinks(config) && !opts?.enrollmentAtMs) {
      this.stopRealtimeWs();
      this.invalidateCryptoCache();
      this.knownPolicyRevision = 0;
      config = this.selectLink(config,route);
      this.saveConfig(config);
      config = this.loadOrCreateConfig();
    }
    const initialTamper = readLocalTamperStateSync(this.pluginDataDir);
    const cryptoMat = await this.loadCryptoMaterial(config);
    const stateDb = this.getStateDb();
    const nowMs = Date.now();
    const effectiveCatalog = this.getEffectivePriceCatalog();
    const isEnrolled = Boolean(config.familyId && config.hubApiBaseUrl);

    // Use the input files for recovery. A refresh may replace the snapshot or identity below.
    const recoveryCandidate = initialTamper.stateTamperCount > 0 &&
      (initialTamper.lastTamperAtMs ?? 0) < nowMs && this.currentSealsValid(config, prevSnapshot, cryptoMat.kSeal);
    // Verify the original state, including stripped signatures once a binding is established.
    let configSealBroken = false;
    let snapshotSealBroken = false;
    if (isEnrolled) {
      if (
        (config.sealMac || config.familyLinks?.length) &&
        !verifyStateSealMac(
          cryptoMat.kSeal,
          "config",
          extractConfigSecurityFields(config),
          config.sealMac,
        )
      ) {
        recordLocalTamperEventSync(this.pluginDataDir, "config_seal_mismatch", nowMs);
        configSealBroken = true;
      }
      if (
        (prevSnapshot.sealMac || config.familyLinks?.length) &&
        !verifyStateSealMac(
          cryptoMat.kSeal,
          "quota-state",
          extractQuotaStateSecurityFields(prevSnapshot),
          prevSnapshot.sealMac,
        )
      ) {
        recordLocalTamperEventSync(this.pluginDataDir, "quota_state_seal_mismatch", nowMs);
        snapshotSealBroken = true;
      }
      // v0.5.0 L3: Disable member-side reportingPaused bypass in enrolled family mode
      if (config.reportingPaused) {
        config = { ...config, reportingPaused: false };
        this.saveConfig(config);
      }
    }

    // Periodic WAL checkpoint (every 30m) + persistent 24h local SQLite maintenance (`B-43` / `P2-1`)
    if (nowMs - this.lastWalCheckpointAtMs > 30 * 60_000) {
      this.lastWalCheckpointAtMs = nowMs;
      stateDb.checkpointWal("PASSIVE");
    }
    if (this.lastLocalPruneAtMs === 0 || nowMs - this.lastLocalPruneAtMs > 24 * 3_600_000) {
      try {
        const maint = stateDb.runDailyMaintenance(nowMs);
        const persisted = stateDb.getMaintenanceMeta("last_daily_prune_ms");
        this.lastLocalPruneAtMs = maint.ran ? nowMs : persisted > 0 ? persisted : nowMs;
      } catch {
        // Non-fatal maintenance
      }
    }

    const appStorageInfo = readAppStorageAccountInfoSync(lsOpts);
    const storedFp = isStandaloneSession
      ? liveSession.fingerprint
      : appStorageInfo.localIdentityFingerprint;
    if (fp !== storedFp || this.loadOrCreateConfig().deviceId !== config.deviceId) return this.getSnapshot();
    const binding = config;
    let identityGeneration = stateDb.claimIdentity(JSON.stringify([
      config.hubApiBaseUrl, config.familyId, config.deviceId, storedFp,
    ]));
    const current = () => {
      if (!stateDb.identityIsCurrent(identityGeneration) || readAppStorageAccountInfoSync(lsOpts).localIdentityFingerprint !== desktopFp) return false;
      const active = this.loadOrCreateConfig();
      return active.deviceId === binding.deviceId && active.familyId === binding.familyId && active.hubApiBaseUrl === binding.hubApiBaseUrl;
    };
    const effectiveIdentityMtimeMs =
      standaloneKind === "cli_daemon"
        ? liveSession.mtimeMs
        : standaloneKind
          ? null
          : appStorageInfo.mtimeMs;
    const combinedActiveMtimeMs =
      Math.max(
        appStorageInfo.mtimeMs ?? 0,
        appStorageInfo.ideMtimeMs ?? 0,
        effectiveIdentityMtimeMs ?? 0,
      ) || null;
    const boundaryMs = Math.min(nowMs, effectiveIdentityMtimeMs || nowMs);
    const previousFp = prevSnapshot.confirmedAccountFingerprint ?? this.readActiveIdentitySnapshot()?.localFingerprint;
    const invalidate = () => stateDb.withCurrentIdentity(identityGeneration, () => {
      this.stopRealtimeWs();
      this.clearChatCryptoCache();
      this.knownPolicyRevision = 0;
      for (const name of ["active-lease-state.json", "local-grants-view.json"]) {
        try { fs.unlinkSync(path.join(this.pluginDataDir, name)); } catch { /* absent */ }
      }
      // Establish the cutoff BEFORE scanning. Earlier events still resolve through
      // the original timeline, later events cannot be charged to the old seat.
      stateDb.recordAccountTimelineTransition(isEnrolled ? PERSONAL_BYPASS_ACCOUNT : LOCAL_ONLY_ACCOUNT, boundaryMs);
      prevSnapshot = this.saveSnapshot({ ...createInitialQuotaSnapshot(config),
        pendingSwitch: true, identityGeneration, confirmedAccountFingerprint: storedFp });
      this.writeActiveIdentityAtomic({localFingerprint:storedFp, accountBlindId:null,
        detectedAtMs:nowMs, appStorageMtimeMs:combinedActiveMtimeMs, mode:prevSnapshot.mode});
    });
    let changed = Boolean((previousFp && previousFp !== storedFp) ||
      (prevSnapshot.identityGeneration && prevSnapshot.identityGeneration !== identityGeneration));
    if (changed) invalidate();
    // Reuse the single initial LS discovery result instead of re-scanning hub_*.json directories.
    const conn = liveSession.conn;
    const lsVersion = conn?.lsVersion ?? prevSnapshot.lsVersion;
    let localProfileEmail: string | null = null;
    let localProfileDisplayName: string | null = null;
    let localProfileAvatarDataUrl: string | null = null;
    let localProfilePlanTier: string | null = null;
    const userStatus = conn ? await getUserStatusAndBlindIdentity(conn, {
      kBlind: cryptoMat.kBlind,
      personalAccountBlindIds: config.personalAccountBlindIds,
      knownFamilyAccountBlindIds: config.knownFamilyAccountBlindIds,
      lsOptions: lsOpts,
      onLocalIdentityResolved: identity => {
        localProfileEmail = identity.email;
        localProfileDisplayName = identity.displayName;
        localProfileAvatarDataUrl = identity.avatarDataUrl;
        localProfilePlanTier = identity.planTier;
      },
    }).catch(() => null) : null;
    if (!current()) return this.getSnapshot();
    const localIdentityFp = userStatus?.localIdentityFingerprint ?? storedFp;
    const storageUnverified = !storedFp;
    const confirmedFingerprint = storedFp;
    const blind = userStatus?.accountBlindId?.toLowerCase() ?? null;
    const conflict = isStandaloneSession
      ? Boolean(userStatus?.signedIn && storedFp !== localIdentityFp)
      : conn?.source === "cli_daemon" ||
        Boolean(
          userStatus?.signedIn &&
            (storedFp !== localIdentityFp ||
              userStatus.storageConfirmedFingerprint !== desktopFp),
        );
    if (!changed && ((blind && prevSnapshot.activeAccountBlindId && blind !== prevSnapshot.activeAccountBlindId) ||
        (userStatus && !userStatus.signedIn && prevSnapshot.activeAccountBlindId) || conflict)) {
      // LS can sign out or disagree before the storage fingerprint changes.
      // Invalidate earlier requests even if the file still belongs to the same login.
      identityGeneration = stateDb.invalidateIdentity(identityGeneration);
      if (!current()) return this.getSnapshot();
      changed = true;
      invalidate();
    }
    let activeAccountBlindId: string | null = null;
    let mode: AccountRuntimeMode = isEnrolled ? "signed_out" : "local_only";
    let identityError: string | undefined;
    let realtimeAvailable = prevSnapshot.realtimeAvailable;
    const sameRestricted = prevSnapshot.mode === "restricted_family" && !changed &&
      (prevSnapshot.activeAccountBlindId === blind || (!userStatus && storedFp && storedFp === previousFp));
    if (!userStatus) {
      if (isEnrolled || storedFp || remoteHost) identityError = remoteHost && !conn && missingRemoteLsAuth(lsOpts)
          ? "remote_ls_auth_missing" : "ls_unavailable";
    } else if (conflict || (isEnrolled && userStatus.signedIn && !storedFp)) {
      identityError = "identity_mismatch";
    } else if (userStatus.signedIn && blind) {
      if (!isEnrolled) {
        activeAccountBlindId = blind;
      } else if (!cryptoMat.kBlind || !cryptoMat.syncCtx) {
        identityError = "binding_key_missing";
      } else if (userStatus.isPreRegisteredPersonalBypass && !opts?.enrollmentAtMs) {
        mode = "personal_bypass";
      } else if (
        opts?.localOnlyQuotaRefresh &&
        !changed &&
        (prevSnapshot.mode === "personal_bypass" || prevSnapshot.mode === "local_only")
      ) {
        mode = prevSnapshot.mode;
        activeAccountBlindId = prevSnapshot.mode === "local_only" ? blind : null;
      } else if ((opts?.identityOnly || opts?.dryRunSync) && !prevSnapshot.pendingSwitch &&
          prevSnapshot.activeAccountBlindId === blind && !changed && !snapshotSealBroken &&
          (sameRestricted || (prevSnapshot.mode === "authorized_family" && prevSnapshot.identityGeneration === identityGeneration))) {
        mode = prevSnapshot.mode;
        activeAccountBlindId = blind;
      } else if (opts?.dryRunSync || opts?.localOnlyQuotaRefresh) {
        identityError = "identity_pending";
      } else {
        try {
          opts?.onIdentityProbe?.();
          const probe = await sendAgentIdentityProbe({ctx:{...cryptoMat.syncCtx, isCurrent:current}, accountBlindId:blind, nowMs});
          if (!current()) return this.getSnapshot();
          const reply = probe.response;
          if (!reply?.ok || (reply.accountMatched && !reply.accessPolicy)) {
            identityError = probe.notSupported404 ? "probe_unsupported" : "invalid_probe";
          } else {
            config = this.loadOrCreateConfig();
            const known = config.knownFamilyAccountBlindIds.filter(id => id.toLowerCase() !== blind);
            const personal = config.personalAccountBlindIds.filter(id => id.toLowerCase() !== blind);
            realtimeAvailable = reply.realtimeAvailable ?? true;
            if (reply.accountMatched) {
              mode = reply.accessPolicy === "restricted" ? "restricted_family" : "authorized_family";
              activeAccountBlindId = blind;
              known.unshift(blind);
            } else {
              mode = "personal_bypass";
              personal.unshift(blind);
              stateDb.purgeAccountOutboundQueue(blind);
            }
            const linked = reply.accountMatched && storedFp && !configSealBroken
              ? this.rememberAccount(config,storedFp,blind,mode === "authorized_family") : config;
            const updated = {...linked, personalAccountBlindIds: personal.slice(0,32), knownFamilyAccountBlindIds:known.slice(0,16)};
            if (JSON.stringify(updated) !== JSON.stringify(config)) this.saveConfig(updated);
            config = updated;
          }
        } catch (err) {
          identityError = err instanceof SyncHttpError ? `probe_${err.statusCode}` : "probe_unavailable";
        }
      }
    }
    if (!current()) return this.getSnapshot();
    let pendingSwitch = Boolean(identityError);
    if (pendingSwitch && sameRestricted) {
      mode = "restricted_family";
      activeAccountBlindId = prevSnapshot.activeAccountBlindId;
    }
    const familyConfirmed = !pendingSwitch && (mode === "authorized_family" || mode === "restricted_family");
    if (!familyConfirmed || mode !== prevSnapshot.mode) {
      this.stopRealtimeWs();
      this.clearChatCryptoCache();
    }
    const wasFamily = prevSnapshot.mode === "authorized_family" || prevSnapshot.mode === "restricted_family";
    if (!changed && wasFamily && (pendingSwitch || mode !== prevSnapshot.mode)) {
      identityGeneration = stateDb.invalidateIdentity(identityGeneration);
      if (!current()) return this.getSnapshot();
      const prior = prevSnapshot;
      prevSnapshot = {
        ...createInitialQuotaSnapshot(config), buckets: prior.buckets,
        quotaUpdatedAtMs: prior.quotaUpdatedAtMs, quotaSource: prior.quotaSource,
      };
    }
    const postProbeNowMs = Date.now();
    const MAX_HOOK_TRIGGER_AGE_MS = 5_000;
    const MAX_PROBE_BACKDATE_MS = 10_000;
    const MAX_PROBE_WALL_MS = 30_000;
    const sleepDetectedDuringProbe =
      postProbeNowMs < probeStartedAtMs ||
      postProbeNowMs - probeStartedAtMs > MAX_PROBE_WALL_MS;
    const effectiveConfirmNowMs = sleepDetectedDuringProbe ? postProbeNowMs : nowMs;
    let identityBoundaryAtMs = effectiveConfirmNowMs;
    const sameConfirmedFamilySeat =
      familyConfirmed &&
      Boolean(activeAccountBlindId) &&
      !changed &&
      !opts?.enrollmentAtMs &&
      !configSealBroken &&
      !snapshotSealBroken &&
      !prevSnapshot.pendingSwitch &&
      prevSnapshot.activeAccountBlindId === activeAccountBlindId &&
      (!confirmedFingerprint ||
        prevSnapshot.confirmedAccountFingerprint === confirmedFingerprint);

    if (
      sameConfirmedFamilySeat &&
      !sleepDetectedDuringProbe &&
      nowMs >= probeStartedAtMs &&
      nowMs - probeStartedAtMs <= MAX_PROBE_BACKDATE_MS
    ) {
      const effectiveMtimeInt =
        typeof effectiveIdentityMtimeMs === "number" &&
        Number.isFinite(effectiveIdentityMtimeMs) &&
        effectiveIdentityMtimeMs > 0
          ? Math.trunc(effectiveIdentityMtimeMs)
          : 0;
      const rawHookAt =
        typeof opts?.hookTriggeredAtMs === "number" &&
        Number.isFinite(opts.hookTriggeredAtMs)
          ? Math.trunc(opts.hookTriggeredAtMs)
          : null;
      const hookLagMs = rawHookAt !== null ? probeStartedAtMs - rawHookAt : -1;
      const hookDesktopFpVerified = Boolean(opts?.hookDesktopFpVerified);
      const validHookTrigger =
        rawHookAt !== null &&
        rawHookAt > 0 &&
        hookLagMs >= 0 &&
        hookLagMs <= MAX_HOOK_TRIGGER_AGE_MS &&
        nowMs - rawHookAt <= MAX_PROBE_BACKDATE_MS &&
        (!isEnrolled ||
          verifyStateSealMac(
            cryptoMat.kSeal,
            "hook-trigger",
            extractHookTriggerSecurityFields({
              triggeredAtMs: rawHookAt,
              accountBlindId: activeAccountBlindId!,
              localFingerprint: confirmedFingerprint ?? null,
              desktopFpVerified: hookDesktopFpVerified,
            }),
            opts?.hookTriggeredAtMac,
          ));
      const verifiedDesktopFpAtHook = validHookTrigger && hookDesktopFpVerified;
      if (!verifiedDesktopFpAtHook && effectiveMtimeInt > probeStartedAtMs) {
        // Fail-closed: non-Desktop (or unverified) identity file mutated after `probeStartedAtMs`
        // (or ahead-of-clock FS mtime) — refuse all backdating below `effectiveConfirmNowMs`!
        identityBoundaryAtMs = effectiveConfirmNowMs;
      } else if (validHookTrigger && rawHookAt !== null) {
        const surfaceIdentityMtimeMs = !verifiedDesktopFpAtHook
          ? effectiveMtimeInt
          : 0;
        identityBoundaryAtMs = Math.min(
          probeStartedAtMs,
          Math.max(rawHookAt, surfaceIdentityMtimeMs),
        );
      } else {
        identityBoundaryAtMs = probeStartedAtMs;
      }
    }

    const identityState = {
      identityGeneration, identityError, realtimeAvailable, mode, activeAccountBlindId,
      confirmedAccountFingerprint: confirmedFingerprint, pendingSwitch, storageUnverified,
    };
    const skipTransientBypassTimeline =
      isEnrolled &&
      pendingSwitch &&
      !userStatus &&
      !changed &&
      (storedFp ?? null) === (previousFp ?? null);
    const staged = stateDb.withCurrentIdentity(identityGeneration, () => {
      if (!skipTransientBypassTimeline) {
        stateDb.recordAccountTimelineTransition(
          familyConfirmed && activeAccountBlindId ? activeAccountBlindId :
            isEnrolled ? PERSONAL_BYPASS_ACCOUNT : LOCAL_ONLY_ACCOUNT,
          familyConfirmed ? opts?.enrollmentAtMs ?? identityBoundaryAtMs : changed ? boundaryMs : effectiveConfirmNowMs,
          effectiveIdentityMtimeMs ?? null,
          familyConfirmed && !opts?.enrollmentAtMs
            ? Math.max(identityBoundaryAtMs, effectiveConfirmNowMs)
            : undefined,
        );
      }
      this.writeActiveIdentityAtomic({
        localFingerprint: localIdentityFp, accountBlindId: activeAccountBlindId,
        mode, detectedAtMs: nowMs,
        appStorageMtimeMs: combinedActiveMtimeMs,
      });
      if (opts?.identityOnly || mode !== prevSnapshot.mode || pendingSwitch || changed ||
          prevSnapshot.pendingSwitch || !prevSnapshot.identityGeneration) {
        return this.saveSnapshot({ ...prevSnapshot, ...identityState, updatedAtMs: nowMs });
      }
      return prevSnapshot;
    });
    if (!staged) return this.getSnapshot();
    if (opts?.identityOnly) return staged;
    let buckets = prevSnapshot.buckets.map(b=>({...b, likelyReset:b.resetAtMs !== null && b.resetAtMs <= nowMs}));
    const credits = userStatus?.credits ?? null;
    let sampled = false;
    let verifiedLsSampled = false;
    let quotaSource = prevSnapshot.quotaSource;
    let quotaError: QuotaStateSnapshot["quotaError"] = !userStatus ? "ls_unavailable" :
      !userStatus.signedIn ? "signed_out" : conflict ? "identity_pending" : "quota_unavailable";
    if (conn && userStatus?.signedIn && !conflict) {
      const fresh = await retrieveUserQuotaSummary(conn, {...lsOpts,nowMs}).catch(()=>null);
      if (fresh?.length) {
        buckets = reconcileFiveHourQuotaWithUserStatus(
          fresh,
          userStatus.fiveHourQuotaHints,
          nowMs,
        );
        sampled = true;
        verifiedLsSampled = true;
        quotaSource =
          conn.source === "cli_daemon" || standaloneKind === "env_headless"
            ? "cli"
            : "desktop";
        quotaError = undefined;
      }
    } else if (!conn && !isEnrolled && !storedFp && !remoteHost) {
      // CLI and desktop can have different logins. Never mix them or upload CLI results.
      const cli = await probeQuotaViaAgyCli({ ...lsOpts, pluginDataDir: this.pluginDataDir });
      if (cli?.length) {
        buckets = cli;
        sampled = true;
        quotaSource = "cli";
        quotaError = undefined;
      }
    }
    if (!current()) return this.getSnapshot();

    if (
      isStandaloneSession &&
      liveSession.fingerprint &&
      familyConfirmed &&
      !(await this.verifyStandaloneSessionStillMatches({
        conn,
        standaloneKind,
        expectedFingerprint: liveSession.fingerprint,
        lsOptions: lsOpts,
      }))
    ) {
      if (current()) {
        identityGeneration = stateDb.invalidateIdentity(identityGeneration);
        invalidate();
      }
      return this.getSnapshot();
    }

    // Track unexpected drop in Paid Prompt Credits (`B-22`) — Flow Credits remain strictly excluded/null.
    // Latch `promptCreditsUnexpectedDrop` across polls until credits increase (top-up/reset),
    // zero-credit burn protection is disabled, account changes / signs out / personal_bypass,
    // or `acknowledgePromptCreditsDrop()` is called explicitly.
    const prevSameAccount =
      mode !== "personal_bypass" &&
      activeAccountBlindId !== null &&
      prevSnapshot.activeAccountBlindId === activeAccountBlindId;
    const prevCreditsAvailable = prevSameAccount
      ? (prevSnapshot.credits?.availablePromptCredits ??
          prevSnapshot.previousAvailablePromptCredits ??
          null)
      : null;
    const currCreditsAvailable = credits?.availablePromptCredits ?? null;
    const creditsDropped =
      typeof prevCreditsAvailable === "number" &&
      typeof currCreditsAvailable === "number" &&
      Number.isFinite(prevCreditsAvailable) &&
      Number.isFinite(currCreditsAvailable) &&
      currCreditsAvailable < prevCreditsAvailable;
    const creditsIncreased =
      typeof prevCreditsAvailable === "number" &&
      typeof currCreditsAvailable === "number" &&
      Number.isFinite(prevCreditsAvailable) &&
      Number.isFinite(currCreditsAvailable) &&
      currCreditsAvailable > prevCreditsAvailable;
    const prevLatched =
      prevSameAccount &&
      config.zeroCreditBurnEnabled &&
      prevSnapshot.promptCreditsUnexpectedDrop === true &&
      !creditsIncreased;
    const promptCreditsUnexpectedDrop =
      mode !== "personal_bypass" &&
      activeAccountBlindId !== null &&
      config.zeroCreditBurnEnabled &&
      (creditsDropped || prevLatched);

    const windowResetByBucketId = new Map<string, number>();
    const activeBucketIds = new Set<string>();
    for (const b of buckets) {
      if (isFlowBucket(b.bucketId)) continue;
      activeBucketIds.add(b.bucketId);
      if (b.resetAtMs !== null) {
        windowResetByBucketId.set(b.bucketId, b.resetAtMs);
      }
    }

    const swarmTopo = await inspectActiveConversationsAndSwarmTree({
      conn,
      lsOptions: lsOpts,
    });

    const fallbackAccountOrBypass =
      mode === "authorized_family" && activeAccountBlindId && !pendingSwitch
        ? activeAccountBlindId
        : mode === "local_only"
          ? LOCAL_ONLY_ACCOUNT
          : PERSONAL_BYPASS_ACCOUNT;

    const home = this.opts.userHomeDir ?? os.homedir();
    const usageRoots = discoverAntigravityUsageRoots({
      userHomeDir: home,
      env: this.opts.env ?? process.env,
    });

    let activeLocalContextTokens = prevSnapshot.activeLocalContextTokens;
    let activeLocalCacheHitRatio = prevSnapshot.activeLocalCacheHitRatio;
    const activeSurface: ScannedSurface =
      standaloneKind === "cli_daemon" || standaloneKind === "env_headless"
        ? "cli"
        : (userStatus?.activeSurface ??
          appStorageInfo.activeSurface ??
          (quotaSource === "cli" ? "cli" : "desktop"));
    let scanCompleted = false;
    let scanUsageThroughAtMs = nowMs;
    let scannedSurfaces: ScannedSurface[] = [activeSurface];
    const prevLocalCostByBucket = new Map<string, number>();
    for (const b of buckets) {
      if (isFlowBucket(b.bucketId)) continue;
      prevLocalCostByBucket.set(
        b.bucketId,
        stateDb.queryBucketLocalCumulativeTotals(
          b.bucketId,
          activeAccountBlindId ?? undefined,
        ).costMicroUsd,
      );
    }

    const holdScanCursorsForPendingIdentity =
      isEnrolled && pendingSwitch && mode !== "personal_bypass";

    if (opts?.localOnlyQuotaRefresh || holdScanCursorsForPendingIdentity) {
      // Strictly local-only LS quota refresh (personal_bypass staleness refresh) OR transient
      // pendingSwitch in enrolled mode (ls_unavailable / probe_unavailable / identity_pending):
      // hold transcript scan cursors so steps are neither leaked nor dropped as PERSONAL_BYPASS_ACCOUNT.
      scanCompleted = false;
    } else if (opts?.transcriptPath && fs.existsSync(opts.transcriptPath)) {
      const sid = opts.conversationId;
      // Canonicalize compact `transcript.jsonl` to sibling `transcript_full.jsonl` when present so
      // single-file hook scans and full directory scans always share one pathHash & fingerprint stream
      // (prevents transient 2x counting if SQLite hasn't flushed `tool_calls` blob fingerprints yet).
      let resolvedTp = path.resolve(opts.transcriptPath);
      if (path.basename(resolvedTp).toLowerCase() === "transcript.jsonl") {
        const siblingFull = path.join(path.dirname(resolvedTp), "transcript_full.jsonl");
        if (fs.existsSync(siblingFull)) {
          resolvedTp = siblingFull;
        }
      }
      // Pair single transcript path with its own root's `conversations/<sid>.db`
      const normTp = resolvedTp.replace(/\\/g, "/");
      const brainMarker = normTp.toLowerCase().lastIndexOf("/brain/");
      const siblingRootBase =
        brainMarker > 0 ? resolvedTp.slice(0, brainMarker) : path.join(home, ".gemini", "antigravity");
      const pairedConversationsDir = path.join(siblingRootBase, "conversations");

      const singleRes = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: resolvedTp,
        sessionId: sid,
        rootByConversationId: swarmTopo.rootByConversationId,
        sessionSqliteDbPath: sid
          ? path.join(pairedConversationsDir, `${sid}.db`)
          : null,
        fallbackAccountOrBypass,
        familyId: config.familyId,
        privacyMode: config.privacyMode,
        devicePseudonymKey: cryptoMat.devicePseudonymKey,
        kE2ee: cryptoMat.kE2ee,
        windowResetByBucketId,
        activeBucketIds,
        priceCatalog: effectiveCatalog.entries,
        nowMs,
        clockOffsetMs: config.clockOffsetMs,
      });
      // Single-transcript scan is partial and MUST NOT mark full-device coverage complete
      // unless full directory scan also runs right after (detached hook syncs).
      scanCompleted = false;
      if (singleRes.activeContextTokens !== null && singleRes.activeContextTokens > 0) {
        activeLocalContextTokens = singleRes.activeContextTokens;
        activeLocalCacheHitRatio = singleRes.activeCacheHitRatio;
      }
      if (opts?.includeFullDirectoryScan) {
        const dirRes = await scanBrainDirectoryIncremental({
          stateDb,
          brainRootDirs: usageRoots.map((r) => r.brainDir),
          usageRoots,
          rootByConversationId: swarmTopo.rootByConversationId,
          fallbackAccountOrBypass,
          familyId: config.familyId,
          privacyMode: config.privacyMode,
          devicePseudonymKey: cryptoMat.devicePseudonymKey,
          kE2ee: cryptoMat.kE2ee,
          windowResetByBucketId,
          activeBucketIds,
          priceCatalog: effectiveCatalog.entries,
          nowMs,
          clockOffsetMs: config.clockOffsetMs,
        });
        const dirMeta = dirRes as {
          scanCompleted?: boolean;
          usageThroughAtMs?: number;
          scannedSurfaces?: readonly ScannedSurface[];
        };
        scanCompleted = typeof dirMeta.scanCompleted === "boolean" ? dirMeta.scanCompleted : true;
        scanUsageThroughAtMs =
          typeof dirMeta.usageThroughAtMs === "number" && Number.isFinite(dirMeta.usageThroughAtMs)
            ? Math.trunc(dirMeta.usageThroughAtMs)
            : nowMs;
        if (Array.isArray(dirMeta.scannedSurfaces) && dirMeta.scannedSurfaces.length > 0) {
          const filtered = dirMeta.scannedSurfaces.filter(
            (s): s is ScannedSurface => s === "desktop" || s === "ide" || s === "cli",
          );
          if (filtered.length > 0) {
            scannedSurfaces = Array.from(new Set(filtered)).slice(0, 4);
          }
        }
        if (dirRes.latestContextTokens > 0 && activeLocalContextTokens === prevSnapshot.activeLocalContextTokens) {
          activeLocalContextTokens = dirRes.latestContextTokens;
          activeLocalCacheHitRatio = dirRes.latestCacheHitRatio;
        }
      }
    } else {
      const dirRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: usageRoots.map((r) => r.brainDir),
        usageRoots,
        rootByConversationId: swarmTopo.rootByConversationId,
        fallbackAccountOrBypass,
        familyId: config.familyId,
        privacyMode: config.privacyMode,
        devicePseudonymKey: cryptoMat.devicePseudonymKey,
        kE2ee: cryptoMat.kE2ee,
        windowResetByBucketId,
        activeBucketIds,
        priceCatalog: effectiveCatalog.entries,
        nowMs,
        clockOffsetMs: config.clockOffsetMs,
      });
      const dirMeta = dirRes as {
        scanCompleted?: boolean;
        usageThroughAtMs?: number;
        scannedSurfaces?: readonly ScannedSurface[];
      };
      scanCompleted = typeof dirMeta.scanCompleted === "boolean" ? dirMeta.scanCompleted : true;
      scanUsageThroughAtMs =
        typeof dirMeta.usageThroughAtMs === "number" && Number.isFinite(dirMeta.usageThroughAtMs)
          ? Math.trunc(dirMeta.usageThroughAtMs)
          : nowMs;
      if (Array.isArray(dirMeta.scannedSurfaces) && dirMeta.scannedSurfaces.length > 0) {
        const filtered = dirMeta.scannedSurfaces.filter(
          (s): s is ScannedSurface => s === "desktop" || s === "ide" || s === "cli",
        );
        if (filtered.length > 0) {
          scannedSurfaces = Array.from(new Set(filtered)).slice(0, 4);
        }
      }
      if (dirRes.latestContextTokens > 0) {
        activeLocalContextTokens = dirRes.latestContextTokens;
        activeLocalCacheHitRatio = dirRes.latestCacheHitRatio;
      }
    }

    const localCostDeltaByBucket = new Map<string, number>();
    for (const b of buckets) {
      if (isFlowBucket(b.bucketId)) continue;
      const afterCost = stateDb.queryBucketLocalCumulativeTotals(
        b.bucketId,
        activeAccountBlindId ?? undefined,
      ).costMicroUsd;
      const beforeCost = prevLocalCostByBucket.get(b.bucketId) ?? afterCost;
      localCostDeltaByBucket.set(b.bucketId, Math.max(0, afterCost - beforeCost));
    }

    // Record quota checkpoints, build clean single-member `calibrationSamples` (`B-12`), EWMA burn rate (`B-42`), & 10m spike (`B-34`)
    const calibrationSamples: CalibrationSample[] = [];
    const burnRateByBucket: Record<string, BucketBurnRateSummary> = {};
    let spikeAlert: SpikeAlertState | null = null;
    const sampledAtMinuteMs = Math.floor(nowMs / 60_000) * 60_000;

    if (verifiedLsSampled && !pendingSwitch && localIdentityFp && buckets.length > 0) {
      for (const b of buckets) {
        if (isFlowBucket(b.bucketId)) continue;
        // Versioned composite keys leave legacy, unscoped rows unattributed.
        const sampleKey = JSON.stringify([2, config.hubApiBaseUrl, config.familyId, config.deviceId,
          localIdentityFp, b.bucketId, b.window, b.resetAtMs]);
        stateDb.recordQuotaSamplePoint({
          bucketId: sampleKey,
          sampledAtMs: nowMs,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
        });

        const recentSamples = stateDb.queryRecentQuotaSamples(
          sampleKey,
          nowMs - 60 * 60_000,
          120,
        );
        burnRateByBucket[b.bucketId] = computeBucketBurnRateEwma({
          bucketId: b.bucketId,
          samples: recentSamples,
          currentRemainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
          nowMs,
        });

        const detectedSpike = detectShortWindowSpike({
          bucketId: b.bucketId,
          samples: recentSamples,
          nowMs,
        });
        if (
          detectedSpike &&
          (!spikeAlert || detectedSpike.deltaPpm > spikeAlert.deltaPpm)
        ) {
          spikeAlert = detectedSpike;
        }

        // Compare against previous checkpoint via `analyzeQuotaCheckpointSegment` (`B-12` & v0.8.1 multi-turn accumulation)
        const prevCp = stateDb.getQuotaCheckpoint(sampleKey);
        const cumTotals = stateDb.queryBucketLocalCumulativeTotals(
          b.bucketId,
          activeAccountBlindId ?? undefined,
        );
        let shouldAdvanceCheckpoint = !prevCp || b.resetAtMs === null || mode !== "authorized_family";
        if (prevCp && b.resetAtMs !== null && mode === "authorized_family") {
          const segSteps = Math.max(0, cumTotals.stepsCount - prevCp.cumulativeSteps);
          const segCost = Math.max(
            0,
            cumTotals.costMicroUsd - prevCp.cumulativeCostMicroUsd,
          );
          const activePeerConflictForBucket = (prevSnapshot.peerActiveLeases ?? []).some(
            (l) =>
              !l.isOwnOtherDevice &&
              l.expiresAtMs > nowMs &&
              (l.bucketId === b.bucketId ||
                l.bucketId.replace(/-(?:5h|weekly|7d)$/i, "") ===
                  b.bucketId.replace(/-(?:5h|weekly|7d)$/i, "")),
          );
          const seg = analyzeQuotaCheckpointSegment({
            bucketId: b.bucketId,
            window: b.window,
            prevRemainingPpm: prevCp.remainingPpm,
            prevResetAtMs: prevCp.resetAtMs,
            currRemainingPpm: b.remainingPpm,
            currResetAtMs: b.resetAtMs,
            localSegmentStepsCount: segSteps,
            localSegmentCostMicroUsd: segCost,
            hasActivePeerLeases: activePeerConflictForBucket,
          });
          if (
            seg.eligibleForLocalCalibration &&
            !seg.hasRemoteGap &&
            seg.deltaPpm > 0 &&
            !activePeerConflictForBucket
          ) {
            calibrationSamples.push({
              bucketId: b.bucketId,
              windowResetAtMs: b.resetAtMs,
              deltaRemainingPpm: seg.deltaPpm,
              deltaCostMicroUsd: segCost,
              sampledAtMinuteMs,
            });
          }
          const isWeeklyWindow =
            b.window === "7d" ||
            b.window === "weekly" ||
            /-(weekly|7d)$/i.test(b.bucketId);
          const minCalibrationDeltaPpm = isWeeklyWindow ? 5_000 : 15_000;
          const zeroStepRemoteDrop =
            segSteps === 0 && b.remainingPpm < prevCp.remainingPpm;
          const taintedThresholdReached =
            segSteps >= 3 &&
            seg.deltaPpm >= minCalibrationDeltaPpm &&
            !seg.eligibleForLocalCalibration;
          // Advance the baseline checkpoint when a sample is emitted, a window reset / minor 7d rolling rebound occurs,
          // ANY zero-local-step remote drop occurs (including sub-1% peer drops so 0 local steps are lost and peer usage never pollutes local calibration),
          // or a segment already crossed `>= 3` steps & `>= minCalibrationDeltaPpm` but failed sanity bounds (`taintedThresholdReached`).
          // Sub-threshold local turns keep accumulating cleanly!
          shouldAdvanceCheckpoint =
            seg.windowResetJump ||
            seg.hasRemoteGap ||
            zeroStepRemoteDrop ||
            taintedThresholdReached ||
            seg.eligibleForLocalCalibration ||
            b.remainingPpm > prevCp.remainingPpm;
        }
        if (shouldAdvanceCheckpoint) {
          stateDb.upsertQuotaCheckpoint({
            bucketId: sampleKey,
            remainingPpm: b.remainingPpm,
            resetAtMs: b.resetAtMs,
            sampledAtMs: nowMs,
            cumulativeSteps: cumTotals.stepsCount,
            cumulativeCostMicroUsd: cumTotals.costMicroUsd,
          });
        }
      }
    }

    const { bindingBucketId, geminiFallbackHint } =
      computeBindingBucketAndFallbackHint(buckets, nowMs);
    const swarmTreeRollups = stateDb.querySwarmTreeRollups(8);

    let confirmedMemberUsage = activeAccountBlindId === prevSnapshot.activeAccountBlindId
      ? prevSnapshot.confirmedMemberUsage ?? [] : [];
    let myBucketBudgets = prevSnapshot.myBucketBudgets;
    let lockedBuckets: string[] = [...(prevSnapshot.lockedBuckets ?? [])];
    let peerActiveLeases = prevSnapshot.peerActiveLeases;
    let reconciliation: ReconciliationBucketStatus[] =
      prevSnapshot.reconciliation ?? [];
    let pendingGrants: PendingGrantSummary[] = prevSnapshot.pendingGrants ?? [];
    let slotQueue: SlotQueueItem[] = prevSnapshot.slotQueue ?? [];
    let unreadChatCount = prevSnapshot.unreadChatCount ?? 0;
    let unmonitoredAnalysis: UnmonitoredUsageAnalysis | null =
      prevSnapshot.unmonitoredAnalysis ?? null;
    let recentViolations: PolicyViolationAlert[] =
      prevSnapshot.recentViolations ?? [];
    let nextAttestNonce: string | null = prevSnapshot.nextAttestNonce ?? null;
    let rosterRevision: number | undefined = prevSnapshot.rosterRevision;
    let localIntegrityStatus: IntegrityStatus =
      prevSnapshot.localIntegrityStatus ?? "unknown";
    let localIntegrityModifiedFiles: string[] =
      prevSnapshot.localIntegrityModifiedFiles ?? [];
    let poolVerification: PoolVerificationSummary[] | undefined =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? prevSnapshot.poolVerification
        : undefined;
    let pendingRefreshJob: PendingRefreshJobHint | null =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? (prevSnapshot.pendingRefreshJob ?? null)
        : null;
    let usageThroughAtMs: number | undefined =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? prevSnapshot.usageThroughAtMs
        : undefined;
    let confirmedPolicyRevision: number | undefined =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? prevSnapshot.confirmedPolicyRevision
        : undefined;
    let usageChangeBreakdowns: UsageChangeBreakdown[] =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? [...(prevSnapshot.usageChangeBreakdowns ?? [])]
        : [];
    let lastSelfBoostReceipt: SelfBoostReceipt | null =
      activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
        ? (prevSnapshot.lastSelfBoostReceipt ?? null)
        : null;
    let priceCatalogRepricedThisRefresh = false;
    let shouldRefreshRosterAfterSave = false;

    // Async cached plugin file integrity check (L1) — zero hot-path overhead
    let clientIntegrityPayload: ClientIntegrityPayload | undefined;
    const pluginRootDir = this.resolvePluginRootDir();
    const integrityResult = pluginRootDir
      ? await verifyPluginIntegrity(pluginRootDir).catch(() => null)
      : null;
    const incompleteUpdate =
      integrityResult && pluginRootDir
        ? evaluateIncompleteUpdate(this.pluginDataDir, integrityResult, pluginRootDir)
        : { isIncompleteUpdate: false };
    if (integrityResult) {
      if (integrityResult.status === "verified") {
        // Clear any leftover update-state.json once installation is verified intact (e.g. after manual repair).
        clearUpdateTransactionStateSync(this.pluginDataDir);
      }
      if (incompleteUpdate.isIncompleteUpdate) {
        localIntegrityStatus = "unknown";
        localIntegrityModifiedFiles = [...integrityResult.modifiedFiles, ...integrityResult.missingFiles];
      } else {
        localIntegrityStatus = integrityResult.status;
        localIntegrityModifiedFiles = [...integrityResult.modifiedFiles, ...integrityResult.missingFiles];
      }
    }
    const hookHb = readHookHeartbeatSync(this.pluginDataDir);
    let tamperState = readLocalTamperStateSync(this.pluginDataDir);
    // A past incident remains in the audit trail. Only retire the local alert after a
    // clean independent check, never during the refresh that detected the change.
    if (recoveryCandidate && isEnrolled && cryptoMat.kBlind && integrityResult?.status === "verified" &&
        !configSealBroken && !snapshotSealBroken &&
        tamperState.lastTamperAtMs === initialTamper.lastTamperAtMs &&
        tamperState.stateTamperCount === initialTamper.stateTamperCount &&
        this.currentSealsValid(this.loadOrCreateConfig(), this.readStoredSnapshot(), cryptoMat.kSeal)) {
      clearRecoveredTamperStateFile(this.pluginDataDir);
      tamperState = readLocalTamperStateSync(this.pluginDataDir);
    }
    const stateTamperDetected =
      configSealBroken ||
      snapshotSealBroken ||
      tamperState.stateTamperCount > 0;

    if (integrityResult && integrityResult.status !== "unknown" && !incompleteUpdate.isIncompleteUpdate) {
      clientIntegrityPayload = {
        clientVersion: CORE_CLIENT_VERSION,
        manifestHash: integrityResult.manifestHash,
        // Keep the observed digest for comparison, but never attest to a failed local check.
        ...(integrityResult.status === "mismatch" ? { integrityUnavailable: true } : {}),
        ...(integrityResult.hooksConfigHash
          ? { hooksConfigHash: integrityResult.hooksConfigHash }
          : {}),
        hookSeq: hookHb?.hookSeq ?? 0,
        ...(hookHb?.lastTriggeredAtMs
          ? { hookLastAtMs: hookHb.lastTriggeredAtMs }
          : {}),
        stateTamperCount: tamperState.stateTamperCount,
        ...(prevSnapshot.nextAttestNonce
          ? { attestReplyNonce: prevSnapshot.nextAttestNonce }
          : {}),
      };
    } else if (integrityResult || hookHb || tamperState.stateTamperCount > 0 || prevSnapshot.nextAttestNonce) {
      // Omit manifestHash and flag `integrityUnavailable: true` when integrity is unavailable or an
      // authenticated incomplete update is pending recovery (prevents false tampering alerts on the hub).
      clientIntegrityPayload = {
        clientVersion: CORE_CLIENT_VERSION,
        integrityUnavailable: true,
        hookSeq: hookHb?.hookSeq ?? 0,
        ...(hookHb?.lastTriggeredAtMs
          ? { hookLastAtMs: hookHb.lastTriggeredAtMs }
          : {}),
        stateTamperCount: tamperState.stateTamperCount,
        ...(prevSnapshot.nextAttestNonce
          ? { attestReplyNonce: prevSnapshot.nextAttestNonce }
          : {}),
      };
    }

    let syncHealth: LocalSyncHealth = prevSnapshot.syncHealth ?? {
      lastSuccessAtMs: null,
      lastAttemptAtMs: null,
      lastErrorCode: null,
      pendingQueueCount: 0,
      consecutiveFailures: 0,
      clockOffsetMs: config.clockOffsetMs,
      proxyActive: Boolean(config.proxyUrl),
    };

    // Refresh STRICTLY LOCAL-ONLY Context Window & Session Speed telemetry (NEVER uploaded!)
    try {
      const localTel = config.composerLocalStatsEnabled !== false && collectLocalSessionTelemetry({
        conversationId: opts?.conversationId ?? null,
        userHomeDir: this.opts.userHomeDir,
        env: this.opts.env,
        nowMs,
      });
      if (localTel) {
        saveLocalSessionTelemetry(this.pluginDataDir, localTel);
      }
    } catch {
      // Non-fatal local UI enhancement
    }

    // Cloud Sync Pulse (strictly skipped with 0 network calls in personal_bypass / local_only / signed_out / localOnlyQuotaRefresh!)
    if (
      !opts?.localOnlyQuotaRefresh &&
      cryptoMat.syncCtx &&
      (mode === "authorized_family" || mode === "restricted_family") &&
      activeAccountBlindId &&
      !pendingSwitch
    ) {
      try {
        let ownerSealedModelBlobs: OwnerSealedModelItem[] = [];
        if (
          mode === "authorized_family" &&
          !config.reportingPaused &&
          config.adminPublicKeySpkiB64 &&
          config.familyId
        ) {
          try {
            ownerSealedModelBlobs = await this.buildOwnerSealedModelBlobs({
              stateDb,
              familyId: config.familyId,
              accountBlindId: activeAccountBlindId,
              adminPublicKeySpkiB64: config.adminPublicKeySpkiB64,
              nowMs,
            });
          } catch {
            ownerSealedModelBlobs = [];
          }
        }

        const promptCreditsPayload: PromptCreditsSample | undefined =
          credits &&
          (credits.availablePromptCredits !== null ||
            credits.monthlyPromptCredits !== null)
            ? {
                available: credits.availablePromptCredits,
                monthly: credits.monthlyPromptCredits,
                ...(promptCreditsUnexpectedDrop ? { unexpectedDrop: true } : {}),
              }
            : undefined;

        const wireLeaseAction = normalizeRuntimeLeaseAction(
          opts?.leaseAction,
          buckets,
        );

        let sessionWatermarks: SessionWatermarkItem[] | undefined;
        if (
          mode === "authorized_family" &&
          !config.reportingPaused &&
          cryptoMat.kBlind
        ) {
          try {
            const sessionTotals = stateDb.queryAccountSessionTokenTotals(
              activeAccountBlindId,
              64,
            );
            if (sessionTotals.length > 0) {
              sessionWatermarks = await Promise.all(
                sessionTotals.map(async (item) => ({
                  sessionDigest: await computeSessionWatermarkDigest(
                    cryptoMat.kBlind!,
                    item.sessionId,
                  ),
                  totalTokens: item.totalTokens,
                })),
              );
            }
          } catch {
            sessionWatermarks = undefined;
          }
        }

        if (
          isStandaloneSession &&
          liveSession.fingerprint &&
          !(await this.verifyStandaloneSessionStillMatches({
            conn,
            standaloneKind,
            expectedFingerprint: liveSession.fingerprint,
            lsOptions: lsOpts,
          }))
        ) {
          if (current()) {
            identityGeneration = stateDb.invalidateIdentity(identityGeneration);
            invalidate();
          }
          return this.getSnapshot();
        }
        if (!current()) return this.getSnapshot();

        const syncCoveragePayload: SyncCoverageReport | undefined =
          mode === "authorized_family" && !config.reportingPaused
            ? {
                scanCompleted,
                usageThroughAtMs: scanUsageThroughAtMs,
                batchComplete: scanCompleted,
                scannedSurfaces,
              }
            : undefined;

        const effectiveKnownRevision = Math.max(
          this.knownPolicyRevision,
          config.knownPolicyRevision,
          prevSnapshot.confirmedPolicyRevision ?? 0,
        );
        const targetBlindId = activeAccountBlindId;
        const pulseAttempt = await this.withSerializedSyncPulse(async ({ waitedOnPeer }) => {
          const latestNonceMeta = this.readLatestAttestNonceMeta(
            config.familyId,
            config.deviceId,
          );
          if (
            waitedOnPeer &&
            !opts?.dryRunSync &&
            wireLeaseAction.op === "none" &&
            calibrationSamples.length === 0 &&
            stateDb.countPendingOutboundEvents(targetBlindId) === 0
          ) {
            const latestSnap = this.readStoredSnapshot();
            const recentPeerAtMs = Math.max(
              latestNonceMeta?.updatedAtMs ?? 0,
              latestSnap?.syncHealth?.lastSuccessAtMs ?? 0,
            );
            const nonceMatchesAccount =
              !latestNonceMeta?.accountBlindId ||
              latestNonceMeta.accountBlindId === targetBlindId;
            if (
              recentPeerAtMs > 0 &&
              Date.now() - recentPeerAtMs < COALESCED_PULSE_RECENT_MS &&
              nonceMatchesAccount &&
              latestSnap &&
              latestSnap.mode === mode &&
              latestSnap.activeAccountBlindId === targetBlindId
            ) {
              return {
                coalesced: true as const,
                latestSnap,
                latestNonce: latestNonceMeta?.nonce ?? latestSnap.nextAttestNonce ?? null,
                recentPeerAtMs,
              };
            }
          }
          const freshNonce =
            latestNonceMeta?.nonce ??
            this.readLatestAttestNonce(
              config.familyId,
              config.deviceId,
              prevSnapshot.nextAttestNonce ?? null,
            );
          let pulseClientIntegrity = clientIntegrityPayload;
          if (freshNonce) {
            pulseClientIntegrity = pulseClientIntegrity
              ? { ...pulseClientIntegrity, attestReplyNonce: freshNonce }
              : {
                  clientVersion: CORE_CLIENT_VERSION,
                  integrityUnavailable: true,
                  hookSeq: hookHb?.hookSeq ?? 0,
                  ...(hookHb?.lastTriggeredAtMs
                    ? { hookLastAtMs: hookHb.lastTriggeredAtMs }
                    : {}),
                  stateTamperCount: tamperState.stateTamperCount,
                  attestReplyNonce: freshNonce,
                };
          }
          const res = await sendStatelessSyncPulse({
            ctx: { ...cryptoMat.syncCtx!, isCurrent: current },
            mode,
            activeAccountBlindId,
            knownPolicyRevision: effectiveKnownRevision,
            ...(effectiveKnownRevision > 0
              ? { confirmedPolicyRevision: effectiveKnownRevision }
              : {}),
            buckets: sampled ? buckets : [],
            leaseAction: wireLeaseAction,
            ownerSealedModelBlobs,
            promptCredits: promptCreditsPayload,
            calibrationSamples:
              calibrationSamples.length > 0 ? calibrationSamples : undefined,
            knownPriceCatalogVersion: Math.max(
              config.knownPriceCatalogVersion,
              effectiveCatalog.version,
            ),
            reportingPaused: false,
            ...(pulseClientIntegrity
              ? { clientIntegrity: pulseClientIntegrity }
              : {}),
            ...(sessionWatermarks ? { sessionWatermarks } : {}),
            ...(syncCoveragePayload ? { syncCoverage: syncCoveragePayload } : {}),
            onAttestNonceUpdated: (updatedNonce) => {
              nextAttestNonce = updatedNonce;
              this.writeLatestAttestNonce(
                config.familyId,
                config.deviceId,
                updatedNonce,
                activeAccountBlindId,
              );
            },
            stateDb,
            dryRun: opts?.dryRunSync,
            nowMs,
          });
          return { coalesced: false as const, pulseOut: res };
        });

        if (!current()) return this.getSnapshot();
        // Re-read config in case `onClockOffsetUpdated` updated clockOffsetMs
        config = this.loadOrCreateConfig();

        const pulseOut = pulseAttempt.coalesced ? null : pulseAttempt.pulseOut;
        if (pulseAttempt.coalesced) {
          const peerSnap = pulseAttempt.latestSnap;
          nextAttestNonce = pulseAttempt.latestNonce;
          if (peerSnap.updatedAtMs >= prevSnapshot.updatedAtMs) {
            myBucketBudgets = peerSnap.myBucketBudgets;
            lockedBuckets = [...(peerSnap.lockedBuckets ?? [])];
            peerActiveLeases = peerSnap.peerActiveLeases;
            reconciliation = peerSnap.reconciliation ?? reconciliation;
            pendingGrants = peerSnap.pendingGrants ?? pendingGrants;
            slotQueue = peerSnap.slotQueue ?? slotQueue;
            unreadChatCount = peerSnap.unreadChatCount ?? unreadChatCount;
            poolVerification = peerSnap.poolVerification ?? poolVerification;
            pendingRefreshJob = peerSnap.pendingRefreshJob ?? pendingRefreshJob;
            rosterRevision = peerSnap.rosterRevision ?? rosterRevision;
            unmonitoredAnalysis = peerSnap.unmonitoredAnalysis ?? unmonitoredAnalysis;
            recentViolations = peerSnap.recentViolations ?? recentViolations;
            confirmedPolicyRevision = peerSnap.confirmedPolicyRevision ?? confirmedPolicyRevision;
            if (peerSnap.confirmedMemberUsage) {
              confirmedMemberUsage = peerSnap.confirmedMemberUsage;
            }
          }
          syncHealth = {
            ...(peerSnap.syncHealth ?? syncHealth),
            lastSuccessAtMs: Math.max(
              peerSnap.syncHealth?.lastSuccessAtMs ?? 0,
              pulseAttempt.recentPeerAtMs,
            ),
            lastAttemptAtMs: nowMs,
            lastErrorCode: null,
            pendingQueueCount: stateDb.countPendingOutboundEvents(activeAccountBlindId),
            deadLetterCount: stateDb.countDeadLetterOutboundEvents(activeAccountBlindId),
            consecutiveFailures: 0,
            clockOffsetMs: config.clockOffsetMs,
            proxyActive: Boolean(config.proxyUrl),
          };
        } else if (pulseOut && pulseOut.response) {
          syncHealth = {
            lastSuccessAtMs: nowMs,
            lastAttemptAtMs: nowMs,
            lastErrorCode: null,
            pendingQueueCount: stateDb.countPendingOutboundEvents(
              activeAccountBlindId,
            ),
            deadLetterCount: stateDb.countDeadLetterOutboundEvents(
              activeAccountBlindId,
            ),
            consecutiveFailures: 0,
            clockOffsetMs: config.clockOffsetMs,
            proxyActive: Boolean(pulseOut.proxyUsed || config.proxyUrl),
            upgradeRequired: false,
            minClientVersion: null,
            authRevoked: false,
          };

          if (!pulseOut.response.accountMatched) {
            // Unmatched -> transition immediately to Personal Non-Family Physical Disconnect Bypass & cache locally (`B-18`)!
            mode = "personal_bypass";
            myBucketBudgets = [];
            lockedBuckets = [];
            peerActiveLeases = [];
            reconciliation = [];
            pendingGrants = [];
            slotQueue = [];
            unreadChatCount = 0;
            poolVerification = undefined;
            pendingRefreshJob = null;
            usageThroughAtMs = undefined;
            confirmedPolicyRevision = undefined;
            usageChangeBreakdowns = [];
            lastSelfBoostReceipt = null;
            this.clearChatCryptoCache();
            this.stopRealtimeWs();
            stateDb.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, nowMs);
            const nextPersonal = Array.from(
              new Set([
                ...config.personalAccountBlindIds,
                activeAccountBlindId.toLowerCase(),
              ]),
            ).slice(0, 32);
            config = { ...config, personalAccountBlindIds: nextPersonal };
            this.saveConfig(config);
          } else {
            this.knownPolicyRevision = pulseOut.response.policyRevision;
            confirmedPolicyRevision = pulseOut.response.policyRevision;
            mode =
              pulseOut.response.accessPolicy === "restricted"
                ? "restricted_family"
                : "authorized_family";
            if (mode === "restricted_family") {
              this.clearChatCryptoCache();
            }
            // Q23: Preserve unrelated still-active buckets (e.g. weekly) when hub returns a partial `myBucketBudgets` set
            const incomingBudgets = pulseOut.response.myBucketBudgets;
            const prevSameAccountBudgets =
              activeAccountBlindId === prevSnapshot.activeAccountBlindId && !changed
                ? prevSnapshot.myBucketBudgets
                : [];
            if (prevSameAccountBudgets.length > 0 && incomingBudgets.length > 0) {
              const incomingIds = new Set(incomingBudgets.map((b) => b.bucketId));
              const preservedUnrelated = prevSameAccountBudgets.filter(
                (prevB) =>
                  !incomingIds.has(prevB.bucketId) &&
                  prevB.windowResetAtMs > nowMs + config.clockOffsetMs,
              );
              myBucketBudgets = [...incomingBudgets, ...preservedUnrelated];
            } else {
              myBucketBudgets = incomingBudgets;
            }
            if (verifiedLsSampled && mode === "authorized_family") {
              const incomingIds = new Set(incomingBudgets.map((mb) => mb.bucketId));
              const stillConfirmed = confirmedMemberUsage.filter(
                (row) =>
                  row.windowResetAtMs > nowMs + config.clockOffsetMs &&
                  (!buckets.some((b) => b.bucketId === row.bucketId) ||
                    !incomingIds.has(row.bucketId)),
              );
              confirmedMemberUsage = stillConfirmed.concat(incomingBudgets.flatMap(raw => {
                const live = buckets.find(item => item.bucketId === raw.bucketId);
                if (live?.resetAtMs == null || Math.abs(live.resetAtMs - raw.windowResetAtMs) > 150_000 ||
                    raw.poolOfficialRemainingPpm === null) return [];
                const b = currentMemberBudget(raw, live, nowMs + config.clockOffsetMs);
                return b ? [{bucketId: b.bucketId, windowResetAtMs: b.windowResetAtMs, usedPpm: b.myUsedPpm}] : [];
              }));
            }
            lockedBuckets = Array.isArray(pulseOut.response.lockedBuckets)
              ? [...pulseOut.response.lockedBuckets]
              : [];
            peerActiveLeases = pulseOut.response.peerActiveLeases;
            if (Array.isArray(pulseOut.response.reconciliation)) {
              reconciliation = pulseOut.response.reconciliation;
            }
            if (Array.isArray(pulseOut.response.pendingGrants)) {
              pendingGrants = pulseOut.response.pendingGrants;
            }
            if (Array.isArray(pulseOut.response.slotQueue)) {
              slotQueue = pulseOut.response.slotQueue;
            }
            if (typeof pulseOut.response.unreadChatCount === "number") {
              unreadChatCount = pulseOut.response.unreadChatCount;
            }
            if (pulseOut.response.nextAttestNonce !== undefined) {
              nextAttestNonce = pulseOut.response.nextAttestNonce;
              this.writeLatestAttestNonce(
                config.familyId,
                config.deviceId,
                nextAttestNonce,
                activeAccountBlindId,
              );
            }
            if (Array.isArray(pulseOut.response.poolVerification)) {
              poolVerification = pulseOut.response.poolVerification;
            }
            pendingRefreshJob = pulseOut.response.pendingRefreshJob ?? null;
            if (scanCompleted && pulseOut.batchComplete === true) {
              usageThroughAtMs = Math.max(usageThroughAtMs ?? 0, scanUsageThroughAtMs);
            }
            if (typeof pulseOut.response.rosterRevision === "number") {
              if (
                prevSnapshot.rosterRevision !== pulseOut.response.rosterRevision
              ) {
                shouldRefreshRosterAfterSave = true;
              }
              rosterRevision = pulseOut.response.rosterRevision;
            }
            if (pulseOut.response.unmonitoredAnalysis !== undefined) {
              unmonitoredAnalysis = pulseOut.response.unmonitoredAnalysis;
            }
            if (Array.isArray(pulseOut.response.recentViolations)) {
              recentViolations = pulseOut.response.recentViolations;
            }

            let configChanged = false;
            const normalizedBlind = activeAccountBlindId.toLowerCase();
            if (!config.knownFamilyAccountBlindIds.includes(normalizedBlind)) {
              config = {
                ...config,
                knownFamilyAccountBlindIds: [
                  ...config.knownFamilyAccountBlindIds,
                  normalizedBlind,
                ].slice(0, 16),
              };
              configChanged = true;
            }
            if (pulseOut.response.policyRevision !== config.knownPolicyRevision) {
              config = {
                ...config,
                knownPolicyRevision: pulseOut.response.policyRevision,
              };
              configChanged = true;
            }
            if (
              pulseOut.response.adminPublicKeySpkiB64 &&
              pulseOut.response.adminPublicKeySpkiB64 !== config.adminPublicKeySpkiB64
            ) {
              config = {
                ...config,
                adminPublicKeySpkiB64: pulseOut.response.adminPublicKeySpkiB64,
              };
              configChanged = true;
            }

            // Persist dynamic server `priceCatalog` and reprice local `provisional_priced` records (`D-05` / `B-44`)
            if (
              Array.isArray(pulseOut.response.priceCatalog) &&
              pulseOut.response.priceCatalog.length > 0 &&
              typeof pulseOut.response.priceCatalogVersion === "number" &&
              pulseOut.response.priceCatalogVersion > config.knownPriceCatalogVersion
            ) {
              const converted = convertWirePriceCatalogItems(
                pulseOut.response.priceCatalog,
              );
              saveDynamicPriceCatalog(this.pluginDataDir, {
                version: pulseOut.response.priceCatalogVersion,
                updatedAtMs: nowMs,
                entries: converted,
              });
              config = {
                ...config,
                knownPriceCatalogVersion: pulseOut.response.priceCatalogVersion,
              };
              configChanged = true;
              priceCatalogRepricedThisRefresh = true;

              try {
                const mergedCatalog = mergePriceCatalog(
                  converted,
                  DEFAULT_PRICE_CATALOG,
                );
                await stateDb.repriceProvisionalRecords({
                  priceCatalog: mergedCatalog,
                  familyId: config.familyId,
                  privacyMode: config.privacyMode,
                  devicePseudonymKey: cryptoMat.devicePseudonymKey,
                  kE2ee: cryptoMat.kE2ee,
                  windowResetByBucketId,
                });
              } catch {
                // Non-fatal background repricing
              }
            }

            if (configChanged) {
              this.saveConfig(config);
            }

            // Compute redacted, zero-PII `"核对这次变化"` attribution deltas per bucket
            const effectiveNowForBreakdown = nowMs + config.clockOffsetMs;
            const prevBreakdownMap = new Map<string, UsageChangeBreakdown>();
            for (const item of usageChangeBreakdowns) {
              prevBreakdownMap.set(item.bucketId, item);
            }
            const nextBreakdowns: UsageChangeBreakdown[] = [];
            const activePricingSource: PricingSource =
              effectiveCatalog.version > 0 ? "hub_catalog" : "official_table";
            for (const currB of myBucketBudgets) {
              const prevB = prevSameAccountBudgets.find(
                (p) =>
                  p.bucketId === currB.bucketId &&
                  isSameResetWindowMs(p.windowResetAtMs, currB.windowResetAtMs),
              );
              const currCeiling = resolveMemberEffectiveCeilingPpm(
                currB,
                effectiveNowForBreakdown,
              );
              const prevCeiling = prevB
                ? resolveMemberEffectiveCeilingPpm(prevB, effectiveNowForBreakdown)
                : currCeiling;
              const ceilingChangeDeltaPpm = Math.max(
                -2_000_000,
                Math.min(2_000_000, Math.round(currCeiling - prevCeiling)),
              );
              const totalUsedDeltaPpm = prevB
                ? Math.round(currB.myUsedPpm - prevB.myUsedPpm)
                : Math.round(currB.myUsedPpm);

              const localDeltaCost = localCostDeltaByBucket.get(currB.bucketId) ?? 0;
              const isWeeklyB = /-(weekly|7d)$/i.test(currB.bucketId);
              const fallbackFullMicroUsd = isWeeklyB ? 800_000_000 : 200_000_000;
              let estNewStepsPpm =
                localDeltaCost > 0
                  ? Math.round((localDeltaCost * 1_000_000) / fallbackFullMicroUsd)
                  : 0;
              if (totalUsedDeltaPpm > 0 && estNewStepsPpm > totalUsedDeltaPpm) {
                estNewStepsPpm = totalUsedDeltaPpm;
              }
              const pricingOrValuationDeltaPpm =
                priceCatalogRepricedThisRefresh && totalUsedDeltaPpm !== estNewStepsPpm
                  ? Math.max(
                      -2_000_000,
                      Math.min(2_000_000, totalUsedDeltaPpm - estNewStepsPpm),
                    )
                  : 0;
              const lateBackfillPpm = Math.max(
                -2_000_000,
                Math.min(
                  2_000_000,
                  totalUsedDeltaPpm - estNewStepsPpm - pricingOrValuationDeltaPpm,
                ),
              );
              const hasDelta =
                estNewStepsPpm !== 0 ||
                lateBackfillPpm !== 0 ||
                pricingOrValuationDeltaPpm !== 0 ||
                ceilingChangeDeltaPpm !== 0;
              const prevStored = prevBreakdownMap.get(currB.bucketId);
              if (
                !hasDelta &&
                prevStored &&
                isSameResetWindowMs(prevStored.windowResetAtMs, currB.windowResetAtMs)
              ) {
                nextBreakdowns.push(prevStored);
              } else {
                nextBreakdowns.push(
                  UsageChangeBreakdownSchema.parse({
                    bucketId: currB.bucketId,
                    windowResetAtMs: currB.windowResetAtMs,
                    updatedAtMs: nowMs,
                    newScannedStepsPpm: Math.max(-2_000_000, Math.min(2_000_000, estNewStepsPpm)),
                    lateBackfillPpm,
                    pricingOrValuationDeltaPpm,
                    ceilingChangeDeltaPpm,
                    pricingSource: activePricingSource,
                  }),
                );
              }
            }
            usageChangeBreakdowns = nextBreakdowns.slice(0, 16);

            // Clear stale `lastSelfBoostReceipt` once its window has rolled over
            if (lastSelfBoostReceipt) {
              const matchingBoostBucket = myBucketBudgets.find(
                (b) => b.bucketId === lastSelfBoostReceipt!.bucketId,
              );
              if (
                lastSelfBoostReceipt.accountBlindId !== activeAccountBlindId ||
                (matchingBoostBucket &&
                  !isSameResetWindowMs(
                    matchingBoostBucket.windowResetAtMs,
                    lastSelfBoostReceipt.windowResetAtMs,
                  ))
              ) {
                lastSelfBoostReceipt = null;
              }
            }
          }
        }
      } catch (err) {
        // Offline / transient network error / HTTP 426 / permanent 401/403 revocation (`B-33` / `P1-C9`)
        const errCode =
          err instanceof SyncHttpError
            ? err.errorCode
            : err instanceof Error
              ? err.name || "network_error"
              : "network_error";
        const isUpgradeRequired =
          err instanceof SyncHttpError && err.statusCode === 426;
        const isAuthRevoked =
          err instanceof SyncHttpError && err.permanentAuthRevoked;
        if (isAuthRevoked && current()) {
          pendingSwitch = true;
          identityError = "auth_revoked";
          identityGeneration = stateDb.invalidateIdentity(identityGeneration);
          if (mode !== "restricted_family") mode = "signed_out";
          this.clearChatCryptoCache();
          this.stopRealtimeWs();
          stateDb.recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT, Date.now());
        }
        syncHealth = {
          lastSuccessAtMs: syncHealth.lastSuccessAtMs,
          lastAttemptAtMs: nowMs,
          lastErrorCode: errCode.slice(0, 128),
          pendingQueueCount: stateDb.countPendingOutboundEvents(
            activeAccountBlindId,
          ),
          deadLetterCount: stateDb.countDeadLetterOutboundEvents(
            activeAccountBlindId,
          ),
          consecutiveFailures: (syncHealth.consecutiveFailures ?? 0) + 1,
          clockOffsetMs: this.loadOrCreateConfig().clockOffsetMs,
          proxyActive: Boolean(config.proxyUrl),
          upgradeRequired: isUpgradeRequired
            ? true
            : (syncHealth.upgradeRequired ?? false),
          minClientVersion: isUpgradeRequired
            ? err.minClientVersion
            : (syncHealth.minClientVersion ?? null),
          authRevoked: isAuthRevoked
            ? true
            : (syncHealth.authRevoked ?? false),
        };
      }
    }
    if (pendingSwitch || mode === "personal_bypass" || mode === "local_only" || mode === "signed_out") {
      if (mode === "personal_bypass" || mode === "signed_out") activeAccountBlindId = null;
      nextAttestNonce = null;
      rosterRevision = undefined;
      myBucketBudgets = [];
      lockedBuckets = [];
      peerActiveLeases = [];
      reconciliation = [];
      pendingGrants = [];
      slotQueue = [];
      unreadChatCount = 0;
      unmonitoredAnalysis = null;
      recentViolations = [];
      poolVerification = undefined;
      pendingRefreshJob = null;
      usageChangeBreakdowns = [];
      lastSelfBoostReceipt = null;
      this.stopRealtimeWs();
    }

    // Strictly LOCAL-ONLY multi-account profile cache (NEVER uploaded, zero OAuth tokens/secrets!)
    if (!current()) return this.getSnapshot();
    if (localProfileEmail && !conflict && userStatus?.signedIn) {
      try {
        upsertLocalAccountProfile(
          this.accountProfilesPath,
          {
            email: localProfileEmail,
            preserveQuota: !sampled,
            displayName: localProfileDisplayName,
            avatarDataUrl: localProfileAvatarDataUrl,
            planTier:
              localProfilePlanTier ??
              credits?.userTierName ??
              credits?.userTierId ??
              "",
            isFamilyAccount:
              mode === "authorized_family" || mode === "restricted_family",
            mode,
            needsRelogin: false,
            buckets: buckets.map((b) => ({
              bucketId: b.bucketId,
              window: b.window,
              remainingPpm: b.remainingPpm,
              resetAtMs: b.resetAtMs,
            })),
          },
          nowMs,
        );
        syncLocalAccountVaultAndPowertoolsInterop({
          pluginDataDir: this.pluginDataDir,
          userHomeDir: this.opts.userHomeDir ?? os.homedir(),
          activeEmailHint: localProfileEmail,
          env: this.opts.env ?? process.env,
          nowMs,
        });
      } catch {
        // Non-fatal local account display cache update
      }
    }

    const zeroCreditBurnLocked =
      config.zeroCreditBurnEnabled &&
      (promptCreditsUnexpectedDrop ||
        buckets.some(
          (b) => !isFlowBucket(b.bucketId) && b.remainingPpm <= 10_000,
        ));
    const finalQuotaUpdatedAtMs = sampled ? nowMs : prevSnapshot.quotaUpdatedAtMs ?? 0;
    const {
      bindingBucketId: finalBindingBucketId,
      geminiFallbackHint: finalGeminiFallbackHint,
    } = computeBindingBucketAndFallbackHint(buckets, nowMs, {
      myBucketBudgets,
      quotaUpdatedAtMs: finalQuotaUpdatedAtMs,
      mode,
      promptCreditsUnexpectedDrop,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
      zeroCreditBurnLocked,
      lockedBuckets,
      clockOffsetMs: syncHealth.clockOffsetMs,
    });

    const updatedSnapshot: QuotaStateSnapshot = {
      schemaVersion: 2,
      locale: config.locale,
      updatedAtMs: nowMs,
      quotaUpdatedAtMs: finalQuotaUpdatedAtMs,
      confirmedMemberUsage: mode === "authorized_family" && !pendingSwitch ? confirmedMemberUsage : [],
      quotaSource, quotaError, identityGeneration, identityError, realtimeAvailable,
      grantsUpdatedAtMs: prevSnapshot.grantsUpdatedAtMs ?? null,
      lsVersion,
      mode,
      activeAccountBlindId:
        mode === "personal_bypass" ? null : activeAccountBlindId,
      confirmedAccountFingerprint: confirmedFingerprint,
      pendingSwitch,
      storageUnverified,
      reportingPaused: isEnrolled ? false : config.reportingPaused,
      inFlightReservedPpm:
        opts?.inFlightReservedPpm ?? prevSnapshot.inFlightReservedPpm ?? 0,
      promptCreditsUnexpectedDrop,
      previousAvailablePromptCredits: currCreditsAvailable,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
      zeroCreditBurnLocked,
      lockedBuckets,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
      economyTargetModel: config.economyTargetModel,
      swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
      softWarn80Ppm: config.softWarn80Ppm,
      sprintWarn95Ppm: config.sprintWarn95Ppm,
      hardBlock100Ppm: config.hardBlock100Ppm,
      runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
      ...(config.quietHours ? { quietHours: config.quietHours } : {}),
      composerHudEnabled: config.composerHudEnabled,
      composerLocalStatsEnabled: config.composerLocalStatsEnabled,
      composerCoexistCompact: config.composerCoexistCompact,
      sidebarAccountSwitcherEnabled: config.sidebarAccountSwitcherEnabled,
      votePopupEnabled: config.votePopupEnabled,
      credits,
      buckets,
      myBucketBudgets,
      peerActiveLeases,
      reconciliation,
      pendingGrants,
      slotQueue,
      unreadChatCount,
      ...(activeLocalContextTokens !== undefined
        ? { activeLocalContextTokens }
        : {}),
      ...(activeLocalCacheHitRatio !== undefined
        ? { activeLocalCacheHitRatio }
        : {}),
      syncHealth,
      lsSchemaHealth: getGlobalLsSchemaHealth(),
      ...(Object.keys(burnRateByBucket).length > 0 ? { burnRateByBucket } : {}),
      bindingBucketId: finalBindingBucketId ?? bindingBucketId,
      geminiFallbackHint: finalGeminiFallbackHint,
      spikeAlert,
      swarmTreeRollups,
      configWarning: config.lastConfigSalvageWarning ?? null,
      unmonitoredAnalysis,
      recentViolations,
      nextAttestNonce,
      ...(typeof rosterRevision === "number" ? { rosterRevision } : {}),
      localIntegrityStatus,
      localIntegrityModifiedFiles,
      stateTamperDetected,
      ...(poolVerification ? { poolVerification } : {}),
      ...(usageChangeBreakdowns.length > 0 ? { usageChangeBreakdowns } : {}),
      ...(lastSelfBoostReceipt !== null ? { lastSelfBoostReceipt } : {}),
      ...(pendingRefreshJob !== null ? { pendingRefreshJob } : {}),
      activeSurface,
      ...(typeof usageThroughAtMs === "number" ? { usageThroughAtMs } : {}),
      ...(typeof confirmedPolicyRevision === "number" ? { confirmedPolicyRevision } : {}),
    };

    if (!current()) return this.getSnapshot();
    const saved = stateDb.withCurrentIdentity(identityGeneration, () => {
      const result = this.saveSnapshot(updatedSnapshot);
      this.writeActiveIdentityAtomic({
        localFingerprint: localIdentityFp,
        accountBlindId: result.activeAccountBlindId,
        mode: result.mode,
        detectedAtMs: nowMs,
        appStorageMtimeMs: combinedActiveMtimeMs,
      });
      return result;
    });
    if (!saved) return this.getSnapshot();

    if (shouldRefreshRosterAfterSave && !opts?.dryRunSync) {
      void this.getFamilyRoster().catch(() => {});
    }

    // Connect Hibernating WS only for long-lived host processes (`enableRealtimeWs: true`, `B-10`)
    if (
      this.opts.enableRealtimeWs &&
      mode === "authorized_family" &&
      !pendingSwitch &&
      !opts?.dryRunSync
    ) {
      void this.startRealtimeWs().catch(() => {});
    }

    return saved;
  }

  public async updateLocalPolicy(
    patch: PolicyUpdatePatch,
  ): Promise<QuotaStateSnapshot> {
    const config = this.loadOrCreateConfig();

    const nextEconomyEnabled =
      patch.economyAutopilotEnabled ??
      patch.autoDowngradeSwarmModel ??
      config.economyAutopilotEnabled;

    const nextEconomyModel =
      patch.economyTargetModel ??
      patch.fallbackModel ??
      config.economyTargetModel;

    const nextSwarmMinPpm =
      patch.swarmPreflightMinRemainingPpm ??
      (patch.longTaskGuardEnabled === false
        ? 0
        : patch.longTaskGuardEnabled === true &&
            config.swarmPreflightMinRemainingPpm === 0
          ? 200_000
          : config.swarmPreflightMinRemainingPpm);

    const nextTier3 =
      patch.experimentalLocalColdVaultSwap ??
      patch.switchTier3ExperimentalEnabled ??
      config.experimentalLocalColdVaultSwap;

    const nextLocale: UiLocale =
      patch.locale !== undefined
        ? UiLocaleSchema.parse(patch.locale)
        : config.locale;

    const isEnrolled = Boolean(config.familyId && config.hubApiBaseUrl);
    const nextKnownFamily =
      patch.knownFamilyAccountBlindIds ?? config.knownFamilyAccountBlindIds;
    const knownSet = new Set(nextKnownFamily.map((id) => id.toLowerCase()));
    const nextPersonal = (
      patch.personalAccountBlindIds ?? config.personalAccountBlindIds
    ).filter((id) => !knownSet.has(id.toLowerCase()));

    const updatedConfig: LocalConfig = LocalConfigSchema.parse({
      ...config,
      locale: nextLocale,
      zeroCreditBurnEnabled:
        patch.zeroCreditBurnEnabled ?? config.zeroCreditBurnEnabled,
      // v2.0 permanently disables automatic model downgrade
      economyAutopilotEnabled: false,
      economyTargetModel: nextEconomyModel,
      economyAutoActivateBelowPpm:
        patch.economyAutoActivateBelowPpm ?? config.economyAutoActivateBelowPpm,
      swarmPreflightMinRemainingPpm: nextSwarmMinPpm,
      composerHudEnabled:
        patch.composerHudEnabled ?? config.composerHudEnabled,
      composerLocalStatsEnabled:
        patch.composerLocalStatsEnabled ?? config.composerLocalStatsEnabled,
      composerCoexistCompact:
        patch.composerCoexistCompact ?? config.composerCoexistCompact,
      sidebarAccountSwitcherEnabled:
        patch.sidebarAccountSwitcherEnabled ??
        config.sidebarAccountSwitcherEnabled,
      votePopupEnabled:
        patch.votePopupEnabled ?? config.votePopupEnabled,
      experimentalLocalColdVaultSwap: nextTier3,
      personalAccountBlindIds: nextPersonal,
      knownFamilyAccountBlindIds: nextKnownFamily,
      proxyUrl: patch.proxyUrl !== undefined ? patch.proxyUrl : config.proxyUrl,
      // v0.5.0 L3: Disable member-side silent reportingPaused bypass in enrolled family mode
      reportingPaused: isEnrolled
        ? false
        : (patch.reportingPaused ?? config.reportingPaused),
      cnyRate: patch.cnyRate ?? config.cnyRate,
      ...(patch.quietHours !== undefined
        ? { quietHours: patch.quietHours }
        : config.quietHours
          ? { quietHours: config.quietHours }
          : {}),
      swarmTreeCostCapMicroUsd:
        patch.swarmTreeCostCapMicroUsd !== undefined
          ? patch.swarmTreeCostCapMicroUsd
          : config.swarmTreeCostCapMicroUsd,
      privacyBlurEnabled: patch.privacyBlurEnabled ?? config.privacyBlurEnabled,
      softWarn80Ppm: patch.softWarn80Ppm ?? config.softWarn80Ppm,
      sprintWarn95Ppm: patch.sprintWarn95Ppm ?? config.sprintWarn95Ppm,
      hardBlock100Ppm: patch.hardBlock100Ppm ?? config.hardBlock100Ppm,
      runawayLoopHardCapPpm:
        patch.runawayLoopHardCapPpm ?? config.runawayLoopHardCapPpm,
    });
    this.saveConfig(updatedConfig);

    const snap = await this.getSnapshot();
    return this.saveSnapshot({
      ...snap,
      locale: updatedConfig.locale,
      updatedAtMs: Date.now(),
      reportingPaused: updatedConfig.reportingPaused,
      ...(updatedConfig.quietHours
        ? { quietHours: updatedConfig.quietHours }
        : {}),
      zeroCreditBurnEnabled: updatedConfig.zeroCreditBurnEnabled,
      economyAutopilotEnabled: false,
      economyTargetModel: updatedConfig.economyTargetModel,
      economyAutoActivateBelowPpm: updatedConfig.economyAutoActivateBelowPpm,
      swarmPreflightMinRemainingPpm:
        updatedConfig.swarmPreflightMinRemainingPpm,
      composerHudEnabled: updatedConfig.composerHudEnabled,
      composerLocalStatsEnabled: updatedConfig.composerLocalStatsEnabled,
      composerCoexistCompact: updatedConfig.composerCoexistCompact,
      sidebarAccountSwitcherEnabled: updatedConfig.sidebarAccountSwitcherEnabled,
      votePopupEnabled: updatedConfig.votePopupEnabled,
      softWarn80Ppm: updatedConfig.softWarn80Ppm,
      sprintWarn95Ppm: updatedConfig.sprintWarn95Ppm,
      hardBlock100Ppm: updatedConfig.hardBlock100Ppm,
      runawayLoopHardCapPpm: updatedConfig.runawayLoopHardCapPpm,
    });
  }

  public async enrollFamilyHub(input: {
    endpointUrl: string;
    familyId: string;
    familyPasskey: string;
    enrollmentCode: string;
    deviceLabel?: string;
    dashboardUrl?: string;
    dryRun?: boolean;
  }): Promise<{ deviceId: string; enrolled: boolean }> {
    let config = this.loadOrCreateConfig();
    const familyId = input.familyId.trim().toLowerCase();
    const endpointUrl = input.endpointUrl.trim().replace(/\/+$/, "");
    const normalizedDashboardUrl = input.dashboardUrl?.trim().replace(/\/+$/, "") || undefined;
    const lanHttpOrigin = approvedLanOrigin(this.pluginDataDir, familyId, endpointUrl);
    if (lanHttpOrigin && normalizedDashboardUrl && normalizedDashboardUrl !== endpointUrl) {
      throw new Error("LAN dashboard origin mismatch");
    }
    const extra = Boolean(!input.dryRun && config.familyId && config.familyId !== familyId);
    const initialSession = await this.resolveStandaloneLsSession(this.getLsOptions(), undefined, {
      allowAutostartCliDaemon: !input.dryRun,
    });
    const fp = initialSession.standaloneKind
      ? initialSession.fingerprint
      : readAppStorageAccountInfoSync(this.getLsOptions()).localIdentityFingerprint;
    if (!input.dryRun && config.familyId === familyId && config.hubApiBaseUrl &&
        new URL(config.hubApiBaseUrl).origin !== new URL(endpointUrl).origin)
      throw Error("This family is already bound to another endpoint.");
    if (extra) {
      await this.refreshNow({identityOnly:true});
      config = this.loadOrCreateConfig();
      const identity = this.readSnapshotSync();
      if (!fp || fp !== identity.confirmedAccountFingerprint || identity.pendingSwitch || identity.mode !== "personal_bypass" ||
          !this.validLinks(config) || !config.familyLinks?.length || config.familyLinks.length >= 16 ||
          config.familyLinks.some(l => l.familyId === familyId || l.accounts.some(a => a.fingerprint === fp)))
        throw Error("请切换到未绑定的账号，再加入另一个家庭。Switch to an unbound account first.");
    }
    const deviceId = extra ? randomUUID() : config.deviceId;

    let derived = await deriveFamilyKeys(input.familyPasskey, familyId);
    const kp = await generateDeviceEd25519KeyPair();

    try {
      // v0.7.0 (P0-2): Auth-gated wrappedDataKeyBlob is returned directly by POST /api/v1/agent/enroll
      // instead of unauthenticated GET /api/v1/agent/enrollment-key!
      const enrollRes = await enrollDeviceWithFamilyHub({
        hubApiBaseUrl: endpointUrl,
        familyId,
        deviceId,
        enrollmentCode: input.enrollmentCode,
        publicKeySpkiB64: kp.publicKeySpkiB64,
        deviceLabel: input.deviceLabel,
        kE2ee: derived.kE2ee,
        dryRun: input.dryRun,
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.opts.allowLocalhostHttp,
        lanHttpDataDir: this.pluginDataDir,
        fetchImpl: this.opts.fetchImpl,
        proxyUrl: config.proxyUrl,
      });

      if (input.dryRun || !enrollRes.enrolled) {
        return { deviceId: config.deviceId, enrolled: false };
      }

      if (enrollRes.wrappedDataKeyBlob) {
        const stable = await unwrapSecretWithOwnerKey<{ familyKey: string }>(
          derived.kE2ee,
          enrollRes.wrappedDataKeyBlob,
          "family_data_key",
          familyId,
        );
        derived.zeroizeMasterKey();
        derived = await deriveFamilyKeys(stable.familyKey, familyId);
      }

      if (extra) {
        const latest = this.loadOrCreateConfig();
        const latestSession = await this.resolveLiveIdentitySession(this.getLsOptions());
        const latestFp = latestSession.standaloneKind
          ? latestSession.fingerprint
          : readAppStorageAccountInfoSync(this.getLsOptions()).localIdentityFingerprint;
        if (latest.deviceId !== config.deviceId || !this.validLinks(latest) || fp !== latestFp)
          throw Error("Account changed during enrollment");
        const next: FamilyLink = {familyId,deviceId,hubApiBaseUrl:endpointUrl,
          dashboardBaseUrl: lanHttpOrigin ?? normalizedDashboardUrl ?? null,accounts:[]};
        config = this.selectLink({...latest,familyLinks:[...(latest.familyLinks ?? []),next]},next);
        this.stopRealtimeWs();
        this.knownPolicyRevision = 0;
      }
      const enrolledAtMs = Date.now();
      // Seal K_master & Ed25519 private key inside OS Vault (Passkey NEVER saved in plaintext!)
      this.vault.saveFamilyVault(familyId, {
        kMasterRaw: derived.kMasterRaw,
        ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
        createdAtMs: enrolledAtMs,
      });
      // Immediately seal any legacy unsigned files & persist DPAPI-derived local K_seal from enrollment onward
      try {
        const nextSealKey = this.installationSeal(config, derived.kMasterRaw);
        // First enrollment replaces the local-only key. Never re-sign an invalid
        // snapshot or clear existing tamper history during this transition.
        const localKey = !config.familyId
          ? readLocalSealKeySync(this.pluginDataDir)
          : null;
        if (localKey && !localKey.equals(nextSealKey) && fs.existsSync(this.snapshotPath)) {
          const local = this.readSnapshotSync();
          if (local.sealMac && verifyStateSealMac(
            localKey, "quota-state", extractQuotaStateSecurityFields(local), local.sealMac,
          )) {
            this.saveSnapshot(local, nextSealKey);
          }
        }
        if (localKey && !localKey.equals(nextSealKey)) {
          const hb = readHookHeartbeatSync(this.pluginDataDir);
          if (hb?.sealMac && verifyStateSealMac(localKey, "hook-heartbeat", extractHookHeartbeatSecurityFields(hb), hb.sealMac)) {
            const sealMac = computeStateSealMac(nextSealKey, "hook-heartbeat", extractHookHeartbeatSecurityFields(hb));
            atomicWriteFileSync(path.join(this.pluginDataDir, HOOK_HEARTBEAT_FILENAME), JSON.stringify({ ...hb, sealMac }));
          }
          const active = this.readActiveIdentitySnapshot();
          if (active?.sealMac && verifyStateSealMac(localKey, "active-identity", extractActiveIdentitySecurityFields(active), active.sealMac)) {
            const sealMac = computeStateSealMac(nextSealKey, "active-identity", extractActiveIdentitySecurityFields(active));
            atomicWriteFileSync(this.activeIdentityPath, JSON.stringify({ ...active, sealMac }));
          }
        }
        if (!localKey) sealUnsignedLegacyStateFilesSync(this.pluginDataDir, nextSealKey);
        writeLocalSealKeySync(this.pluginDataDir, nextSealKey);
      } catch {
        // Non-fatal
      }
      this.invalidateCryptoCache();

      this.saveConfig({
        ...config,
        familyId,
        hubApiBaseUrl: endpointUrl,
        dashboardBaseUrl: lanHttpOrigin ?? normalizedDashboardUrl ?? config.dashboardBaseUrl,
        lastConfigSalvageWarning: null,
      });

      await this.refreshNow({ enrollmentAtMs: enrolledAtMs });
      return { deviceId: config.deviceId, enrolled: true };
    } finally {
      derived.zeroizeMasterKey();
      kp.zeroizePrivateKey();
    }
  }

  public async checkSwitchSafety(opts?: {
    targetMode?: SwitchTargetMode;
    refreshHubLeases?: boolean;
    needConcurrentDualOpen?: boolean;
    locale?: UiLocale;
  }): Promise<SwitchSafetyCheckResult> {
    const config = this.loadOrCreateConfig();
    const lsOpts = this.getLsOptions();
    if (opts?.refreshHubLeases) {
      await this.refreshNow().catch(() => {});
    }
    const conn = await discoverLocalLanguageServer(lsOpts);
    const snap = await this.getSnapshot();
    const locale: UiLocale = opts?.locale ?? snap.locale ?? config.locale ?? "zh-CN";
    return checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: snap.peerActiveLeases,
      targetMode: opts?.targetMode ?? "family",
      storageUnverified: snap.storageUnverified ?? false,
      needConcurrentDualOpen: opts?.needConcurrentDualOpen,
      locale,
    });
  }

  public async requestQuotaOverride(input: {
    bucketId: string;
    selfBoost?: boolean;
    extraPpm: number;
    reason?: string;
    dryRun?: boolean;
    locale?: UiLocale;
  }): Promise<RequestQuotaOverrideResult> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const isEn = (input.locale ?? snap.locale ?? config.locale ?? "zh-CN") === "en";
    const cryptoMat = await this.loadCryptoMaterial(config, snap);

    if (
      !cryptoMat.syncCtx ||
      !snap.activeAccountBlindId ||
      snap.mode === "local_only" ||
      snap.mode === "personal_bypass"
    ) {
      return {
        requested: false,
        boostStatus: "unavailable",
        usableNow: false,
        message: isEn
          ? "Currently in Air-Gapped Local Mode or Personal Non-Family Bypass; no family pool override is needed."
          : "当前处于纯本地离线模式或个人非家庭号直通态，无需申请家庭池提额。",
      };
    }

    const nowMs = Date.now();
    const effectiveNowMs = nowMs + config.clockOffsetMs;
    const targetBucket = snap.buckets.find(
      (b) => b.bucketId === input.bucketId,
    );
    const targetBudget = snap.myBucketBudgets.find(
      (b) => b.bucketId === input.bucketId,
    );
    // V12 fix: weekly fallback reset duration MUST be 7d, not 5h!
    const isWeeklyBucket = /-(weekly|7d)$/i.test(input.bucketId);
    const fallbackResetMs = isWeeklyBucket ? 7 * 86_400_000 : 5 * 3_600_000;
    const windowResetAtMs =
      targetBudget?.windowResetAtMs ??
      targetBucket?.resetAtMs ??
      nowMs + fallbackResetMs;

    const currentEffectiveCeiling = targetBudget
      ? resolveMemberEffectiveCeilingPpm(targetBudget, effectiveNowMs)
      : 0;
    if (
      input.selfBoost &&
      (snap.mode !== "authorized_family" ||
        !/^(gemini|3p|argon)-5h$/.test(input.bucketId) ||
        !targetBudget ||
        targetBudget.windowResetAtMs <= effectiveNowMs ||
        targetBudget.poolOfficialRemainingPpm === null ||
        targetBudget.allocatedPpm <= 0 ||
        currentEffectiveCeiling >= 500_000)
    ) {
      return {
        requested: false,
        boostStatus: "unavailable",
        usableNow: false,
        boostConsumed: false,
        message: isEn
          ? "5h boost unavailable for this window."
          : "本窗口无法再次破限，请刷新配额。",
      };
    }
    const grantId = randomUUID();
    let res: { requested: boolean; grantId: string; receipt?: SelfBoostReceipt | null };
    try {
      res = await sendQuotaOverrideRequest({
        ctx: cryptoMat.syncCtx,
        grantId,
        accountBlindId: snap.activeAccountBlindId,
        bucketId: input.bucketId,
        windowResetAtMs,
        requestedExtraPpm: input.selfBoost ? 500_000 : input.extraPpm,
        selfBoost: input.selfBoost,
        reason: input.reason,
        dryRun: input.dryRun,
      });
    } catch (err) {
      if (
        input.selfBoost &&
        err instanceof SyncHttpError &&
        err.statusCode === 409 &&
        err.errorCode === "sample_stale"
      ) {
        return {
          requested: false,
          boostStatus: "sample_stale",
          usableNow: false,
          sampleStale: true,
          boostConsumed: false,
          ...(err.sampleAgeMs !== null ? { sampleAgeMs: err.sampleAgeMs } : {}),
          message: isEn
            ? "Official quota sample for this pool is stale (>15m). Refresh quota first; your one-shot 5h boost was NOT used."
            : "本池官方余额样本过旧，需先刷新余额；本轮一键提额机会尚未使用。",
        };
      }
      throw err;
    }

    if (input.selfBoost && res.requested) {
      const serverReceipt = res.receipt ?? null;
      const expectedResetAtMs = serverReceipt?.windowResetAtMs ?? windowResetAtMs;
      const refreshed = await this.refreshNow();
      const refreshedClockNow = Date.now() + this.loadOrCreateConfig().clockOffsetMs;
      const matchedBudget =
        refreshed.activeAccountBlindId === snap.activeAccountBlindId
          ? refreshed.myBucketBudgets.find(
              (b) =>
                b.bucketId === input.bucketId &&
                isSameResetWindowMs(b.windowResetAtMs, expectedResetAtMs),
            )
          : undefined;
      const refreshedCeiling = matchedBudget
        ? resolveMemberEffectiveCeilingPpm(matchedBudget, refreshedClockNow)
        : 0;
      const applied = Boolean(matchedBudget && refreshedCeiling >= 500_000);

      // Cross-check paired weekly bucket & official pool locally in addition to server receipt
      const pairedWeeklyBucketId =
        serverReceipt?.pairedWeeklyBucketId ??
        input.bucketId.replace(/-5h$/i, "-weekly");
      const pairedWeeklyBudget = refreshed.myBucketBudgets.find(
        (b) => b.bucketId === pairedWeeklyBucketId,
      );
      const pairedWeeklyCeilingPpm =
        serverReceipt?.pairedWeeklyCeilingPpm ??
        (pairedWeeklyBudget
          ? resolveMemberEffectiveCeilingPpm(pairedWeeklyBudget, refreshedClockNow)
          : null);
      const pairedWeeklyUsedPpm =
        serverReceipt?.pairedWeeklyUsedPpm ??
        pairedWeeklyBudget?.myUsedPpm ??
        null;
      const weeklyExhaustedLocal = Boolean(
        pairedWeeklyCeilingPpm !== null &&
          pairedWeeklyUsedPpm !== null &&
          pairedWeeklyUsedPpm >= pairedWeeklyCeilingPpm,
      );
      const refreshedOfficialBucket = refreshed.buckets.find(
        (b) => b.bucketId === input.bucketId,
      );
      const poolExhaustedLocal = Boolean(
        refreshed.zeroCreditBurnEnabled &&
          (refreshed.promptCreditsUnexpectedDrop ||
            (refreshedOfficialBucket && refreshedOfficialBucket.remainingPpm <= 10_000) ||
            (matchedBudget?.poolOfficialRemainingPpm !== null &&
              matchedBudget?.poolOfficialRemainingPpm !== undefined &&
              matchedBudget.poolOfficialRemainingPpm <= 10_000)),
      );
      const restrictedLocal = refreshed.mode === "restricted_family";

      let blockingReason: SelfBoostBlockingReason =
        serverReceipt?.blockingReason && serverReceipt.blockingReason !== "none"
          ? serverReceipt.blockingReason
          : restrictedLocal
            ? "restricted"
            : poolExhaustedLocal
              ? "pool_exhausted"
              : weeklyExhaustedLocal
                ? "weekly_exhausted"
                : "none";

      const usableNow =
        applied &&
        blockingReason === "none" &&
        (serverReceipt ? serverReceipt.usableNow : true);

      let persistedReceipt: SelfBoostReceipt | null = null;
      if (applied) {
        persistedReceipt = SelfBoostReceiptSchema.parse({
          ok: true,
          grantId: serverReceipt?.grantId ?? res.grantId,
          selfBoosted: true,
          accountBlindId: snap.activeAccountBlindId,
          bucketId: input.bucketId,
          windowResetAtMs: matchedBudget?.windowResetAtMs ?? expectedResetAtMs,
          previousCeilingPpm:
            serverReceipt?.previousCeilingPpm ?? currentEffectiveCeiling,
          effectiveCeilingPpm: Math.max(
            500_000,
            serverReceipt?.effectiveCeilingPpm ?? refreshedCeiling,
          ),
          approvedExtraPpm:
            serverReceipt?.approvedExtraPpm ??
            matchedBudget?.approvedExtraPpm ??
            Math.max(0, 500_000 - currentEffectiveCeiling),
          usableNow,
          blockingReason,
          pairedWeeklyBucketId: pairedWeeklyBucketId ?? null,
          pairedWeeklyUsedPpm,
          pairedWeeklyCeilingPpm,
          ...(serverReceipt?.serverTimeMs !== undefined
            ? { serverTimeMs: serverReceipt.serverTimeMs }
            : {}),
        });
        this.saveSnapshot({
          ...refreshed,
          lastSelfBoostReceipt: persistedReceipt,
        });
      }

      if (!applied) {
        return {
          requested: false,
          grantId: res.grantId,
          boostStatus: "pending_readback",
          usableNow: false,
          blockingReason,
          boostConsumed: true,
          receipt: serverReceipt,
          message: isEn
            ? "Server accepted the 5h boost; waiting for local readback confirmation."
            : "服务端已接受提额，正在等待本地回读确认。",
        };
      }
      if (blockingReason === "weekly_exhausted") {
        return {
          requested: true,
          grantId: persistedReceipt!.grantId,
          boostStatus: "weekly_exhausted",
          usableNow: false,
          blockingReason: "weekly_exhausted",
          boostConsumed: true,
          receipt: persistedReceipt,
          message: isEn
            ? "5h limit raised to 50%, but your weekly personal quota is also exhausted. Request a weekly increase first."
            : "5小时上限已提升到 50%，但本周个人额度也已用完，需先申请周提额。",
        };
      }
      if (blockingReason === "pool_exhausted") {
        return {
          requested: true,
          grantId: persistedReceipt!.grantId,
          boostStatus: "pool_exhausted",
          usableNow: false,
          blockingReason: "pool_exhausted",
          boostConsumed: true,
          receipt: persistedReceipt,
          message: isEn
            ? "5h limit raised to 50%, but the shared pool official balance is exhausted."
            : "5小时上限已提升到 50%，但当前共享池官方余额已耗尽，暂不可继续使用。",
        };
      }
      if (blockingReason === "restricted") {
        return {
          requested: true,
          grantId: persistedReceipt!.grantId,
          boostStatus: "restricted",
          usableNow: false,
          blockingReason: "restricted",
          boostConsumed: true,
          receipt: persistedReceipt,
          message: isEn
            ? "5h limit raised to 50%, but this account is currently restricted."
            : "5小时上限已提升到 50%，但当前账号处于受限状态。",
        };
      }
      return {
        requested: true,
        grantId: persistedReceipt!.grantId,
        boostStatus: "usable_now",
        usableNow: true,
        blockingReason: "none",
        boostConsumed: true,
        receipt: persistedReceipt,
        message: isEn
          ? "5h limit raised to 50%. You can continue using this pool now."
          : "5小时上限已提升到 50%，现在可以继续使用。",
      };
    }
    return {
      requested: res.requested,
      grantId: res.grantId,
      message: res.requested
        ? isEn
          ? "Submitted E2EE temporary quota override request. Once >50% of authorized family members approve, limits unlock immediately."
          : "已通过 E2EE 加密提交本周期临时提额申请，超过半数有权限的家庭成员同意后将立即开放限额。"
        : isEn
          ? "Generated Dry-Run override packet preview (0 bytes sent over network)."
          : "已生成 Dry-Run 提额报文预览（未发送至网络）。",
    };
  }

  /**
   * Produces a strictly redacted, zero-PII `"核对这次变化"` ("Explain this change") summary
   * breaking down newly scanned steps, late backfill, pricing/valuation updates, and ceiling changes.
   */
  public async explainUsageChange(
    bucketId?: string | null,
    locale?: UiLocale,
  ): Promise<UsageChangeExplanation> {
    const snap = await this.getSnapshot();
    const loc: UiLocale = locale ?? snap.locale ?? "zh-CN";
    const allBreakdowns = [...(snap.usageChangeBreakdowns ?? [])];
    const targetId =
      (typeof bucketId === "string" && bucketId.trim().length > 0
        ? bucketId.trim()
        : null) ??
      snap.bindingBucketId ??
      allBreakdowns[0]?.bucketId ??
      null;
    const breakdown =
      (targetId ? allBreakdowns.find((b) => b.bucketId === targetId) : null) ??
      allBreakdowns[0] ??
      null;

    if (!breakdown) {
      return {
        ok: true,
        bucketId: targetId,
        breakdown: null,
        allBreakdowns,
        factors: [],
        summaryZh: "本窗口暂未检测到额度变化明细。",
        summaryEn: "No usage change breakdown recorded for this window yet.",
      };
    }

    const fmtPct = (ppm: number) => `${ppm >= 0 ? "+" : ""}${(ppm / 10_000).toFixed(1)}%`;
    const factors: UsageChangeExplanationFactor[] = [];
    if (breakdown.newScannedStepsPpm !== 0) {
      factors.push({
        kind: "new_steps",
        deltaPpm: breakdown.newScannedStepsPpm,
        labelZh: `本地新扫描步骤：${fmtPct(breakdown.newScannedStepsPpm)}`,
        labelEn: `Newly scanned local steps: ${fmtPct(breakdown.newScannedStepsPpm)}`,
      });
    }
    if (breakdown.lateBackfillPpm !== 0) {
      factors.push({
        kind: "late_backfill",
        deltaPpm: breakdown.lateBackfillPpm,
        labelZh: `延迟补传 / 历史回填：${fmtPct(breakdown.lateBackfillPpm)}`,
        labelEn: `Late sync / historical backfill: ${fmtPct(breakdown.lateBackfillPpm)}`,
      });
    }
    if (breakdown.pricingOrValuationDeltaPpm !== 0) {
      factors.push({
        kind: "pricing_revaluation",
        deltaPpm: breakdown.pricingOrValuationDeltaPpm,
        labelZh: `价格表或估算基准重算：${fmtPct(breakdown.pricingOrValuationDeltaPpm)}`,
        labelEn: `Pricing catalog / valuation recalculation: ${fmtPct(breakdown.pricingOrValuationDeltaPpm)}`,
      });
    }
    if (breakdown.ceilingChangeDeltaPpm !== 0) {
      factors.push({
        kind: "ceiling_change",
        deltaPpm: breakdown.ceilingChangeDeltaPpm,
        labelZh: `本轮上限变动（弹性/策略/提额）：${fmtPct(breakdown.ceilingChangeDeltaPpm)}`,
        labelEn: `Effective ceiling change (elastic/policy/boost): ${fmtPct(breakdown.ceilingChangeDeltaPpm)}`,
      });
    }

    const summaryZh =
      factors.length > 0
        ? factors.map((f) => f.labelZh).join("；")
        : "本窗口额度与上限均保持稳定，暂无显著变化。";
    const summaryEn =
      factors.length > 0
        ? factors.map((f) => f.labelEn).join("; ")
        : "Usage and ceiling are stable for this window with no notable delta.";
    void loc;

    return {
      ok: true,
      bucketId: breakdown.bucketId,
      breakdown,
      allBreakdowns,
      factors,
      summaryZh,
      summaryEn,
    };
  }

  /**
   * Executes one durable remote-refresh job lifecycle on Node & CF deployments (`Section 6 #6`):
   * 1) Claims queued job via `POST /api/v1/agent/refresh-jobs/claim`;
   * 2) Verifies active account matches bound family account (else fails with `account_switched`);
   * 3) Performs fresh official LS quota probe + hub sync;
   * 4) Verifies `sampleObservedAtMs >= job.requestedAtMs` and matching account, then calls `finish`.
   */
  public async executeDeviceRefreshJob(opts?: {
    jobId?: string;
    nowMs?: number;
  }): Promise<ExecuteDeviceRefreshJobResult> {
    const config = this.loadOrCreateConfig();
    if (!config.familyId || !config.hubApiBaseUrl) {
      return { ok: false, claimed: false, status: "not_enrolled" };
    }
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx) {
      return { ok: false, claimed: false, status: "not_enrolled" };
    }

    const identitySnap = await this.refreshNow({ identityOnly: true });
    let claimRes;
    try {
      claimRes = await claimDeviceRefreshJob({
        ctx: cryptoMat.syncCtx,
        activeAccountBlindId: identitySnap.activeAccountBlindId,
        jobId: opts?.jobId,
        nowMs: opts?.nowMs,
      });
    } catch (err) {
      if (err instanceof SyncHttpError && err.permanentAuthRevoked) {
        return {
          ok: false,
          claimed: false,
          status: "failed",
          failureReason: "device_revoked",
        };
      }
      throw err;
    }

    if (!claimRes.ok && !claimRes.job) {
      return { ok: false, claimed: false, status: "unsupported" };
    }
    if (!claimRes.job) {
      return { ok: true, claimed: false, status: "no_job" };
    }

    const job = claimRes.job;
    const finishWithFailure = async (
      failureReason: DeviceRefreshFailureReason,
      accountBlindId: string | null,
      sampleObservedAtMs: number | null = null,
    ): Promise<ExecuteDeviceRefreshJobResult> => {
      try {
        const res = await finishDeviceRefreshJob({
          ctx: cryptoMat.syncCtx!,
          jobId: job.jobId,
          claimId: job.claimId,
          outcome: "failed",
          activeAccountBlindId: accountBlindId,
          sampleObservedAtMs,
          failureReason,
        });
        return {
          ok: false,
          claimed: true,
          status: res.status === "expired" ? "expired" : "failed",
          jobId: job.jobId,
          claimId: job.claimId,
          failureReason,
          sampleObservedAtMs,
        };
      } catch {
        return {
          ok: false,
          claimed: true,
          status: "failed",
          jobId: job.jobId,
          claimId: job.claimId,
          failureReason,
          sampleObservedAtMs,
        };
      }
    };

    if (
      identitySnap.syncHealth?.authRevoked ||
      identitySnap.identityError === "auth_revoked"
    ) {
      return finishWithFailure("device_revoked", identitySnap.activeAccountBlindId);
    }
    if (identitySnap.identityError === "ls_unavailable") {
      return finishWithFailure("ls_unavailable", identitySnap.activeAccountBlindId);
    }
    if (
      identitySnap.pendingSwitch ||
      !identitySnap.activeAccountBlindId ||
      (identitySnap.mode !== "authorized_family" &&
        identitySnap.mode !== "restricted_family")
    ) {
      return finishWithFailure("account_switched", identitySnap.activeAccountBlindId);
    }

    const probeStartedAtMs = Date.now();
    const refreshed = await this.refreshNow({ leaseAction: { op: "none" } });

    if (refreshed.syncHealth?.authRevoked) {
      return finishWithFailure("device_revoked", refreshed.activeAccountBlindId);
    }
    if (
      refreshed.pendingSwitch ||
      refreshed.activeAccountBlindId !== identitySnap.activeAccountBlindId ||
      (refreshed.mode !== "authorized_family" &&
        refreshed.mode !== "restricted_family")
    ) {
      return finishWithFailure("account_switched", refreshed.activeAccountBlindId);
    }
    if (refreshed.quotaError === "ls_unavailable") {
      return finishWithFailure("ls_unavailable", refreshed.activeAccountBlindId);
    }
    if (refreshed.quotaError === "quota_unavailable" || refreshed.buckets.length === 0) {
      return finishWithFailure("quota_unavailable", refreshed.activeAccountBlindId);
    }

    const sampleObservedAtMs = refreshed.quotaUpdatedAtMs ?? 0;
    if (sampleObservedAtMs < job.requestedAtMs) {
      return finishWithFailure(
        "stale_sample",
        refreshed.activeAccountBlindId,
        sampleObservedAtMs,
      );
    }

    const syncedAtMs = refreshed.syncHealth?.lastSuccessAtMs ?? null;
    if (!syncedAtMs || syncedAtMs < probeStartedAtMs) {
      return finishWithFailure(
        "sync_failed",
        refreshed.activeAccountBlindId,
        sampleObservedAtMs,
      );
    }

    const finishRes = await finishDeviceRefreshJob({
      ctx: cryptoMat.syncCtx,
      jobId: job.jobId,
      claimId: job.claimId,
      outcome: "completed",
      activeAccountBlindId: refreshed.activeAccountBlindId,
      sampleObservedAtMs,
      syncedAtMs,
    });
    return {
      ok: finishRes.ok && finishRes.accepted && finishRes.status === "completed",
      claimed: true,
      status:
        finishRes.status === "completed" ||
        finishRes.status === "failed" ||
        finishRes.status === "expired"
          ? finishRes.status
          : "failed",
      jobId: job.jobId,
      claimId: job.claimId,
      sampleObservedAtMs,
      syncedAtMs,
    };
  }

  public getLocalSessionTelemetry(conversationId?: string | null): LocalSessionTelemetrySnapshot | null {
    if (this.loadOrCreateConfig().composerLocalStatsEnabled === false) return null;
    const fresh = collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: this.opts.userHomeDir,
      env: this.opts.env,
    });
    if (fresh) {
      saveLocalSessionTelemetry(this.pluginDataDir, fresh);
      return fresh;
    }
    return readLocalSessionTelemetry(this.pluginDataDir);
  }

  public getSwarmTreeRollups(limit = 20): SwarmTreeBillingSummary[] {
    return this.getStateDb().querySwarmTreeRollups(limit);
  }

  public async setReportingPaused(paused: boolean): Promise<QuotaStateSnapshot> {
    const config = this.loadOrCreateConfig();
    const isEnrolled = Boolean(config.familyId && config.hubApiBaseUrl);
    // v0.5.0 L3: Enrolled family members cannot silently disable family reporting
    return this.updateLocalPolicy({ reportingPaused: isEnrolled ? false : paused });
  }

  /**
   * Fetches the live family roster (`GET /api/v1/agent/roster`), decrypts E2EE member profiles
   * (v2 `{ nickname, emailMasked, permissions, tags }` with v1 fallback), syncs `knownFamilyAccountBlindIds`
   * (strictly overriding any `personalAccountBlindIds` entries!), and caches reconciliation/violation alerts.
   */
  public async getFamilyRoster(): Promise<DecryptedFamilyRoster | null> {
    let config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || !config.familyId || !snap.activeAccountBlindId || snap.mode !== "authorized_family") {
      return null;
    }

    const roster = await fetchAgentRoster({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId,
    });
    const members = await this.decryptRosterMembers(roster, cryptoMat.kE2ee);
    const rosterBlindIds = members.map(m => m.accountBlindId.toLowerCase());
    const latest = await this.getSnapshot();
    if (!cryptoMat.syncCtx.isCurrent?.() || roster.familyId !== config.familyId ||
        latest.identityGeneration !== snap.identityGeneration) return null;
    config = this.loadOrCreateConfig();
    const nextKnown = Array.from(new Set(rosterBlindIds)).slice(0, 16);
    const knownSet = new Set(nextKnown);
    this.saveConfig({...config, knownFamilyAccountBlindIds: nextKnown,
      personalAccountBlindIds: config.personalAccountBlindIds.filter(id => !knownSet.has(id.toLowerCase()))});
    this.saveSnapshot({...latest, reconciliation: roster.reconciliation,
      unmonitoredAnalysis: roster.unmonitoredAnalysis, recentViolations: roster.recentViolations,
      rosterRevision: roster.policyRevision});
    return {...roster, members};
  }

  // The inactive binding may only sign a roster GET. Never substitute it in the
  // reporting context or publish its leases, limits, chat or reconciliation into the active snapshot.
  public async getReadOnlyFamilies(): Promise<{
    familyId: string;
    members: DecryptedRosterMember[];
    poolQuotas?: Array<{
      bucketId: string;
      windowResetAtMs: number;
      officialUsedPct: number;
      officialRemainingPct: number;
      reportedTotalUsedPct: number;
      unattributedGapPct: number;
      status: string;
    }>;
    unavailable: boolean;
  }[]> {
    const config = this.loadOrCreateConfig();
    const snapshot = this.readSnapshotSync();
    const fp = snapshot.confirmedAccountFingerprint;
    const key = readLocalSealKeySync(this.pluginDataDir);
    if (!config.familyLinks?.length || !fp || snapshot.pendingSwitch || snapshot.mode === "signed_out" ||
        !key || !snapshot.sealMac || !verifyStateSealMac(key,"quota-state",extractQuotaStateSecurityFields(snapshot),snapshot.sealMac) ||
        !this.validLinks(config)) return [];
    const liveSession = await this.resolveLiveIdentitySession(this.getLsOptions());
    const current = () => this.getStateDb().identityIsCurrent(snapshot.identityGeneration ?? 0) &&
      (liveSession.standaloneKind
        ? liveSession.fingerprint
        : readAppStorageAccountInfoSync(this.getLsOptions()).localIdentityFingerprint) === fp &&
      this.loadOrCreateConfig().deviceId === config.deviceId;
    if (!current()) return [];
    const links = config.familyLinks.filter(l =>
      (snapshot.mode === "personal_bypass" || l.familyId !== config.familyId) && l.accounts.some(a => a.authorized));
    const results = await Promise.all(links.map(async link => {
      const familyId = link.familyId;
      const accountBlindId = link.accounts.find(a => a.authorized)!.blind;
      try {
        const secrets = this.vault.loadFamilyVault(familyId);
        if (!secrets) throw Error("Missing vault");
        try {
          const keys = await deriveSubkeysFromMasterKey(secrets.kMasterRaw, familyId);
          try {
            const ed25519PrivateKey = await importEd25519PrivateKeyFromPkcs8(secrets.ed25519PrivateKeyPkcs8);
            const roster = await fetchAgentRoster({accountBlindId,ctx:{
              familyId,deviceId:link.deviceId,hubApiBaseUrl:link.hubApiBaseUrl,
              lanHttpDataDir: this.pluginDataDir,
              ed25519PrivateKey,kE2ee:keys.kE2ee,isCurrent:current,fetchImpl:this.opts.fetchImpl,
              auditFilePath:this.auditFilePath,allowLocalhostHttp:this.opts.allowLocalhostHttp,proxyUrl:config.proxyUrl,
            }});
            if (roster.familyId !== familyId || !roster.members.some(m =>
                m.accountBlindId === accountBlindId && m.accessPolicy === "authorized")) throw Error("No seat");
            const resetByBucket = new Map<string, number>();
            for (const m of roster.members) {
              for (const w of m.usageWindows ?? []) {
                const prev = resetByBucket.get(w.bucketId) ?? 0;
                if (w.windowResetAtMs > prev) resetByBucket.set(w.bucketId, w.windowResetAtMs);
              }
            }
            const poolQuotas = (roster.reconciliation ?? [])
              .filter((r) => !isFlowBucket(r.bucketId))
              .map((r) => {
                const usedPct = Math.min(100, Math.max(0, Number(r.officialUsedPct) || 0));
                return {
                  bucketId: r.bucketId,
                  windowResetAtMs: resetByBucket.get(r.bucketId) ?? 0,
                  officialUsedPct: usedPct,
                  officialRemainingPct: Math.round((100 - usedPct) * 10) / 10,
                  reportedTotalUsedPct: Math.min(100, Math.max(0, Number(r.reportedTotalUsedPct) || 0)),
                  unattributedGapPct: Math.min(100, Math.max(0, Number(r.unattributedGapPct) || 0)),
                  status: String(r.status || "reconciled"),
                };
              });
            return {familyId,members:await this.decryptRosterMembers(roster,keys.kE2ee),poolQuotas,unavailable:false};
          } finally { keys.zeroizeMasterKey(); }
        } finally { secrets.kMasterRaw.fill(0); secrets.ed25519PrivateKeyPkcs8.fill(0); }
      } catch { return {familyId,members:[],poolQuotas:[],unavailable:true}; }
    }));
    const latest = this.loadOrCreateConfig();
    return current() && this.validLinks(latest) && JSON.stringify(latest.familyLinks) === JSON.stringify(config.familyLinks)
      ? results : [];
  }

  private async decryptRosterMembers(roster: Awaited<ReturnType<typeof fetchAgentRoster>>, kE2ee: webcrypto.CryptoKey | null) {
    const members: DecryptedRosterMember[] = [];

    for (const m of roster.members) {
      const normBlind = m.accountBlindId.toLowerCase();
      const fallbackNickname = `成员 ${normBlind.slice(0, 6)}`;
      let rawProfile: unknown = null;
      if (kE2ee && m.e2eeProfileBlob) {
        try {
          rawProfile = await decryptE2eeBlob<unknown>(
            kE2ee,
            m.e2eeProfileBlob,
            {
              familyId: roster.familyId,
              recordType: "member_profile",
              accountBlindId: normBlind,
            },
          );
        } catch {
          rawProfile = null;
        }
      }
      const profile = parseMemberProfileCompat(
        rawProfile,
        fallbackNickname,
        m.accessPolicy,
      );
      members.push({
        ...m,
        profile,
        nickname: profile.nickname,
        emailMasked: profile.emailMasked,
        permissions: profile.permissions,
        tags: profile.tags,
      });
    }

    return members;
  }

  /**
   * Reports a policy violation or anti-tamper event (`POST /api/v1/agent/violation`).
   * Applies identically to restricted admins and restricted members (Option A fairness).
   */
  public async reportPolicyViolation(input: {
    violationKind: PolicyViolationKind;
    bucketId?: string;
    detailCode?: string;
    accountBlindId?: string;
  }): Promise<AgentViolationReportResponse | null> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || !config.familyId) {
      return null;
    }
    const targetBlindId =
      input.accountBlindId ??
      snap.activeAccountBlindId ??
      this.readActiveIdentitySnapshot()?.accountBlindId ??
      config.knownFamilyAccountBlindIds[0] ??
      null;
    if (!targetBlindId || !HEX64_RE.test(targetBlindId)) {
      return null;
    }
    return sendAgentViolationReport({
      ctx: cryptoMat.syncCtx,
      accountBlindId: targetBlindId,
      violationKind: input.violationKind,
      ...(input.bucketId ? { bucketId: input.bucketId } : {}),
      ...(input.detailCode ? { detailCode: input.detailCode } : {}),
    });
  }

  /**
   * Runs local build integrity verification (`verifyPluginIntegrity`) and updates the cached snapshot.
   */
  public async verifyLocalIntegrity(): Promise<PluginIntegrityResult | null> {
    const rootDir = this.resolvePluginRootDir();
    if (!rootDir) {
      return null;
    }
    const res = await verifyPluginIntegrity(rootDir);
    // Checking binaries must never bless a modified quota snapshot.
    const snap = this.readStoredSnapshot();
    const key = readLocalSealKeySync(this.pluginDataDir);
    if (snap && key && verifyStateSealMac(key, "quota-state", extractQuotaStateSecurityFields(snap), snap.sealMac)) {
      this.saveSnapshot({
        ...snap, localIntegrityStatus: res.status,
        localIntegrityModifiedFiles: [...res.modifiedFiles, ...res.missingFiles],
      }, key);
    }
    return res;
  }

  private currentSealsValid(config: LocalConfig, snap: QuotaStateSnapshot | null, key: Buffer): boolean {
    if (!snap) return false;
    const active = this.readActiveIdentitySnapshot();
    return Boolean(readLocalSealKeySync(this.pluginDataDir)?.equals(key) &&
      verifyStateSealMac(key, "config", extractConfigSecurityFields(config), config.sealMac) &&
      verifyStateSealMac(key, "quota-state", extractQuotaStateSecurityFields(snap), snap.sealMac) &&
      (active ? verifyStateSealMac(key, "active-identity", extractActiveIdentitySecurityFields(active), active.sealMac)
              : !fs.existsSync(this.activeIdentityPath) && !snap.confirmedAccountFingerprint));
  }

  /**
   * Verifies current `config.json`, `quota-state.json`, and plugin build integrity; if all re-verify cleanly,
   * clears local `tamper-state.json` and resets `stateTamperDetected` to `false` (non-sticky recovery, `P0-8`).
   */
  public async clearRecoveredTamperState(): Promise<{
    cleared: boolean;
    stateTamperDetected: boolean;
  }> {
    const rootDir = this.resolvePluginRootDir();
    const buildCheck = rootDir
      ? await verifyPluginIntegrity(rootDir).catch(() => null)
      : null;

    const initialConfig = this.loadOrCreateConfig();
    const cryptoMat = await this.loadCryptoMaterial(initialConfig);
    const config = this.loadOrCreateConfig();
    if (initialConfig.familyId !== config.familyId || initialConfig.deviceId !== config.deviceId)
      return { cleared:false, stateTamperDetected:true };
    const snap = this.readStoredSnapshot();
    if (!snap) return { cleared:false, stateTamperDetected:true };
    const enrolled = Boolean(config.familyId && config.hubApiBaseUrl);
    const configOk =
      (!enrolled && !config.sealMac) ||
      verifyStateSealMac(
        cryptoMat.kSeal,
        "config",
        extractConfigSecurityFields(config),
        config.sealMac,
      );
    const snapOk =
      (!enrolled && !snap.sealMac) ||
      verifyStateSealMac(
        cryptoMat.kSeal,
        "quota-state",
        extractQuotaStateSecurityFields(snap),
        snap.sealMac,
      );
    const buildOk = buildCheck?.status === "verified" || (!enrolled && !rootDir);

    if (!configOk || !snapOk || !buildOk || (enrolled && (!cryptoMat.kBlind || !this.currentSealsValid(config, snap, cryptoMat.kSeal)))) {
      return { cleared: false, stateTamperDetected: true };
    }

    const hadTamper =
      readLocalTamperStateSync(this.pluginDataDir).stateTamperCount > 0 ||
      Boolean(snap.stateTamperDetected);
    clearRecoveredTamperStateFile(this.pluginDataDir);
    if (buildCheck?.status === "verified") {
      clearUpdateTransactionStateSync(this.pluginDataDir);
    }
    if (readLocalTamperStateSync(this.pluginDataDir).stateTamperCount > 0) {
      return { cleared: false, stateTamperDetected: true };
    }
    this.saveSnapshot({
      ...snap,
      ...(buildCheck
        ? {
            localIntegrityStatus: buildCheck.status,
            localIntegrityModifiedFiles: buildCheck.modifiedFiles,
          }
        : {}),
      stateTamperDetected: false,
    });
    return { cleared: hadTamper, stateTamperDetected: false };
  }

  public async listGrantsDecrypted(): Promise<
    Array<
      PendingGrantSummary & {
        reasonText: string | null;
        decryptedReason: string | null;
      }
    >
  > {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (
      !cryptoMat.syncCtx ||
      !snap.activeAccountBlindId ||
      snap.mode !== "authorized_family" ||
      !config.familyId
    ) {
      return [];
    }
    const grants = await fetchAgentGrants({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId,
    });
    const out: Array<
      PendingGrantSummary & {
        reasonText: string | null;
        decryptedReason: string | null;
      }
    > = [];
    for (const g of grants) {
      let reasonText: string | null = null;
      if (g.e2eeReasonBlob && cryptoMat.kE2ee) {
        try {
          const dec = await decryptE2eeBlob<{ reason?: string }>(
            cryptoMat.kE2ee,
            g.e2eeReasonBlob,
            {
              familyId: config.familyId,
              recordType: "grant_note",
              grantId: g.grantId,
              accountBlindId: g.accountBlindId,
              windowResetAtMs: g.windowResetAtMs,
            },
          );
          reasonText = typeof dec.reason === "string" ? dec.reason : null;
        } catch {
          reasonText = null;
        }
      }
      out.push({ ...g, reasonText, decryptedReason: reasonText });
    }
    // `B-29`: Separate `grantsUpdatedAtMs` from `quotaUpdatedAtMs` — NEVER fake fresh quota timestamps!
    const latest = await this.getSnapshot();
    if (!cryptoMat.syncCtx.isCurrent?.()) return [];
    this.saveSnapshot({
      ...latest,
      pendingGrants: grants,
      grantsUpdatedAtMs: Date.now(),
    });
    return out;
  }

  public async voteOnGrant(
    inputOrGrantId:
      | { grantId: string; vote: "approve" | "reject" }
      | string,
    positionalVote?: "approve" | "reject",
  ): Promise<{
    ok: boolean;
    grantId: string;
    status: string;
    approveCount: number;
    rejectCount: number;
    requiredApprovals: number;
    eligibleVoterCount: number;
  }> {
    const input =
      typeof inputOrGrantId === "string"
        ? { grantId: inputOrGrantId, vote: positionalVote! }
        : inputOrGrantId;
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can vote on quota overrides");
    }
    const res = await sendAgentGrantVote({
      ctx: cryptoMat.syncCtx,
      grantId: input.grantId,
      voterAccountBlindId: snap.activeAccountBlindId,
      vote: input.vote,
    });
    await this.refreshNow().catch(() => {});
    return res;
  }

  public async withdrawGrant(
    grantId: string,
  ): Promise<{ ok: boolean; grantId: string; status: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (
      !cryptoMat.syncCtx ||
      !snap.activeAccountBlindId ||
      snap.mode !== "authorized_family"
    ) {
      throw new Error("Only enrolled authorized family members can withdraw a grant");
    }
    const res = await sendAgentGrantWithdraw({
      ctx: cryptoMat.syncCtx,
      grantId,
    });
    await this.listGrantsDecrypted().catch(() => {});
    return res;
  }

  public async getSlotQueue(): Promise<{
    slotQueue: SlotQueueItem[];
    serverTimeMs: number;
  }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      return { slotQueue: [], serverTimeMs: Date.now() };
    }
    const res = await fetchAgentSlotQueue({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId!,
    });
    const latest = await this.getSnapshot();
    if (!cryptoMat.syncCtx.isCurrent?.()) throw new Error("identity_changed");
    this.saveSnapshot({ ...latest, slotQueue: res.slotQueue });
    return res;
  }

  public async slotQueueAction(input: {
    op: "reserve" | "release" | "request_grace";
    bucketId: string;
    workloadKind: WorkloadKind;
    durationMinutes?: number;
    targetLeaseId?: string;
    graceSeconds?: number;
  }): Promise<{
    ok: boolean;
    queueId?: string;
    slotQueue: SlotQueueItem[];
    serverTimeMs: number;
  }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can use the slot queue");
    }
    const res = await sendAgentSlotQueueAction({
      ...input,
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId!,
    });
    const latest = await this.getSnapshot();
    if (!cryptoMat.syncCtx.isCurrent?.()) throw new Error("identity_changed");
    this.saveSnapshot({ ...latest, slotQueue: res.slotQueue });
    return res;
  }

  private async chatDeviceKey(familyId: string, accountId: string, create: boolean) {
    if (!/^[0-9a-f]{64}$/.test(accountId)) throw new Error("Invalid chat account");
    const cacheKey = `${familyId}:${accountId}`;
    const entropy = Buffer.from("agy-chat-device:" + familyId + ":" + accountId);
    const keyFile = path.join(this.pluginDataDir, "chat-" + accountId + ".dpapi");

    if (fs.existsSync(keyFile)) {
      try {
        const stat = fs.statSync(keyFile);
        const cached = this.chatDeviceKeyCache.get(cacheKey);
        if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
          return { privateKey: cached.privateKey, publicJwk: cached.publicJwk };
        }
      } catch {
        // Fall through to full read
      }
    } else {
      if (!create) return null;
      const pair = await generateMemberEcdhKeyPair();
      const staging = keyFile + "." + randomUUID();
      try {
        const data = Buffer.from(JSON.stringify({ jwk: pair.publicKeyJwk, pkcs8: Buffer.from(pair.privateKeyPkcs8Bytes).toString("base64") }));
        try { fs.writeFileSync(staging, this.vault.protectBytes(data, entropy), { flag: "wx", mode: 0o600 }); }
        finally { data.fill(0); }
        try { fs.linkSync(staging, keyFile); }
        catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
      } finally {
        pair.zeroizePrivateKey();
        fs.rmSync(staging, { force: true });
      }
    }

    const stat = fs.statSync(keyFile);
    const encryptedBytes = withWindowsFsRetrySync(
      () => fs.readFileSync(keyFile),
      process.platform === "win32" ? WIN32_FS_RETRY_DELAYS_MS : [],
    );
    const raw = this.vault.unprotectBytes(encryptedBytes, entropy);
    try {
      const data = JSON.parse(Buffer.from(raw).toString("utf8"));
      const privateKey = await webcrypto.subtle.importKey("pkcs8", Buffer.from(data.pkcs8, "base64"), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
      const publicJwk = JSON.stringify(data.jwk);
      this.chatDeviceKeyCache.set(cacheKey, {
        privateKey,
        publicJwk,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
      return { privateKey, publicJwk };
    } finally { raw.fill(0); }
  }

  private async chatDirectory(ctx: SyncTransportContext, accountId: string) {
    const result = await fetchAgentChatRooms({ ctx, accountBlindId: accountId });
    const member = result.familyMembers.find(m => m.accountBlindId === accountId);
    if (member && !member.memberEcdhPublicJwk) {
      const local = await this.chatDeviceKey(ctx.familyId, accountId, true);
      if (local) {
        await sendAgentIdentityProbe({ ctx, accountBlindId: accountId, memberEcdhPublicJwk: local.publicJwk });
        member.memberEcdhPublicJwk = local.publicJwk;
      }
    }
    return result;
  }

  private async chatMessageKey(room: RemoteChatRoomSummary, accountId: string, familyId: string,
    base: webcrypto.CryptoKey, version: number, legacy: boolean) {
    const wrap = room.roomKeyWraps?.find(w => w.keyVersion === version && w.accountBlindId === accountId);
    const roomCacheKey = `${familyId}:${accountId}:${room.roomId}:v${version}:${legacy ? "legacy" : "std"}:${wrap ? wrap.wrappedKeyBlob.slice(0, 24) : "base"}`;
    const cachedRoomKey = this.chatRoomKeyCache.get(roomCacheKey);
    if (cachedRoomKey) {
      return cachedRoomKey;
    }

    if (wrap) {
      const key = await this.chatDeviceKey(familyId, accountId, false);
      if (key) {
        const unwrapped = await unwrapRoomKeyForMember({
          memberPrivateKey: key.privateKey,
          wrappedKeyBlob: wrap.wrappedKeyBlob,
          familyId,
          roomId: room.roomId,
          keyVersion: version,
          recipientAccountBlindId: accountId,
        });
        this.chatRoomKeyCache.set(roomCacheKey, unwrapped);
        return unwrapped;
      }
    }
    if (room.isDefaultFamilyRoom || legacy) {
      const derivedKey = await deriveChatRoomKey(base, room.roomId, version);
      this.chatRoomKeyCache.set(roomCacheKey, derivedKey);
      return derivedKey;
    }
    throw new Error("请在已登记聊天密钥的设备上打开私聊，或在网页更新房间密钥。");
  }

  public async listChatRoomsDecrypted(): Promise<{
    rooms: Array<RemoteChatRoomSummary & { roomName: string }>;
    familyMembers: Array<{
      accountBlindId: string;
      accessPolicy: "authorized" | "restricted";
      nickname: string;
    }>;
  }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (snap.mode !== "authorized_family" || !cryptoMat.syncCtx || !snap.activeAccountBlindId || !config.familyId) {
      return { rooms: [], familyMembers: [] };
    }
    const raw = await this.chatDirectory(cryptoMat.syncCtx, snap.activeAccountBlindId);

    const rooms: Array<RemoteChatRoomSummary & { roomName: string }> = [];
    for (const r of raw.rooms) {
      let roomName = r.isDefaultFamilyRoom ? "家庭总群" : `群聊 ${r.roomId.slice(0, 6)}`;
      if (cryptoMat.kE2ee && r.e2eeRoomNameBlob) {
        try {
          const dec = await decryptE2eeBlob<{ name?: string }>(
            cryptoMat.kE2ee,
            r.e2eeRoomNameBlob,
            {
              familyId: config.familyId,
              recordType: "chat_room_name",
              roomId: r.roomId,
              keyVersion: 1,
            },
          );
          if (dec.name) roomName = dec.name;
        } catch {
          // Keep fallback
        }
      }
      rooms.push({ ...r, roomName });
    }

    const familyMembers: Array<{
      accountBlindId: string;
      accessPolicy: "authorized" | "restricted";
      nickname: string;
    }> = [];
    for (const m of raw.familyMembers) {
      let nickname = `成员 ${m.accountBlindId.slice(0, 6)}`;
      if (cryptoMat.kE2ee && m.e2eeProfileBlob) {
        try {
          const dec = await decryptE2eeBlob<{ nickname?: string }>(
            cryptoMat.kE2ee,
            m.e2eeProfileBlob,
            {
              familyId: config.familyId,
              recordType: "member_profile",
              accountBlindId: m.accountBlindId,
            },
          );
          if (dec.nickname) nickname = dec.nickname;
        } catch {
          // Keep fallback
        }
      }
      familyMembers.push({
        accountBlindId: m.accountBlindId,
        accessPolicy: m.accessPolicy,
        nickname,
      });
    }

    return cryptoMat.syncCtx.isCurrent?.() ? { rooms, familyMembers } : {rooms:[],familyMembers:[]};
  }

  public async createChatRoomEncrypted(input: {
    roomName: string;
    memberAccountBlindIds: string[];
  }): Promise<{ ok: boolean; roomId: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (snap.mode !== "authorized_family" || !cryptoMat.syncCtx || !cryptoMat.kE2ee || !snap.activeAccountBlindId || !config.familyId) {
      throw new Error("Family hub enrollment required to create group chat");
    }
    const members = Array.from(
      new Set([snap.activeAccountBlindId, ...input.memberAccountBlindIds]),
    );
    if (members.length > 6) {
      throw new Error("Group chat supports at most 6 family members");
    }
    const roomId = randomUUID();
    const e2eeRoomNameBlob = await encryptE2eeBlob(
      cryptoMat.kE2ee,
      { name: input.roomName.trim().slice(0, 48) || "家庭群聊" },
      {
        familyId: config.familyId,
        recordType: "chat_room_name",
        roomId,
        keyVersion: 1,
      },
    );
    const directory = await this.chatDirectory(cryptoMat.syncCtx, snap.activeAccountBlindId);
    const roomKeyRaw = randomBytes(32);
    const roomKeyWraps = await Promise.all(members.map(async accountBlindId => {
      const jwk = directory.familyMembers.find(m => m.accountBlindId === accountBlindId)?.memberEcdhPublicJwk;
      if (!jwk) throw new Error("请所有群成员先打开插件群聊或登记网页聊天公钥。");
      return { accountBlindId, wrappedKeyBlob: await wrapRoomKeyForMember({ memberPublicKeyJwk: JSON.parse(jwk), roomKeyRaw, familyId: config.familyId!, roomId, keyVersion: 1, recipientAccountBlindId: accountBlindId }) };
    })).finally(() => roomKeyRaw.fill(0));
    return createAgentChatRoom({
      roomKeyWraps,
      ctx: cryptoMat.syncCtx,
      roomId,
      creatorAccountBlindId: snap.activeAccountBlindId,
      e2eeRoomNameBlob,
      memberAccountBlindIds: members,
    });
  }

  public async listChatMessagesDecrypted(
    roomId: string,
    keyVersion = 1,
    limit = 50,
    opts?: { roomKey?: webcrypto.CryptoKey },
  ): Promise<Array<RemoteChatMessageRecord & { text: string }>> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (snap.mode !== "authorized_family" || !cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      return [];
    }
    const raw = await fetchAgentChatMessages({
      ctx: cryptoMat.syncCtx,
      roomId,
      accountBlindId: snap.activeAccountBlindId,
      limit,
    });
    const rooms = await fetchAgentChatRooms({ ctx: cryptoMat.syncCtx, accountBlindId: snap.activeAccountBlindId });
    const room = rooms.rooms.find(r => r.roomId === roomId);
    if (!room) return [];
    const out: Array<RemoteChatMessageRecord & { text: string }> = [];
    for (const m of raw) {
      let text = "[已加密消息]";
      try {
        // `B-06`: `decryptE2eeBlob` tries fixed timeScope "0" first and falls back to `String(m.sentAtMs)` for legacy v0.3 messages!
        const roomKey = opts?.roomKey ?? await this.chatMessageKey(room, snap.activeAccountBlindId, config.familyId, cryptoMat.kChatBase, m.keyVersion ?? keyVersion, m.keyVersion == null);
        const dec = await decryptE2eeBlob<{ text?: string }>(roomKey, m.e2eeBodyBlob, {
          familyId: config.familyId,
          recordType: "chat_msg",
          roomId: m.roomId,
          msgId: m.msgId,
          sentAtMs: m.sentAtMs,
        });
        if (typeof dec.text === "string") text = dec.text;
      } catch {
        // Fallback if rotated keyVersion differs
      }
      out.push({ ...m, text });
    }
    return cryptoMat.syncCtx.isCurrent?.() ? out : [];
  }

  public async sendChatMessageEncrypted(input: {
    roomId: string;
    text: string;
    msgKind?: "text" | "quota_card" | "grant_ref";
    keyVersion?: number;
    roomKey?: webcrypto.CryptoKey;
  }): Promise<{ ok: boolean; msgId: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (snap.mode !== "authorized_family" || !cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      throw new Error("Family hub enrollment required to send chat message");
    }
    // Unified 1,000-character plaintext cap across all surfaces (removed silent `.slice(0, 500)` truncation!)
    const cleanText = input.text.trim();
    if (!cleanText) {
      throw new Error("Message text cannot be empty");
    }
    if (cleanText.length > MAX_CHAT_PLAINTEXT_CHARS) {
      throw new RangeError(
        `Chat message exceeds maximum length of ${MAX_CHAT_PLAINTEXT_CHARS} characters (got ${cleanText.length})`,
      );
    }
    const msgId = randomUUID();
    const sentAtMs = Date.now();
    const directory = await this.chatDirectory(cryptoMat.syncCtx, snap.activeAccountBlindId);
    const room = directory.rooms.find(r => r.roomId === input.roomId);
    if (!room) throw new Error("Room not available");
    const roomKey = input.roomKey ?? await this.chatMessageKey(room, snap.activeAccountBlindId, config.familyId, cryptoMat.kChatBase, room.keyVersion, false);
    // `B-06`: `encryptE2eeBlob` binds `chat_msg` AAD timeScope to fixed `"0"`
    const e2eeBodyBlob = await encryptE2eeBlob(
      roomKey,
      { text: cleanText },
      {
        familyId: config.familyId,
        recordType: "chat_msg",
        roomId: input.roomId,
        msgId,
      },
    );
    return sendAgentChatMessage({
      keyVersion: room.keyVersion,
      ctx: cryptoMat.syncCtx,
      roomId: input.roomId,
      msgId,
      senderAccountBlindId: snap.activeAccountBlindId,
      msgKind: input.msgKind ?? "text",
      e2eeBodyBlob,
      sentAtMs,
    });
  }

  public async issueWebHandoffLink(): Promise<{
    url: string;
    dashboardUrl: string;
    handoffToken: string;
    expiresAtMs: number;
  }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config, snap);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId) {
      throw new Error("Family hub enrollment required");
    }
    const issued = await issueAgentWebHandoff({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId,
    });
    const base = (
      config.dashboardBaseUrl ||
      config.hubApiBaseUrl?.replace("://agy-api.", "://agy.") ||
      "https://agy.example.com"
    ).replace(/\/+$/, "");
    // Use URL fragment (`#handoff=...`) so the token is NEVER sent in server query logs or Referer!
    const url = `${base}/#handoff=${encodeURIComponent(issued.handoffToken)}&family=${encodeURIComponent(config.familyId ?? "")}`;
    return {
      url,
      dashboardUrl: url,
      handoffToken: issued.handoffToken,
      expiresAtMs: issued.expiresAtMs,
    };
  }

  public async readOutboundAuditLog(limit = 50): Promise<{
    entries: OutboundAuditEntry[];
    totalBytes: number;
    auditFilePath: string;
  }> {
    const entries = readRecentOutboundAuditEntries({
      auditFilePath: this.auditFilePath,
      limit,
    });
    const backupPath = `${this.auditFilePath.replace(/\.jsonl$/i, "")}.1.jsonl`;
    let totalBytes = 0;
    for (const p of [this.auditFilePath, backupPath]) {
      if (fs.existsSync(p)) {
        try {
          totalBytes += fs.statSync(p).size;
        } catch {
          // Ignore
        }
      }
    }
    return {
      entries,
      totalBytes,
      auditFilePath: this.auditFilePath,
    };
  }

  /**
   * Right-to-Erasure & Leave Family (`B-19`):
   * Keeps local Vault & signing key intact when `remoteErased === false` (so user can retry remote erase when back online),
   * unless `opts?.forceLocalOnly === true` or the device was never remotely enrolled.
   */
  public async selfEraseAndLeaveFamily(opts?: {
    forceLocalOnly?: boolean;
  }): Promise<{
    remoteErased: boolean;
    localVaultCleared: boolean;
    retainedLocalVaultForRetry?: boolean;
  }> {
    const config = this.loadOrCreateConfig();
    const cryptoMat = await this.loadCryptoMaterial(config);
    this.stopIdentityWatcher();
    this.stopRealtimeWs();

    const hadRemoteHub = Boolean(cryptoMat.syncCtx);
    let remoteErased = false;
    if (cryptoMat.syncCtx) {
      try {
        const res = await sendSignedSelfErase({ ctx: cryptoMat.syncCtx });
        remoteErased = res.remoteErased;
      } catch {
        remoteErased = false;
      }
    }

    if (hadRemoteHub && !remoteErased && opts?.forceLocalOnly !== true) {
      return {
        remoteErased: false,
        localVaultCleared: false,
        retainedLocalVaultForRetry: true,
      };
    }

    const remaining = config.familyLinks?.filter(link => link.familyId !== config.familyId) ?? [];
    if (remaining.length && this.validLinks(config)) {
      const next = this.selectLink({...config, familyLinks:remaining}, remaining[0]);
      const secret = this.vault.loadFamilyVault(remaining[0].familyId);
      if (!secret) throw Error("Missing saved family key");
      const seal = this.installationSeal(next,secret.kMasterRaw);
      secret.kMasterRaw.fill(0);
      secret.ed25519PrivateKeyPkcs8.fill(0);
      this.invalidateCryptoCache();
      writeLocalSealKeySync(this.pluginDataDir,seal);
      this.saveConfig(next);
      this.saveSnapshot(createInitialQuotaSnapshot(next),seal);
      for (const name of ["active-identity.json","hook-heartbeat.json","active-lease-state.json","local-grants-view.json",ATTEST_NONCE_FILENAME]) {
        try { fs.unlinkSync(path.join(this.pluginDataDir,name)); } catch { /* absent */ }
      }
      this.getStateDb().recordAccountTimelineTransition(PERSONAL_BYPASS_ACCOUNT,Date.now());
      const localVaultCleared = this.vault.deleteFamilyVault(config.familyId!);
      await this.refreshNow({identityOnly:true});
      return {remoteErased,localVaultCleared};
    }
    let localVaultCleared = false;
    if (config.familyId) {
      localVaultCleared = this.vault.deleteFamilyVault(config.familyId);
    }
    deleteLocalSealKeySync(this.pluginDataDir);
    this.clearLatestAttestNonce();
    try {
      if (fs.existsSync(this.activeIdentityPath)) {
        fs.unlinkSync(this.activeIdentityPath);
      }
    } catch {
      // Ignore
    }
    this.invalidateCryptoCache();

    // Reset local config back to Air-Gapped Local-Only Mode with a fresh device UUID (Cryptographic Shredding!)
    const freshConfig = LocalConfigSchema.parse({
      ...config,
      deviceId: randomUUID(),
      familyLinks: undefined,
      familyId: null,
      hubApiBaseUrl: null,
      dashboardBaseUrl: null,
      knownFamilyAccountBlindIds: [],
      knownPolicyRevision: 0,
      knownPriceCatalogVersion: 0,
      adminPublicKeySpkiB64: null,
    });
    this.saveConfig(freshConfig);

    const stateDb = this.getStateDb();
    stateDb.claimIdentity(JSON.stringify([null,null,freshConfig.deviceId,null]));
    stateDb.recordAccountTimelineTransition(LOCAL_ONLY_ACCOUNT, Date.now());
    stateDb.db.exec("DELETE FROM outbound_events_queue;");

    this.saveSnapshot(createInitialQuotaSnapshot(freshConfig));
    return {
      remoteErased,
      localVaultCleared,
      retainedLocalVaultForRetry: false,
    };
  }
}

/**
 * Detached background entrypoint called by lifecycle hooks (`SessionStart`, `PostToolUse`, `PostInvocation`, `Stop`).
 * Accepts explicit `leaseAction` (defaults to `{ op: "none" }`, NO LONGER hardcoded `release` — `B-09`)!
 */
export async function runDetachedSync(opts: {
  env?: NodeJS.ProcessEnv;
  pluginDataDir?: string;
  pluginRootDir?: string;
  localAppDataDir?: string;
  transcriptPath?: string;
  conversationId?: string;
  leaseAction?: RuntimeLeaseActionInput | LeaseAction;
  inFlightReservedPpm?: number;
  userHomeDir?: string;
  appDataDir?: string;
  vaultProvider?: VaultProvider;
  fetchImpl?: typeof globalThis.fetch;
  allowLocalhostHttp?: boolean;
  hookTriggeredAtMs?: number;
  hookTriggeredAtMac?: string;
  hookDesktopFpVerified?: boolean;
}): Promise<QuotaStateSnapshot> {
  const runtime = new FamilyControlRuntime({
    env: opts.env,
    pluginDataDir: opts.pluginDataDir,
    pluginRootDir: opts.pluginRootDir,
    localAppDataDir: opts.localAppDataDir,
    userHomeDir: opts.userHomeDir,
    appDataDir: opts.appDataDir,
    vaultProvider: opts.vaultProvider,
    fetchImpl: opts.fetchImpl,
    allowLocalhostHttp: opts.allowLocalhostHttp,
    enableRealtimeWs: false,
  });
  try {
    return await runtime.refreshNow({
      transcriptPath: opts.transcriptPath,
      includeFullDirectoryScan: true,
      conversationId: opts.conversationId,
      leaseAction: opts.leaseAction ?? { op: "none" },
      inFlightReservedPpm: opts.inFlightReservedPpm,
      ...(typeof opts.hookTriggeredAtMs === "number"
        ? { hookTriggeredAtMs: opts.hookTriggeredAtMs }
        : {}),
      ...(typeof opts.hookTriggeredAtMac === "string"
        ? { hookTriggeredAtMac: opts.hookTriggeredAtMac }
        : {}),
      ...(opts.hookDesktopFpVerified ? { hookDesktopFpVerified: true } : {}),
    });
  } finally {
    runtime.close();
  }
}
