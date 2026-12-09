import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  checkWindowsAccountSwitchSafety,
  type SwitchSafetyCheckResult,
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
import { canRecordQuota } from "./quota-engine.ts";
import {
  LocalConfigSchema,
  QuotaStateSnapshotSchema,
  UiLocaleSchema,
  type AccountRuntimeMode,
  type LeaseAction,
  type LocalConfig,
  type OutboundAuditEntry,
  type OwnerSealedModelItem,
  type PendingGrantSummary,
  type QuotaStateSnapshot,
  type ReconciliationBucketStatus,
  type UiLocale,
} from "./schemas.ts";
import {
  createAgentChatRoom,
  enrollDeviceWithFamilyHub,
  FamilyHibernatingWsClient,
  fetchAgentChatMessages,
  fetchAgentChatRooms,
  fetchAgentGrants,
  issueAgentWebHandoff,
  sendAgentChatMessage,
  sendAgentGrantVote,
  sendQuotaOverrideRequest,
  sendSignedSelfErase,
  sendStatelessSyncPulse,
  type RemoteChatMessageRecord,
  type RemoteChatRoomSummary,
  type SyncTransportContext,
} from "./sync-client.ts";
import {
  LocalStateDatabase,
  scanBrainDirectoryIncremental,
  scanTranscriptIncremental,
} from "./transcript-scanner.ts";
import {
  getDefaultVaultProvider,
  type VaultProvider,
} from "./win32-dpapi.ts";
import {
  atomicWriteFileSync,
  ensureDirSync,
} from "./win32-fs-safe.ts";

export interface FamilyControlRuntimeOptions {
  readonly pluginDataDir: string;
  readonly localAppDataDir?: string;
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly vaultProvider?: VaultProvider;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly allowLocalhostHttp?: boolean;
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
  readonly softWarn80Ppm?: number;
  readonly sprintWarn95Ppm?: number;
  readonly hardBlock100Ppm?: number;
  readonly runawayLoopHardCapPpm?: number;
}

function createInitialQuotaSnapshot(config: LocalConfig): QuotaStateSnapshot {
  return QuotaStateSnapshotSchema.parse({
    schemaVersion: 2,
    locale: config.locale,
    updatedAtMs: Date.now(),
    lsVersion: null,
    mode: config.familyId && config.hubApiBaseUrl ? "signed_out" : "local_only",
    activeAccountBlindId: null,
    confirmedAccountFingerprint: null,
    pendingSwitch: false,
    zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
    economyTargetModel: config.economyTargetModel,
    swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
    softWarn80Ppm: config.softWarn80Ppm,
    sprintWarn95Ppm: config.sprintWarn95Ppm,
    hardBlock100Ppm: config.hardBlock100Ppm,
    runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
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
    unreadChatCount: 0,
  });
}

