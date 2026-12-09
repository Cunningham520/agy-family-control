import { randomUUID, type webcrypto } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  checkWindowsAccountSwitchSafety,
  type SwitchSafetyCheckResult,
  type SwitchTargetMode,
} from "./account-guard.ts";
import { upsertLocalAccountProfile } from "./account-profiles.ts";
import { isFlowBucket } from "./bucket-labels.ts";
import {
  decryptE2eeBlob,
  deriveChatRoomKey,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  deriveSubkeysFromMasterKey,
  encryptE2eeBlob,
  generateDeviceEd25519KeyPair,
  importEd25519PrivateKeyFromPkcs8,
  sealForOwnerPublicKey,
  sha256Bytes,
} from "./crypto-e2ee.ts";
import {
  collectLocalSessionTelemetry,
  readLocalSessionTelemetry,
  saveLocalSessionTelemetry,
  type LocalSessionTelemetrySnapshot,
} from "./local-session-telemetry.ts";
import {
  discoverLocalLanguageServer,
  getUserStatusAndBlindIdentity,
  inspectActiveConversationsAndSwarmTree,
  probeQuotaViaAgyCli,
  retrieveUserQuotaSummary,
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
  canRecordQuota,
  computeBindingBucketAndFallbackHint,
  computeBucketBurnRateEwma,
  detectShortWindowSpike,
} from "./quota-engine.ts";
import {
  LocalConfigSchema,
  QuotaStateSnapshotSchema,
  UiLocaleSchema,
  type AccountRuntimeMode,
  type BucketBurnRateSummary,
  type CalibrationSample,
  type LeaseAction,
  type LocalConfig,
  type LocalSyncHealth,
  type OutboundAuditEntry,
  type OwnerSealedModelItem,
  type PendingGrantSummary,
  type PromptCreditsSample,
  type QuietHoursConfig,
  type QuotaStateSnapshot,
  type ReconciliationBucketStatus,
  type SlotQueueItem,
  type SpikeAlertState,
  type UiLocale,
  type WorkloadKind,
} from "./schemas.ts";
import {
  createAgentChatRoom,
  enrollDeviceWithFamilyHub,
  FamilyHibernatingWsClient,
  fetchAgentChatMessages,
  fetchAgentChatRooms,
  fetchAgentGrants,
  fetchAgentSlotQueue,
  issueAgentWebHandoff,
  sendAgentChatMessage,
  sendAgentGrantVote,
  sendAgentGrantWithdraw,
  sendAgentIdentityProbe,
  sendAgentSlotQueueAction,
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
  LocalStateDatabase,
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
  ensureDirSync,
  safeCopyFileSync,
} from "./win32-fs-safe.ts";

export const MAX_CHAT_PLAINTEXT_CHARS = 1_000;

export interface FamilyControlRuntimeOptions {
  readonly pluginDataDir: string;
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
    quotaUpdatedAtMs: nowMs,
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

interface CachedCryptoMaterial {
  readonly cacheKey: string;
  readonly kBlind: webcrypto.CryptoKey | null;
  readonly kE2ee: webcrypto.CryptoKey | null;
  readonly kChatBase: webcrypto.CryptoKey | null;
  readonly devicePseudonymKey: webcrypto.CryptoKey;
  readonly ed25519PrivateKey: webcrypto.CryptoKey | null;
}

/**
 * Central User-Mode Runtime Orchestrator for `agy-family-control` (`packages/core/src/runtime.ts`).
 * Shared across `mcp-app` (`server.ts`), Sidecar, and detached lifecycle hook workers (`sync-detached.ts`).
 */
export class FamilyControlRuntime {
  public readonly pluginDataDir: string;
  public readonly configPath: string;
  public readonly snapshotPath: string;
  public readonly accountProfilesPath: string;
  public readonly auditFilePath: string;
  private readonly opts: FamilyControlRuntimeOptions;
  private readonly vault: VaultProvider;
  private stateDbInstance: LocalStateDatabase | null = null;
  private readonly wsClient = new FamilyHibernatingWsClient();
  private cachedCrypto: CachedCryptoMaterial | null = null;
  private knownPolicyRevision = 0;
  private lastLocalPruneAtMs = 0;
  private wsConnectedAccountBlindId: string | null = null;

  constructor(options: FamilyControlRuntimeOptions) {
    this.opts = options;
    this.pluginDataDir = path.resolve(options.pluginDataDir);
    ensureDirSync(this.pluginDataDir);
    this.configPath = path.join(this.pluginDataDir, "config.json");
    this.snapshotPath = path.join(this.pluginDataDir, "quota-state.json");
    this.accountProfilesPath = path.join(this.pluginDataDir, "account-profiles.json");

    const env = options.env ?? process.env;
    const effectiveEnv = options.localAppDataDir
      ? { ...env, LOCALAPPDATA: options.localAppDataDir }
      : env;
    this.auditFilePath = resolveDefaultOutboundAuditLogPath(effectiveEnv);
    this.vault = options.vaultProvider ?? getDefaultVaultProvider();
  }

  private getStateDb(): LocalStateDatabase {
    if (!this.stateDbInstance) {
      this.stateDbInstance = new LocalStateDatabase(this.pluginDataDir);
    }
    return this.stateDbInstance;
  }

  public close(): void {
    this.stopRealtimeWs();
    this.cachedCrypto = null;
    if (this.stateDbInstance) {
      this.stateDbInstance.close();
      this.stateDbInstance = null;
    }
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
    if (fs.existsSync(this.configPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.configPath, "utf8"));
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
          const parsedAny = JSON.parse(fs.readFileSync(this.configPath, "utf8")) as unknown;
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
        atomicWriteFileSync(this.configPath, JSON.stringify(salvaged, null, 2));
        return salvaged;
      }
    }
    const fresh = LocalConfigSchema.parse({
      schemaVersion: 2,
      deviceId: randomUUID(),
    });
    atomicWriteFileSync(this.configPath, JSON.stringify(fresh, null, 2));
    return fresh;
  }

  private saveConfig(config: LocalConfig): void {
    const validated = LocalConfigSchema.parse(config);
    atomicWriteFileSync(this.configPath, JSON.stringify(validated, null, 2));
  }

  public async getSnapshot(): Promise<QuotaStateSnapshot> {
    if (fs.existsSync(this.snapshotPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.snapshotPath, "utf8")) as Record<
          string,
          unknown
        >;
        if (raw && typeof raw === "object" && raw.locale === undefined) {
          const cfg = this.loadOrCreateConfig();
          return QuotaStateSnapshotSchema.parse({ ...raw, locale: cfg.locale });
        }
        return QuotaStateSnapshotSchema.parse(raw);
      } catch {
        // Rebuild clean snapshot below
      }
    }
    const config = this.loadOrCreateConfig();
    const initial = createInitialQuotaSnapshot(config);
    atomicWriteFileSync(this.snapshotPath, JSON.stringify(initial, null, 2));
    return initial;
  }

  private saveSnapshot(snapshot: QuotaStateSnapshot): QuotaStateSnapshot {
    const validated = QuotaStateSnapshotSchema.parse(snapshot);
    atomicWriteFileSync(this.snapshotPath, JSON.stringify(validated, null, 2));
    return validated;
  }

  private invalidateCryptoCache(): void {
    this.cachedCrypto = null;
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
  private async loadCryptoMaterial(config: LocalConfig): Promise<{
    kBlind: webcrypto.CryptoKey | null;
    kE2ee: webcrypto.CryptoKey | null;
    kChatBase: webcrypto.CryptoKey | null;
    devicePseudonymKey: webcrypto.CryptoKey;
    syncCtx: SyncTransportContext | null;
  }> {
    const cacheKey = `${config.familyId ?? "local"}:${config.deviceId}`;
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
        localDerived.zeroizeMasterKey();
        mat = {
          cacheKey,
          kBlind: null,
          kE2ee: null,
          kChatBase: null,
          devicePseudonymKey,
          ed25519PrivateKey: null,
        };
        this.cachedCrypto = mat;
      }
    }

    const syncCtx: SyncTransportContext | null =
      config.familyId && config.hubApiBaseUrl && mat.ed25519PrivateKey
        ? {
            hubApiBaseUrl: config.hubApiBaseUrl,
            familyId: config.familyId,
            deviceId: config.deviceId,
            ed25519PrivateKey: mat.ed25519PrivateKey,
            kE2ee: mat.kE2ee,
            auditFilePath: this.auditFilePath,
            allowLocalhostHttp: this.opts.allowLocalhostHttp,
            fetchImpl: this.opts.fetchImpl,
            clockOffsetMs: config.clockOffsetMs,
            proxyUrl: config.proxyUrl,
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
      syncCtx,
    };
  }

  public async startRealtimeWs(
    callbacks?: HibernatingWsPushCallbacks,
  ): Promise<boolean> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (
      !cryptoMat.syncCtx ||
      !snap.activeAccountBlindId ||
      snap.mode !== "authorized_family" ||
      snap.pendingSwitch
    ) {
      this.stopRealtimeWs();
      return false;
    }
    if (
      this.wsClient.isConnected &&
      this.wsConnectedAccountBlindId === snap.activeAccountBlindId
    ) {
      return true;
    }

    this.wsConnectedAccountBlindId = snap.activeAccountBlindId;
    return this.wsClient.connect(
      cryptoMat.syncCtx,
      snap.activeAccountBlindId,
      {
        onLeaseUpdated: (leases) => {
          void this.getSnapshot().then((s) =>
            this.saveSnapshot({ ...s, peerActiveLeases: leases }),
          );
          callbacks?.onLeaseUpdated?.(leases);
        },
        onPolicyUpdated: (data) => {
          this.knownPolicyRevision = Math.max(
            this.knownPolicyRevision,
            data.policyRevision,
          );
          if (data.myBucketBudgets) {
            void this.getSnapshot().then((s) =>
              this.saveSnapshot({ ...s, myBucketBudgets: data.myBucketBudgets! }),
            );
          }
          callbacks?.onPolicyUpdated?.(data);
        },
        onGrantEvent: (data) => {
          void this.getSnapshot().then((s) => {
            const existing = (s.pendingGrants ?? []).filter(
              (g) => g.grantId !== data.grant.grantId,
            );
            const next =
              data.grant.status === "pending"
                ? [data.grant, ...existing]
                : existing;
            this.saveSnapshot({
              ...s,
              pendingGrants: next,
              grantsUpdatedAtMs: Date.now(),
            });
          });
          callbacks?.onGrantEvent?.(data);
        },
        onChatMessage: (data) => {
          void this.getSnapshot().then((s) =>
            this.saveSnapshot({
              ...s,
              unreadChatCount: (s.unreadChatCount ?? 0) + 1,
            }),
          );
          callbacks?.onChatMessage?.(data);
        },
        onReconciliationAlert: (rec) => {
          void this.getSnapshot().then((s) =>
            this.saveSnapshot({ ...s, reconciliation: rec }),
          );
          callbacks?.onReconciliationAlert?.(rec);
        },
        onSlotQueueUpdated: (queue) => {
          void this.getSnapshot().then((s) =>
            this.saveSnapshot({ ...s, slotQueue: queue }),
          );
          callbacks?.onSlotQueueUpdated?.(queue);
        },
        onDisconnect: () => {
          callbacks?.onDisconnect?.();
        },
      },
      { autoReconnect: true },
    );
  }

  public stopRealtimeWs(): void {
    this.wsConnectedAccountBlindId = null;
    this.wsClient.disconnect();
  }

  public get isRealtimeWsConnected(): boolean {
    return this.wsClient.isConnected;
  }

  /**
   * Builds owner-only ECDH P-256 sealed per-model usage summaries (`s1.*`) from local_hourly_rollups.
   * Contains ONLY model names + token/cost aggregates — ZERO prompts, ZERO timestamps, ZERO paths.
   */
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
    transcriptPath?: string;
    conversationId?: string;
    leaseAction?: RuntimeLeaseActionInput | LeaseAction;
    inFlightReservedPpm?: number;
  }): Promise<QuotaStateSnapshot> {
    let config = this.loadOrCreateConfig();
    const prevSnapshot = await this.getSnapshot();
    const lsOpts = this.getLsOptions();
    const cryptoMat = await this.loadCryptoMaterial(config);
    const stateDb = this.getStateDb();
    const nowMs = Date.now();
    const effectiveCatalog = this.getEffectivePriceCatalog();

    // Daily local SQLite retention pruning (`B-43`)
    if (nowMs - this.lastLocalPruneAtMs > 24 * 3_600_000) {
      this.lastLocalPruneAtMs = nowMs;
      try {
        stateDb.pruneOldLocalRollups(nowMs);
        stateDb.pruneSyncedOutboundQueue(nowMs);
      } catch {
        // Non-fatal maintenance
      }
    }

    const conn = await discoverLocalLanguageServer(lsOpts);
    let lsVersion = conn?.lsVersion ?? prevSnapshot.lsVersion;
    let buckets = prevSnapshot.buckets;
    let credits = prevSnapshot.credits;
    let mode: AccountRuntimeMode =
      config.familyId && config.hubApiBaseUrl ? prevSnapshot.mode : "local_only";
    let activeAccountBlindId = prevSnapshot.activeAccountBlindId;
    let confirmedFingerprint = prevSnapshot.confirmedAccountFingerprint;
    let pendingSwitch = prevSnapshot.pendingSwitch;
    let storageUnverified = prevSnapshot.storageUnverified ?? false;
    let localProfileEmail: string | null = null;
    let localProfileDisplayName: string | null = null;

    if (conn) {
      try {
        const userStatus = await getUserStatusAndBlindIdentity(conn, {
          kBlind: cryptoMat.kBlind,
          personalAccountBlindIds: config.personalAccountBlindIds,
          lsOptions: lsOpts,
          onLocalIdentityResolved: (identity) => {
            localProfileEmail = identity.email;
            localProfileDisplayName = identity.displayName;
          },
        });
        credits = userStatus.credits;
        storageUnverified = userStatus.storageUnverified;

        if (!userStatus.signedIn || !userStatus.accountBlindId) {
          mode =
            config.familyId && config.hubApiBaseUrl
              ? "signed_out"
              : "local_only";
          activeAccountBlindId = null;
          confirmedFingerprint = null;
          pendingSwitch = false;
          this.stopRealtimeWs();
        } else {
          activeAccountBlindId = userStatus.accountBlindId;
          confirmedFingerprint = userStatus.storageConfirmedFingerprint;
          pendingSwitch =
            !userStatus.storageUnverified &&
            !canRecordQuota({
              pendingSwitch: false,
              lsAccountBlindId: userStatus.localIdentityFingerprint,
              confirmedStorageAccountBlindId:
                userStatus.storageConfirmedFingerprint,
            });

          if (!config.familyId || !config.hubApiBaseUrl) {
            mode = "local_only";
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
          } else if (userStatus.isPreRegisteredPersonalBypass) {
            mode = "personal_bypass";
            this.stopRealtimeWs();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
          } else {
            const knownFamilySet = new Set(
              config.knownFamilyAccountBlindIds.map((id) => id.toLowerCase()),
            );
            const normalizedBlind = activeAccountBlindId.toLowerCase();

            // `B-08` & `B-18`: Recover from `personal_bypass` OR probe unknown accounts with ZERO telemetry first!
            if (knownFamilySet.has(normalizedBlind)) {
              if (
                mode === "local_only" ||
                mode === "signed_out" ||
                mode === "personal_bypass"
              ) {
                mode = "authorized_family";
              }
            } else if (cryptoMat.syncCtx && !opts?.dryRunSync) {
              try {
                const probeRes = await sendAgentIdentityProbe({
                  ctx: cryptoMat.syncCtx,
                  accountBlindId: normalizedBlind,
                  nowMs,
                });
                if (probeRes.response) {
                  if (!probeRes.response.accountMatched) {
                    // Confirmed non-family personal account with 0 quota/events sent (`B-18`)!
                    mode = "personal_bypass";
                    this.stopRealtimeWs();
                    stateDb.purgeAccountOutboundQueue(normalizedBlind);
                    stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
                    const nextPersonal = Array.from(
                      new Set([...config.personalAccountBlindIds, normalizedBlind]),
                    ).slice(0, 32);
                    config = { ...config, personalAccountBlindIds: nextPersonal };
                    this.saveConfig(config);
                  } else {
                    // Confirmed family account -> recover immediately from personal_bypass / local_only / signed_out (`B-08`)!
                    mode =
                      probeRes.response.accessPolicy === "restricted"
                        ? "restricted_family"
                        : "authorized_family";
                    const nextKnown = Array.from(
                      new Set([...config.knownFamilyAccountBlindIds, normalizedBlind]),
                    ).slice(0, 16);
                    config = { ...config, knownFamilyAccountBlindIds: nextKnown };
                    this.saveConfig(config);
                  }
                } else if (probeRes.notSupported404) {
                  // Legacy v0.3 hub without identity-probe: allow recovery to authorized_family and let pulse classify
                  if (
                    mode === "local_only" ||
                    mode === "signed_out" ||
                    mode === "personal_bypass"
                  ) {
                    mode = "authorized_family";
                  }
                }
              } catch {
                // Offline/transient probe failure: recover mode cautiously if fingerprint changed from bypass
                if (
                  mode === "local_only" ||
                  mode === "signed_out" ||
                  mode === "personal_bypass"
                ) {
                  mode = "authorized_family";
                }
              }
            } else if (
              mode === "local_only" ||
              mode === "signed_out" ||
              mode === "personal_bypass"
            ) {
              mode = "authorized_family";
            }

            if (
              (mode === "authorized_family" || mode === "restricted_family") &&
              !pendingSwitch
            ) {
              stateDb.recordAccountTimelineTransition(
                activeAccountBlindId,
                nowMs,
              );
            }
          }
        }

        if (!pendingSwitch) {
          buckets = await retrieveUserQuotaSummary(conn, {
            ...lsOpts,
            nowMs,
          });
        }
      } catch {
        // Keep last valid snapshot on transient local RPC hiccup
      }
    } else {
      // Secondary offline CLI fallback (`agy.exe usage --json`)
      const cliBuckets = await probeQuotaViaAgyCli(lsOpts);
      if (cliBuckets && cliBuckets.length > 0) {
        buckets = cliBuckets;
      }
    }

    // Track unexpected drop in Paid Prompt Credits (`B-22`) — Flow Credits remain strictly excluded/null
    const prevCreditsAvailable =
      prevSnapshot.activeAccountBlindId === activeAccountBlindId
        ? (prevSnapshot.credits?.availablePromptCredits ??
          prevSnapshot.previousAvailablePromptCredits ??
          null)
        : null;
    const currCreditsAvailable = credits?.availablePromptCredits ?? null;
    const promptCreditsUnexpectedDrop =
      typeof prevCreditsAvailable === "number" &&
      typeof currCreditsAvailable === "number" &&
      Number.isFinite(prevCreditsAvailable) &&
      Number.isFinite(currCreditsAvailable) &&
      currCreditsAvailable < prevCreditsAvailable;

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
        : "local_bypass";

    const home = this.opts.userHomeDir ?? os.homedir();
    const conversationsDbDir = path.join(
      home,
      ".gemini",
      "antigravity",
      "conversations",
    );

    let activeLocalContextTokens = prevSnapshot.activeLocalContextTokens;
    let activeLocalCacheHitRatio = prevSnapshot.activeLocalCacheHitRatio;

    if (opts?.transcriptPath && fs.existsSync(opts.transcriptPath)) {
      const sid = opts.conversationId;
      const singleRes = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: opts.transcriptPath,
        sessionId: sid,
        rootByConversationId: swarmTopo.rootByConversationId,
        sessionSqliteDbPath: sid
          ? path.join(conversationsDbDir, `${sid}.db`)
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
      });
      if (singleRes.activeContextTokens > 0) {
        activeLocalContextTokens = singleRes.activeContextTokens;
        activeLocalCacheHitRatio = singleRes.activeCacheHitRatio;
      }
    } else {
      const brainRoots = [
        path.join(home, ".gemini", "antigravity", "brain"),
        path.join(home, ".gemini", "antigravity-cli", "brain"),
        path.join(home, ".gemini", "antigravity-ide", "brain"),
      ];
      const dirRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: brainRoots,
        conversationsDbDir,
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
      });
      if (dirRes.latestContextTokens > 0) {
        activeLocalContextTokens = dirRes.latestContextTokens;
        activeLocalCacheHitRatio = dirRes.latestCacheHitRatio;
      }
    }

    // Record quota checkpoints, build clean single-member `calibrationSamples` (`B-12`), EWMA burn rate (`B-42`), & 10m spike (`B-34`)
    const calibrationSamples: CalibrationSample[] = [];
    const burnRateByBucket: Record<string, BucketBurnRateSummary> = {};
    let spikeAlert: SpikeAlertState | null = null;
    const sampledAtMinuteMs = Math.floor(nowMs / 60_000) * 60_000;

    if (!pendingSwitch && buckets.length > 0) {
      for (const b of buckets) {
        if (isFlowBucket(b.bucketId)) continue;
        stateDb.recordQuotaSamplePoint({
          bucketId: b.bucketId,
          sampledAtMs: nowMs,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
        });

        const recentSamples = stateDb.queryRecentQuotaSamples(
          b.bucketId,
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

        // Compare against previous checkpoint via `analyzeQuotaCheckpointSegment` (`B-12`)
        const prevCp = stateDb.getQuotaCheckpoint(b.bucketId);
        const cumTotals = stateDb.queryBucketLocalCumulativeTotals(
          b.bucketId,
          activeAccountBlindId ?? undefined,
        );
        if (prevCp && b.resetAtMs !== null && mode === "authorized_family") {
          const segSteps = Math.max(0, cumTotals.stepsCount - prevCp.cumulativeSteps);
          const segCost = Math.max(
            0,
            cumTotals.costMicroUsd - prevCp.cumulativeCostMicroUsd,
          );
          const seg = analyzeQuotaCheckpointSegment({
            prevRemainingPpm: prevCp.remainingPpm,
            prevResetAtMs: prevCp.resetAtMs,
            currRemainingPpm: b.remainingPpm,
            currResetAtMs: b.resetAtMs,
            localSegmentStepsCount: segSteps,
            localSegmentCostMicroUsd: segCost,
          });
          if (seg.eligibleForLocalCalibration && !seg.hasRemoteGap && seg.deltaPpm > 0) {
            calibrationSamples.push({
              bucketId: b.bucketId,
              windowResetAtMs: b.resetAtMs,
              deltaRemainingPpm: seg.deltaPpm,
              deltaCostMicroUsd: segCost,
              sampledAtMinuteMs,
            });
          }
        }
        stateDb.upsertQuotaCheckpoint({
          bucketId: b.bucketId,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
          sampledAtMs: nowMs,
          cumulativeSteps: cumTotals.stepsCount,
          cumulativeCostMicroUsd: cumTotals.costMicroUsd,
        });
      }
    }

    const { bindingBucketId, geminiFallbackHint } =
      computeBindingBucketAndFallbackHint(buckets, nowMs);
    const swarmTreeRollups = stateDb.querySwarmTreeRollups(8);

    let myBucketBudgets = prevSnapshot.myBucketBudgets;
    let peerActiveLeases = prevSnapshot.peerActiveLeases;
    let reconciliation: ReconciliationBucketStatus[] =
      prevSnapshot.reconciliation ?? [];
    let pendingGrants: PendingGrantSummary[] = prevSnapshot.pendingGrants ?? [];
    let slotQueue: SlotQueueItem[] = prevSnapshot.slotQueue ?? [];
    let unreadChatCount = prevSnapshot.unreadChatCount ?? 0;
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
      const localTel = collectLocalSessionTelemetry({
        conversationId: opts?.conversationId ?? null,
        userHomeDir: this.opts.userHomeDir,
        nowMs,
      });
      if (localTel) {
        saveLocalSessionTelemetry(this.pluginDataDir, localTel);
      }
    } catch {
      // Non-fatal local UI enhancement
    }

    // Cloud Sync Pulse (strictly skipped with 0 network calls in personal_bypass / local_only / signed_out!)
    if (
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

        const pulseOut = await sendStatelessSyncPulse({
          ctx: cryptoMat.syncCtx,
          mode,
          activeAccountBlindId,
          knownPolicyRevision: this.knownPolicyRevision,
          buckets,
          leaseAction: wireLeaseAction,
          ownerSealedModelBlobs,
          promptCredits: promptCreditsPayload,
          calibrationSamples:
            calibrationSamples.length > 0 ? calibrationSamples : undefined,
          knownPriceCatalogVersion: Math.max(
            config.knownPriceCatalogVersion,
            effectiveCatalog.version,
          ),
          reportingPaused: config.reportingPaused,
          stateDb,
          dryRun: opts?.dryRunSync,
          nowMs,
        });

        // Re-read config in case `onClockOffsetUpdated` updated clockOffsetMs
        config = this.loadOrCreateConfig();

        if (pulseOut.response) {
          syncHealth = {
            lastSuccessAtMs: nowMs,
            lastAttemptAtMs: nowMs,
            lastErrorCode: null,
            pendingQueueCount: stateDb.countPendingOutboundEvents(
              activeAccountBlindId,
            ),
            consecutiveFailures: 0,
            clockOffsetMs: config.clockOffsetMs,
            proxyActive: Boolean(pulseOut.proxyUsed || config.proxyUrl),
          };

          if (!pulseOut.response.accountMatched) {
            // Unmatched -> transition immediately to Personal Non-Family Physical Disconnect Bypass & cache locally (`B-18`)!
            mode = "personal_bypass";
            myBucketBudgets = [];
            peerActiveLeases = [];
            reconciliation = [];
            pendingGrants = [];
            slotQueue = [];
            unreadChatCount = 0;
            this.stopRealtimeWs();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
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
            mode =
              pulseOut.response.accessPolicy === "restricted"
                ? "restricted_family"
                : "authorized_family";
            myBucketBudgets = pulseOut.response.myBucketBudgets;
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
                });
              } catch {
                // Non-fatal background repricing
              }
            }

            if (configChanged) {
              this.saveConfig(config);
            }
          }
        }
      } catch (err) {
        // Offline / transient network error: fail-safe keep cached family policy & record local syncHealth (`B-33`)
        const errCode =
          err instanceof SyncHttpError
            ? err.errorCode
            : err instanceof Error
              ? err.name || "network_error"
              : "network_error";
        syncHealth = {
          lastSuccessAtMs: syncHealth.lastSuccessAtMs,
          lastAttemptAtMs: nowMs,
          lastErrorCode: errCode.slice(0, 128),
          pendingQueueCount: stateDb.countPendingOutboundEvents(
            activeAccountBlindId,
          ),
          consecutiveFailures: (syncHealth.consecutiveFailures ?? 0) + 1,
          clockOffsetMs: this.loadOrCreateConfig().clockOffsetMs,
          proxyActive: Boolean(config.proxyUrl),
        };
      }
    } else if (mode === "personal_bypass" || mode === "local_only") {
      myBucketBudgets = [];
      peerActiveLeases = [];
      reconciliation = [];
      pendingGrants = [];
      slotQueue = [];
      unreadChatCount = 0;
      this.stopRealtimeWs();
    }

    // Strictly LOCAL-ONLY multi-account profile cache (NEVER uploaded, zero OAuth tokens/secrets!)
    if (localProfileEmail && !pendingSwitch) {
      try {
        upsertLocalAccountProfile(
          this.accountProfilesPath,
          {
            email: localProfileEmail,
            displayName: localProfileDisplayName,
            planTier: credits?.userTierName ?? credits?.userTierId ?? "",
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
      } catch {
        // Non-fatal local account display cache update
      }
    }

    const updatedSnapshot: QuotaStateSnapshot = {
      schemaVersion: 2,
      locale: config.locale,
      updatedAtMs: nowMs,
      quotaUpdatedAtMs: nowMs,
      grantsUpdatedAtMs: prevSnapshot.grantsUpdatedAtMs ?? null,
      lsVersion,
      mode,
      activeAccountBlindId:
        mode === "personal_bypass" ? null : activeAccountBlindId,
      confirmedAccountFingerprint: confirmedFingerprint,
      pendingSwitch,
      storageUnverified,
      reportingPaused: config.reportingPaused,
      inFlightReservedPpm:
        opts?.inFlightReservedPpm ?? prevSnapshot.inFlightReservedPpm ?? 0,
      promptCreditsUnexpectedDrop,
      previousAvailablePromptCredits: currCreditsAvailable,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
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
      bindingBucketId,
      geminiFallbackHint,
      spikeAlert,
      swarmTreeRollups,
      configWarning: config.lastConfigSalvageWarning ?? null,
    };

    const saved = this.saveSnapshot(updatedSnapshot);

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
      personalAccountBlindIds:
        patch.personalAccountBlindIds ?? config.personalAccountBlindIds,
      knownFamilyAccountBlindIds:
        patch.knownFamilyAccountBlindIds ?? config.knownFamilyAccountBlindIds,
      proxyUrl: patch.proxyUrl !== undefined ? patch.proxyUrl : config.proxyUrl,
      reportingPaused: patch.reportingPaused ?? config.reportingPaused,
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
    const config = this.loadOrCreateConfig();
    const familyId = input.familyId.trim().toLowerCase();
    const endpointUrl = input.endpointUrl.trim().replace(/\/+$/, "");

    const derived = await deriveFamilyKeys(input.familyPasskey, familyId);
    const kp = await generateDeviceEd25519KeyPair();

    try {
      const enrollRes = await enrollDeviceWithFamilyHub({
        hubApiBaseUrl: endpointUrl,
        familyId,
        deviceId: config.deviceId,
        enrollmentCode: input.enrollmentCode,
        publicKeySpkiB64: kp.publicKeySpkiB64,
        deviceLabel: input.deviceLabel,
        kE2ee: derived.kE2ee,
        dryRun: input.dryRun,
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.opts.allowLocalhostHttp,
        fetchImpl: this.opts.fetchImpl,
        proxyUrl: config.proxyUrl,
      });

      if (input.dryRun || !enrollRes.enrolled) {
        return { deviceId: config.deviceId, enrolled: false };
      }

      // Seal K_master & Ed25519 private key inside Win32 CredMan / CurrentUser DPAPI (Passkey NEVER saved in plaintext!)
      this.vault.saveFamilyVault(familyId, {
        kMasterRaw: derived.kMasterRaw,
        ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
        createdAtMs: Date.now(),
      });
      this.invalidateCryptoCache();

      this.saveConfig({
        ...config,
        familyId,
        hubApiBaseUrl: endpointUrl,
        dashboardBaseUrl: input.dashboardUrl?.trim() ?? config.dashboardBaseUrl,
        lastConfigSalvageWarning: null,
      });

      await this.refreshNow();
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
    extraPpm: number;
    reason?: string;
    dryRun?: boolean;
    locale?: UiLocale;
  }): Promise<{ requested: boolean; grantId?: string; message: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const isEn = (input.locale ?? snap.locale ?? config.locale ?? "zh-CN") === "en";
    const cryptoMat = await this.loadCryptoMaterial(config);

    if (
      !cryptoMat.syncCtx ||
      !snap.activeAccountBlindId ||
      snap.mode === "local_only" ||
      snap.mode === "personal_bypass"
    ) {
      return {
        requested: false,
        message: isEn
          ? "Currently in Air-Gapped Local Mode or Personal Non-Family Bypass; no family pool override is needed."
          : "当前处于纯本地离线模式或个人非家庭号直通态，无需申请家庭池提额。",
      };
    }

    const targetBucket = snap.buckets.find(
      (b) => b.bucketId === input.bucketId,
    );
    const targetBudget = snap.myBucketBudgets.find(
      (b) => b.bucketId === input.bucketId,
    );
    const windowResetAtMs =
      targetBudget?.windowResetAtMs ??
      targetBucket?.resetAtMs ??
      Date.now() + 5 * 3_600_000;

    const grantId = randomUUID();
    const res = await sendQuotaOverrideRequest({
      ctx: cryptoMat.syncCtx,
      grantId,
      accountBlindId: snap.activeAccountBlindId,
      bucketId: input.bucketId,
      windowResetAtMs,
      requestedExtraPpm: input.extraPpm,
      reason: input.reason,
      dryRun: input.dryRun,
    });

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

  public getLocalSessionTelemetry(conversationId?: string | null): LocalSessionTelemetrySnapshot | null {
    const fresh = collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: this.opts.userHomeDir,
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
    return this.updateLocalPolicy({ reportingPaused: paused });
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
    const cryptoMat = await this.loadCryptoMaterial(config);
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
    this.saveSnapshot({
      ...snap,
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
    const cryptoMat = await this.loadCryptoMaterial(config);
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
    const cryptoMat = await this.loadCryptoMaterial(config);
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
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      return { slotQueue: [], serverTimeMs: Date.now() };
    }
    const res = await fetchAgentSlotQueue({ ctx: cryptoMat.syncCtx });
    this.saveSnapshot({ ...snap, slotQueue: res.slotQueue });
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
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can use the slot queue");
    }
    const res = await sendAgentSlotQueueAction({
      ctx: cryptoMat.syncCtx,
      ...input,
    });
    this.saveSnapshot({ ...snap, slotQueue: res.slotQueue });
    return res;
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
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || !config.familyId) {
      return { rooms: [], familyMembers: [] };
    }
    const raw = await fetchAgentChatRooms({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId,
    });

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
              keyVersion: r.keyVersion,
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

    return { rooms, familyMembers };
  }

  public async createChatRoomEncrypted(input: {
    roomName: string;
    memberAccountBlindIds: string[];
  }): Promise<{ ok: boolean; roomId: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kE2ee || !snap.activeAccountBlindId || !config.familyId) {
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
    return createAgentChatRoom({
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
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      return [];
    }
    const raw = await fetchAgentChatMessages({
      ctx: cryptoMat.syncCtx,
      roomId,
      accountBlindId: snap.activeAccountBlindId,
      limit,
    });
    const roomKey =
      opts?.roomKey ??
      (await deriveChatRoomKey(cryptoMat.kChatBase, roomId, keyVersion));
    const out: Array<RemoteChatMessageRecord & { text: string }> = [];
    for (const m of raw) {
      let text = "[已加密消息]";
      try {
        // `B-06`: `decryptE2eeBlob` tries fixed timeScope "0" first and falls back to `String(m.sentAtMs)` for legacy v0.3 messages!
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
    return out;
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
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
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
    const roomKey =
      input.roomKey ??
      (await deriveChatRoomKey(
        cryptoMat.kChatBase,
        input.roomId,
        input.keyVersion ?? 1,
      ));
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
    const cryptoMat = await this.loadCryptoMaterial(config);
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

    let localVaultCleared = false;
    if (config.familyId) {
      localVaultCleared = this.vault.deleteFamilyVault(config.familyId);
    }
    this.invalidateCryptoCache();

    // Reset local config back to Air-Gapped Local-Only Mode with a fresh device UUID (Cryptographic Shredding!)
    const freshConfig = LocalConfigSchema.parse({
      ...config,
      deviceId: randomUUID(),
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
  pluginDataDir: string;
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
}): Promise<QuotaStateSnapshot> {
  const runtime = new FamilyControlRuntime({
    pluginDataDir: opts.pluginDataDir,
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
      conversationId: opts.conversationId,
      leaseAction: opts.leaseAction ?? { op: "none" },
      inFlightReservedPpm: opts.inFlightReservedPpm,
    });
  } finally {
    runtime.close();
  }
}