/**
 * Central User-Mode Runtime Orchestrator for `agy-family-control` (`packages/core/src/runtime.ts`).
 * Shared across `mcp-app` (`server.ts`) and detached lifecycle hook workers (`sync-detached.ts`).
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
  private knownPolicyRevision = 0;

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
    this.wsClient.disconnect();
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

  public loadOrCreateConfig(): LocalConfig {
    if (fs.existsSync(this.configPath)) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.configPath, "utf8"));
        return LocalConfigSchema.parse(raw);
      } catch {
        // Re-initialize corrupted config with preserved deviceId if extractable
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

  private async loadCryptoMaterial(config: LocalConfig): Promise<{
    kBlind: Awaited<ReturnType<typeof deriveSubkeysFromMasterKey>>["kBlind"] | null;
    kE2ee: Awaited<ReturnType<typeof deriveSubkeysFromMasterKey>>["kE2ee"] | null;
    kChatBase: Awaited<ReturnType<typeof deriveSubkeysFromMasterKey>>["kChatBase"] | null;
    devicePseudonymKey: Awaited<ReturnType<typeof deriveDevicePseudonymKey>>;
    syncCtx: SyncTransportContext | null;
  }> {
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

        const syncCtx: SyncTransportContext | null = config.hubApiBaseUrl
          ? {
              hubApiBaseUrl: config.hubApiBaseUrl,
              familyId: config.familyId,
              deviceId: config.deviceId,
              ed25519PrivateKey: edPriv,
              kE2ee: derived.kE2ee,
              auditFilePath: this.auditFilePath,
              allowLocalhostHttp: this.opts.allowLocalhostHttp,
              fetchImpl: this.opts.fetchImpl,
            }
          : null;

        return {
          kBlind: derived.kBlind,
          kE2ee: derived.kE2ee,
          kChatBase: derived.kChatBase,
          devicePseudonymKey,
          syncCtx,
        };
      }
    }

    // Pure Local Air-Gapped Mode deterministic device pseudonym key (never leaves machine)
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

    return {
      kBlind: null,
      kE2ee: null,
      kChatBase: null,
      devicePseudonymKey,
      syncCtx: null,
    };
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
   * Executes a full non-blocking local LS quota probe, incremental transcript scan, atomic `quota-state.json` write,
   * and stateless HTTP `/api/v1/sync/pulse` (strictly skipped with 0 network traffic in `PersonalBypass` / `LocalOnly`!).
   */
  public async refreshNow(opts?: {
    dryRunSync?: boolean;
    transcriptPath?: string;
    conversationId?: string;
    leaseAction?: LeaseAction;
  }): Promise<QuotaStateSnapshot> {
    const config = this.loadOrCreateConfig();
    const prevSnapshot = await this.getSnapshot();
    const lsOpts = this.getLsOptions();
    const cryptoMat = await this.loadCryptoMaterial(config);
    const stateDb = this.getStateDb();
    const nowMs = Date.now();

    const conn = await discoverLocalLanguageServer(lsOpts);
    let lsVersion = conn?.lsVersion ?? prevSnapshot.lsVersion;
    let buckets = prevSnapshot.buckets;
    let credits = prevSnapshot.credits;
    let mode: AccountRuntimeMode =
      config.familyId && config.hubApiBaseUrl ? prevSnapshot.mode : "local_only";
    let activeAccountBlindId = prevSnapshot.activeAccountBlindId;
    let confirmedFingerprint = prevSnapshot.confirmedAccountFingerprint;
    let pendingSwitch = prevSnapshot.pendingSwitch;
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

        if (!userStatus.signedIn || !userStatus.accountBlindId) {
          mode =
            config.familyId && config.hubApiBaseUrl
              ? "signed_out"
              : "local_only";
          activeAccountBlindId = null;
          confirmedFingerprint = null;
          this.wsClient.disconnect();
        } else {
          activeAccountBlindId = userStatus.accountBlindId;
          confirmedFingerprint = userStatus.storageConfirmedFingerprint;
          pendingSwitch = !canRecordQuota({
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
            this.wsClient.disconnect();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
          } else {
            if (mode === "local_only" || mode === "signed_out") {
              mode = "authorized_family";
            }
            if (!pendingSwitch) {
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

    const windowResetByBucketId = new Map<string, number>();
    for (const b of buckets) {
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
        nowMs,
      });
      if (dirRes.latestContextTokens > 0) {
        activeLocalContextTokens = dirRes.latestContextTokens;
        activeLocalCacheHitRatio = dirRes.latestCacheHitRatio;
      }
    }

    let myBucketBudgets = prevSnapshot.myBucketBudgets;
    let peerActiveLeases = prevSnapshot.peerActiveLeases;
    let reconciliation: ReconciliationBucketStatus[] = prevSnapshot.reconciliation ?? [];
    let pendingGrants: PendingGrantSummary[] = prevSnapshot.pendingGrants ?? [];
    let unreadChatCount = prevSnapshot.unreadChatCount ?? 0;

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

        const pulseOut = await sendStatelessSyncPulse({
          ctx: cryptoMat.syncCtx,
          mode,
          activeAccountBlindId,
          knownPolicyRevision: this.knownPolicyRevision,
          buckets,
          leaseAction: opts?.leaseAction ?? { op: "none" },
          ownerSealedModelBlobs,
          stateDb,
          dryRun: opts?.dryRunSync,
          nowMs,
        });

        if (pulseOut.response) {
          if (!pulseOut.response.accountMatched) {
            // Unmatched -> transition immediately to Personal Non-Family Physical Disconnect Bypass!
            mode = "personal_bypass";
            myBucketBudgets = [];
            peerActiveLeases = [];
            reconciliation = [];
            pendingGrants = [];
            unreadChatCount = 0;
            this.wsClient.disconnect();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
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
            if (typeof pulseOut.response.unreadChatCount === "number") {
              unreadChatCount = pulseOut.response.unreadChatCount;
            }
            if (
              pulseOut.response.adminPublicKeySpkiB64 &&
              pulseOut.response.adminPublicKeySpkiB64 !== config.adminPublicKeySpkiB64
            ) {
              this.saveConfig({
                ...config,
                adminPublicKeySpkiB64: pulseOut.response.adminPublicKeySpkiB64,
              });
            }
          }
        }
      } catch {
        // Offline / transient network error: fail-safe keep cached family policy & local optimistic rollup
      }
    } else if (mode === "personal_bypass" || mode === "local_only") {
      myBucketBudgets = [];
      peerActiveLeases = [];
      reconciliation = [];
      pendingGrants = [];
      unreadChatCount = 0;
      this.wsClient.disconnect();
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
      lsVersion,
      mode,
      activeAccountBlindId:
        mode === "personal_bypass" ? null : activeAccountBlindId,
      confirmedAccountFingerprint: confirmedFingerprint,
      pendingSwitch,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
      economyTargetModel: config.economyTargetModel,
      swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
      softWarn80Ppm: config.softWarn80Ppm,
      sprintWarn95Ppm: config.sprintWarn95Ppm,
      hardBlock100Ppm: config.hardBlock100Ppm,
      runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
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
      unreadChatCount,
      ...(activeLocalContextTokens !== undefined
        ? { activeLocalContextTokens }
        : {}),
      ...(activeLocalCacheHitRatio !== undefined
        ? { activeLocalCacheHitRatio }
        : {}),
    };

    return this.saveSnapshot(updatedSnapshot);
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

      this.saveConfig({
        ...config,
        familyId,
        hubApiBaseUrl: endpointUrl,
        dashboardBaseUrl: input.dashboardUrl?.trim() ?? config.dashboardBaseUrl,
      });

      await this.refreshNow();
      return { deviceId: config.deviceId, enrolled: true };
    } finally {
      derived.zeroizeMasterKey();
      kp.zeroizePrivateKey();
    }
  }

  public async checkSwitchSafety(opts?: {
    needConcurrentDualOpen?: boolean;
    locale?: UiLocale;
  }): Promise<SwitchSafetyCheckResult> {
    const config = this.loadOrCreateConfig();
    const lsOpts = this.getLsOptions();
    const conn = await discoverLocalLanguageServer(lsOpts);
    const snap = await this.getSnapshot();
    const locale: UiLocale = opts?.locale ?? snap.locale ?? config.locale ?? "zh-CN";
    return checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: snap.peerActiveLeases,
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

  public async listGrantsDecrypted(): Promise<
    Array<PendingGrantSummary & { reasonText: string | null }>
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
    const out: Array<PendingGrantSummary & { reasonText: string | null }> = [];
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
      out.push({ ...g, reasonText });
    }
    this.saveSnapshot({ ...snap, pendingGrants: grants, updatedAtMs: Date.now() });
    return out;
  }

  public async voteOnGrant(input: {
    grantId: string;
    vote: "approve" | "reject";
  }): Promise<{
    ok: boolean;
    grantId: string;
    status: string;
    approveCount: number;
    rejectCount: number;
    requiredApprovals: number;
    eligibleVoterCount: number;
  }> {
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
    const roomKey = await deriveChatRoomKey(cryptoMat.kChatBase, roomId, keyVersion);
    const out: Array<RemoteChatMessageRecord & { text: string }> = [];
    for (const m of raw) {
      let text = "[已加密消息]";
      try {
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
  }): Promise<{ ok: boolean; msgId: string }> {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      throw new Error("Family hub enrollment required to send chat message");
    }
    const cleanText = input.text.trim().slice(0, 500);
    if (!cleanText) {
      throw new Error("Message text cannot be empty");
    }
    const msgId = randomUUID();
    const sentAtMs = Date.now();
    const roomKey = await deriveChatRoomKey(
      cryptoMat.kChatBase,
      input.roomId,
      input.keyVersion ?? 1,
    );
    const e2eeBodyBlob = await encryptE2eeBlob(
      roomKey,
      { text: cleanText },
      {
        familyId: config.familyId,
        recordType: "chat_msg",
        roomId: input.roomId,
        msgId,
        sentAtMs,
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

  public async issueWebHandoffLink(): Promise<{ url: string; expiresAtMs: number }> {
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
    return {
      url: `${base}/#handoff=${encodeURIComponent(issued.handoffToken)}&family=${encodeURIComponent(config.familyId ?? "")}`,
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

  public async selfEraseAndLeaveFamily(): Promise<{
    remoteErased: boolean;
    localVaultCleared: boolean;
  }> {
    const config = this.loadOrCreateConfig();
    const cryptoMat = await this.loadCryptoMaterial(config);
    this.wsClient.disconnect();

    let remoteErased = false;
    if (cryptoMat.syncCtx) {
      try {
        const res = await sendSignedSelfErase({ ctx: cryptoMat.syncCtx });
        remoteErased = res.remoteErased;
      } catch {
        remoteErased = false;
      }
    }

    let localVaultCleared = false;
    if (config.familyId) {
      localVaultCleared = this.vault.deleteFamilyVault(config.familyId);
    }

    // Reset local config back to Air-Gapped Local-Only Mode with a fresh device UUID (Cryptographic Shredding!)
    const freshConfig = LocalConfigSchema.parse({
      ...config,
      deviceId: randomUUID(),
      familyId: null,
      hubApiBaseUrl: null,
      dashboardBaseUrl: null,
    });
    this.saveConfig(freshConfig);

    const stateDb = this.getStateDb();
    stateDb.db.exec("DELETE FROM outbound_events_queue;");

    this.saveSnapshot(createInitialQuotaSnapshot(freshConfig));
    return { remoteErased, localVaultCleared };
  }
}

/**
 * Detached background entrypoint called by `Stop` (`fullyIdle: true`) and throttled `PostInvocation` hooks (`docs/03` §2.2).
 */
export async function runDetachedSync(opts: {
  pluginDataDir: string;
  localAppDataDir?: string;
  transcriptPath?: string;
  conversationId?: string;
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
  });
  try {
    return await runtime.refreshNow({
      transcriptPath: opts.transcriptPath,
      conversationId: opts.conversationId,
      leaseAction: { op: "release" },
    });
  } finally {
    runtime.close();
  }
}
