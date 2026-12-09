import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertZeroForbiddenOutboundData,
  atomicWriteFileSync,
  auditedFetch,
  computeEffectiveMemberBudget,
  deriveFamilyKeys,
  deriveSubkeysFromMasterKey,
  DeviceEnrollRequestSchema,
  encryptE2eeBlob,
  ensureDirSync,
  FamilyControlRuntime,
  generateDeviceEd25519KeyPair,
  getDefaultVaultProvider,
  importEd25519PrivateKeyFromPkcs8,
  LocalConfigSchema,
  PPM_SCALE,
  QuotaOverrideRequestOutboundSchema,
  QuotaStateSnapshotSchema,
  readRecentOutboundAuditEntries,
  recordOutboundAudit,
  signCanonicalRequest,
  SyncPulseRequestSchema,
  weeklyPaceSummary,
  withWindowsFsRetrySync,
  type LocalConfig,
  type OutboundAuditEntry,
  type QuotaStateSnapshot,
  type SyncPulseRequest,
  type VaultProvider,
} from "@agy-family-control/core";
import type {
  EnrollFamilyHubInput,
  EnrollFamilyHubResult,
  LocalPolicyPatch,
  OutboundAuditLogReport,
  PanelTabId,
  RequestQuotaOverrideInput,
  RequestQuotaOverrideResult,
  RuntimeAdapter,
  SelfEraseResult,
  SwitchSafetyReport,
  UiAppViewState,
  UiBudgetFloorBarView,
  UiHubStatusView,
  UiPaceBadge,
  UiPolicyStateView,
  UiWeeklyPaceView,
} from "./types.ts";

export interface RuntimeAdapterOptions {
  pluginDataDir?: string;
  localAppDataDir?: string;
  vaultProvider?: VaultProvider;
  fetchImpl?: typeof globalThis.fetch;
  allowLocalhostHttp?: boolean;
}

const DEFAULT_PLACEHOLDER_BLIND_ID = "0".repeat(64);
const DEFAULT_DRY_RUN_FAMILY_ID = "00000000-0000-4000-8000-000000000000";

export function resolveRuntimeDirectories(
  opts?: Pick<RuntimeAdapterOptions, "pluginDataDir" | "localAppDataDir">,
  env: NodeJS.ProcessEnv = process.env,
): { pluginDataDir: string; localAppDataDir: string; auditFilePath: string } {
  const home = os.homedir();
  const pluginDataDir = path.resolve(
    opts?.pluginDataDir ||
      env.AGY_FC_PLUGIN_DATA ||
      env.PLUGIN_DATA ||
      path.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control"),
  );
  const localAppDataDir = path.resolve(
    opts?.localAppDataDir ||
      env.LOCALAPPDATA ||
      path.join(home, "AppData", "Local"),
  );
  const auditFilePath = path.join(
    localAppDataDir,
    "agy-family-control",
    "audit",
    "outbound-audit.jsonl",
  );
  return { pluginDataDir, localAppDataDir, auditFilePath };
}

export function createDefaultQuotaSnapshot(
  config: LocalConfig,
  nowMs: number = Date.now(),
): QuotaStateSnapshot {
  const fiveHoursLater = nowMs + 5 * 3_600_000;
  const fiveDaysLater = nowMs + 5 * 86_400_000;
  return QuotaStateSnapshotSchema.parse({
    schemaVersion: 2,
    updatedAtMs: nowMs,
    lsVersion: null,
    mode: config.familyId && config.hubApiBaseUrl ? "authorized_family" : "local_only",
    activeAccountBlindId: null,
    confirmedAccountFingerprint: null,
    pendingSwitch: false,
    zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
    economyAutopilotEnabled: config.economyAutopilotEnabled,
    economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
    economyTargetModel: config.economyTargetModel,
    swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
    softWarn80Ppm: config.softWarn80Ppm,
    sprintWarn95Ppm: config.sprintWarn95Ppm,
    hardBlock100Ppm: config.hardBlock100Ppm,
    runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
    credits: null,
    buckets: [
      {
        bucketId: "gemini-5h",
        displayName: "Gemini Pro & Flash (5h)",
        groupName: "Gemini",
        window: "5h",
        remainingFraction: 1,
        remainingPpm: PPM_SCALE,
        resetTimeIso: new Date(fiveHoursLater).toISOString(),
        resetAtMs: fiveHoursLater,
        untouched: true,
        likelyReset: false,
      },
      {
        bucketId: "gemini-weekly",
        displayName: "Gemini Pro & Flash (7d)",
        groupName: "Gemini",
        window: "7d",
        remainingFraction: 1,
        remainingPpm: PPM_SCALE,
        resetTimeIso: new Date(fiveDaysLater).toISOString(),
        resetAtMs: fiveDaysLater,
        untouched: true,
        likelyReset: false,
      },
      {
        bucketId: "3p-5h",
        displayName: "Claude & 3P Models (5h)",
        groupName: "Claude / 3P",
        window: "5h",
        remainingFraction: 1,
        remainingPpm: PPM_SCALE,
        resetTimeIso: new Date(fiveHoursLater).toISOString(),
        resetAtMs: fiveHoursLater,
        untouched: true,
        likelyReset: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude & 3P Models (7d)",
        groupName: "Claude / 3P",
        window: "7d",
        remainingFraction: 1,
        remainingPpm: PPM_SCALE,
        resetTimeIso: new Date(fiveDaysLater).toISOString(),
        resetAtMs: fiveDaysLater,
        untouched: true,
        likelyReset: false,
      },
    ],
    myBucketBudgets: [
      {
        bucketId: "gemini-5h",
        windowResetAtMs: fiveHoursLater,
        allocatedPpm: 250_000,
        burstMaxPpm: 500_000,
        approvedExtraPpm: 0,
        myUsedPpm: 0,
        poolOfficialRemainingPpm: PPM_SCALE,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
      {
        bucketId: "3p-5h",
        windowResetAtMs: fiveHoursLater,
        allocatedPpm: 250_000,
        burstMaxPpm: 500_000,
        approvedExtraPpm: 0,
        myUsedPpm: 0,
        poolOfficialRemainingPpm: PPM_SCALE,
        elasticFrozen: false,
        hardBlockEnabled: true,
      },
    ],
    peerActiveLeases: [],
  });
}

export function loadOrCreateLocalConfig(pluginDataDir: string): LocalConfig {
  const configPath = path.join(pluginDataDir, "config.json");
  if (fs.existsSync(configPath)) {
    try {
      const raw = JSON.parse(
        withWindowsFsRetrySync(() => fs.readFileSync(configPath, "utf8")),
      ) as unknown;
      return LocalConfigSchema.parse(raw);
    } catch {
      // Recover safely if config was corrupted
    }
  }
  const fresh = LocalConfigSchema.parse({
    schemaVersion: 2,
    deviceId: randomUUID(),
  });
  ensureDirSync(pluginDataDir);
  atomicWriteFileSync(configPath, JSON.stringify(fresh, null, 2));
  return fresh;
}

export function saveLocalConfig(
  pluginDataDir: string,
  config: LocalConfig,
): LocalConfig {
  const validated = LocalConfigSchema.parse(config);
  const configPath = path.join(pluginDataDir, "config.json");
  atomicWriteFileSync(configPath, JSON.stringify(validated, null, 2));
  return validated;
}

/**
 * Self-contained local RuntimeAdapter fallback reading/writing `${PLUGIN_DATA}/quota-state.json`
 * and `${PLUGIN_DATA}/config.json` directly when `@agy-family-control/core` `FamilyControlRuntime`
 * is either not yet built or running in isolated test/air-gapped mode.
 */
export class FallbackLocalRuntimeAdapter implements RuntimeAdapter {
  public readonly pluginDataDir: string;
  public readonly localAppDataDir: string;
  public readonly auditFilePath: string;
  private readonly vaultProvider: VaultProvider;
  private readonly fetchImpl?: typeof globalThis.fetch;
  private readonly allowLocalhostHttp: boolean;

  constructor(opts?: RuntimeAdapterOptions) {
    const dirs = resolveRuntimeDirectories(opts);
    this.pluginDataDir = dirs.pluginDataDir;
    this.localAppDataDir = dirs.localAppDataDir;
    this.auditFilePath = dirs.auditFilePath;
    this.vaultProvider = opts?.vaultProvider ?? getDefaultVaultProvider();
    this.fetchImpl = opts?.fetchImpl;
    this.allowLocalhostHttp = Boolean(opts?.allowLocalhostHttp);
  }

  private get quotaStatePath(): string {
    return path.join(this.pluginDataDir, "quota-state.json");
  }

  public async getSnapshot(): Promise<QuotaStateSnapshot> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    if (fs.existsSync(this.quotaStatePath)) {
      try {
        const raw = JSON.parse(
          withWindowsFsRetrySync(() =>
            fs.readFileSync(this.quotaStatePath, "utf8"),
          ),
        ) as unknown;
        return QuotaStateSnapshotSchema.parse(raw);
      } catch {
        // Fall through to fresh snapshot
      }
    }
    const initial = createDefaultQuotaSnapshot(config);
    atomicWriteFileSync(this.quotaStatePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  public async refreshNow(opts?: {
    dryRunSync?: boolean;
  }): Promise<QuotaStateSnapshot> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const prev = await this.getSnapshot();
    const nowMs = Date.now();
    const next: QuotaStateSnapshot = QuotaStateSnapshotSchema.parse({
      ...prev,
      updatedAtMs: nowMs,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
      economyAutopilotEnabled: config.economyAutopilotEnabled,
      economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
      economyTargetModel: config.economyTargetModel,
      swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
    });
    atomicWriteFileSync(this.quotaStatePath, JSON.stringify(next, null, 2));

    if (opts?.dryRunSync) {
      const envelope = buildDryRunPulseEnvelope(next, config, nowMs);
      const baseUrl = config.hubApiBaseUrl || "https://agy-api.example.com";
      await auditedFetch({
        url: `${baseUrl.replace(/\/+$/, "")}/api/v1/sync/pulse`,
        method: "POST",
        payload: envelope,
        schema: SyncPulseRequestSchema,
        dryRun: true,
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.allowLocalhostHttp,
      });
    }

    return next;
  }

  public async updateLocalPolicy(
    patch: LocalPolicyPatch,
  ): Promise<QuotaStateSnapshot> {
    const currentConfig = loadOrCreateLocalConfig(this.pluginDataDir);
    const currentSnap = await this.getSnapshot();

    const nextZeroCredit =
      patch.zeroCreditBurnEnabled ?? currentConfig.zeroCreditBurnEnabled;
    const nextPreflightPpm =
      patch.longTaskGuardEnabled === undefined
        ? currentConfig.swarmPreflightMinRemainingPpm
        : patch.longTaskGuardEnabled
          ? Math.max(200_000, currentConfig.swarmPreflightMinRemainingPpm || 200_000)
          : 0;
    const nextAutoDowngrade =
      patch.autoDowngradeSwarmModel ?? currentConfig.economyAutopilotEnabled;
    const nextFallbackModel =
      patch.fallbackModel && patch.fallbackModel.trim().length > 0
        ? patch.fallbackModel.trim().slice(0, 128)
        : currentConfig.economyTargetModel;
    const nextTier3 =
      patch.switchTier3ExperimentalEnabled ??
      currentConfig.experimentalLocalColdVaultSwap;

    const updatedConfig = saveLocalConfig(this.pluginDataDir, {
      ...currentConfig,
      zeroCreditBurnEnabled: nextZeroCredit,
      swarmPreflightMinRemainingPpm: nextPreflightPpm,
      economyAutopilotEnabled: nextAutoDowngrade,
      economyTargetModel: nextFallbackModel,
      experimentalLocalColdVaultSwap: nextTier3,
    });

    const updatedSnap = QuotaStateSnapshotSchema.parse({
      ...currentSnap,
      updatedAtMs: Date.now(),
      zeroCreditBurnEnabled: updatedConfig.zeroCreditBurnEnabled,
      swarmPreflightMinRemainingPpm: updatedConfig.swarmPreflightMinRemainingPpm,
      economyAutopilotEnabled: updatedConfig.economyAutopilotEnabled,
      economyTargetModel: updatedConfig.economyTargetModel,
    });
    atomicWriteFileSync(
      this.quotaStatePath,
      JSON.stringify(updatedSnap, null, 2),
    );
    return updatedSnap;
  }

  public async enrollFamilyHub(
    input: EnrollFamilyHubInput,
  ): Promise<EnrollFamilyHubResult> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const familyId = input.familyId.trim().toLowerCase();
    const endpointUrl = input.endpointUrl.trim().replace(/\/+$/, "");

    const derivedKeys = await deriveFamilyKeys(input.familyPasskey, familyId);
    const kp = await generateDeviceEd25519KeyPair();

    try {
      this.vaultProvider.saveFamilyVault(familyId, {
        kMasterRaw: derivedKeys.kMasterRaw,
        ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
        createdAtMs: Date.now(),
      });

      let e2eeDeviceLabel: string | null = null;
      if (input.deviceLabel && input.deviceLabel.trim().length > 0) {
        e2eeDeviceLabel = await encryptE2eeBlob(
          derivedKeys.kE2ee,
          { label: input.deviceLabel.trim().slice(0, 64) },
          {
            familyId,
            recordType: "device_label",
            deviceId: config.deviceId,
          },
        );
      }

      const enrollPayload = DeviceEnrollRequestSchema.parse({
        enrollmentCode: input.enrollmentCode.trim(),
        deviceId: config.deviceId,
        publicKeySpkiB64: kp.publicKeySpkiB64,
        ...(e2eeDeviceLabel ? { e2eeDeviceLabel } : {}),
      });

      const res = await auditedFetch({
        url: `${endpointUrl}/api/v1/agent/enroll`,
        method: "POST",
        payload: enrollPayload,
        schema: DeviceEnrollRequestSchema,
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.allowLocalhostHttp,
        fetchImpl: this.fetchImpl,
      });

      if (!res.response || !res.response.ok) {
        this.vaultProvider.deleteFamilyVault(familyId);
        const code = res.response ? res.response.status : "NO_RESPONSE";
        throw new Error(`Hub enrollment rejected (HTTP ${code})`);
      }

      saveLocalConfig(this.pluginDataDir, {
        ...config,
        familyId,
        hubApiBaseUrl: endpointUrl,
      });

      const snap = await this.getSnapshot();
      const updatedSnap = QuotaStateSnapshotSchema.parse({
        ...snap,
        updatedAtMs: Date.now(),
        mode: snap.mode === "local_only" ? "authorized_family" : snap.mode,
      });
      atomicWriteFileSync(
        this.quotaStatePath,
        JSON.stringify(updatedSnap, null, 2),
      );

      return { deviceId: config.deviceId, enrolled: true };
    } finally {
      derivedKeys.zeroizeMasterKey();
      kp.zeroizePrivateKey();
    }
  }

  public async checkSwitchSafety(): Promise<SwitchSafetyReport> {
    const snap = await this.getSnapshot();
    const nowMs = Date.now();
    const presenceDir = path.join(
      os.homedir(),
      ".gemini",
      "antigravity",
      "presence",
    );
    let activePresenceLocks = 0;
    if (fs.existsSync(presenceDir)) {
      try {
        activePresenceLocks = fs
          .readdirSync(presenceDir)
          .filter((name) => name.toLowerCase().endsWith(".lock")).length;
      } catch {
        activePresenceLocks = 0;
      }
    }

    const peerActiveLeases = snap.peerActiveLeases.filter(
      (lease) => lease.expiresAtMs > nowMs,
    ).length;

    const blockers: string[] = [];
    if (snap.pendingSwitch) {
      blockers.push(
        "Account transition is currently pending identity confirmation (canRecordQuota guard active).",
      );
    }
    if (activePresenceLocks > 0) {
      blockers.push(
        `${activePresenceLocks} active Antigravity session presence lock(s) detected; wait for running turns to settle.`,
      );
    }
    if (peerActiveLeases > 0) {
      blockers.push(
        `${peerActiveLeases} active family shared /swarm or /goal lease(s) currently running on this pool.`,
      );
    }

    const tier1Ready = activePresenceLocks === 0 && !snap.pendingSwitch;
    const safeToSwitch = tier1Ready && peerActiveLeases === 0;
    const recommendedTier: 1 | 2 | 3 = safeToSwitch ? 1 : 2;

    const steps: string[] = safeToSwitch
      ? [
          "1. Confirm all editor tabs have finished streaming and Stop hook synced the latest turn.",
          "2. Open Antigravity Account menu -> click official Sign Out, then Sign In with your target Google account.",
          "3. If switching to a personal non-family account, agy-family-control enters 0-second Personal Bypass (0 network bytes).",
        ]
      : [
          "1. Wait for active agent turns / presence locks to clear before signing out in this Windows session.",
          "2. Need both accounts active simultaneously? Use Tier 2: switch to a second Windows 10/11 OS local user account (Win + L) or separate WSL2 profile.",
          "3. Never hot-swap state.vscdb or Chromium cookies while Antigravity.exe or language_server_windows_x64.exe is running.",
        ];

    return {
      safeToSwitch,
      tier1Ready,
      activeLocalConversations: 0,
      activeChildConversations: 0,
      activePresenceLocks,
      peerActiveLeases,
      blockers,
      recommendedTier,
      steps,
    };
  }

  public async requestQuotaOverride(
    input: RequestQuotaOverrideInput,
  ): Promise<RequestQuotaOverrideResult> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const snap = await this.getSnapshot();
    const grantId = randomUUID();
    const nowMs = Date.now();
    const targetBucket = snap.buckets.find((b) => b.bucketId === input.bucketId);
    const windowResetAtMs = targetBucket?.resetAtMs ?? nowMs + 5 * 3_600_000;

    if (!config.familyId || !config.hubApiBaseUrl) {
      return {
        requested: false,
        message:
          "Currently in Air-Gapped Local Mode. Enroll in a Family E2EE Hub first to submit remote quota override requests.",
      };
    }

    const accountBlindId =
      snap.activeAccountBlindId ?? DEFAULT_PLACEHOLDER_BLIND_ID;
    const vaultSecrets = this.vaultProvider.loadFamilyVault(config.familyId);
    if (!vaultSecrets) {
      return {
        requested: false,
        message:
          "Local Win32 DPAPI family vault key not found. Please re-enroll this device.",
      };
    }

    const subkeys = await deriveSubkeysFromMasterKey(
      vaultSecrets.kMasterRaw,
      config.familyId,
    );
    const privKey = await importEd25519PrivateKeyFromPkcs8(
      vaultSecrets.ed25519PrivateKeyPkcs8,
    );

    try {
      let e2eeReasonBlob: string | null = null;
      if (input.reason && input.reason.trim().length > 0) {
        e2eeReasonBlob = await encryptE2eeBlob(
          subkeys.kE2ee,
          { reason: input.reason.trim().slice(0, 240) },
          {
            familyId: config.familyId,
            recordType: "grant_note",
            grantId,
            accountBlindId,
            windowResetAtMs,
          },
        );
      }

      const payload = QuotaOverrideRequestOutboundSchema.parse({
        grantId,
        familyId: config.familyId,
        accountBlindId,
        bucketId: input.bucketId,
        windowResetAtMs,
        requestedExtraPpm: input.extraPpm,
        e2eeReasonBlob,
      });
      const rawBody = JSON.stringify(payload);
      const pathAndQuery = "/api/v1/agent/grant-request";
      const signed = await signCanonicalRequest({
        privateKey: privKey,
        deviceId: config.deviceId,
        method: "POST",
        pathAndQuery,
        rawBody,
      });

      const res = await auditedFetch({
        url: `${config.hubApiBaseUrl.replace(/\/+$/, "")}${pathAndQuery}`,
        method: "POST",
        payload,
        schema: QuotaOverrideRequestOutboundSchema,
        headers: { ...signed.headers },
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.allowLocalhostHttp,
        fetchImpl: this.fetchImpl,
      });

      if (!res.response || !res.response.ok) {
        return {
          requested: false,
          grantId,
          message: `Hub returned HTTP ${res.response ? res.response.status : "offline"} when submitting grant request.`,
        };
      }

      return {
        requested: true,
        grantId,
        message: `Submitted E2EE temporary override (+${(input.extraPpm / 10_000).toFixed(0)}%) for ${input.bucketId}.`,
      };
    } finally {
      subkeys.zeroizeMasterKey();
    }
  }

  public async readOutboundAuditLog(
    limit: number = 25,
  ): Promise<OutboundAuditLogReport> {
    const entries = readRecentOutboundAuditEntries({
      auditFilePath: this.auditFilePath,
      limit,
    });
    let totalBytes = 0;
    const backupPath = `${this.auditFilePath.replace(/\.jsonl$/i, "")}.1.jsonl`;
    for (const candidate of [this.auditFilePath, backupPath]) {
      if (fs.existsSync(candidate)) {
        try {
          totalBytes += fs.statSync(candidate).size;
        } catch {
          // ignore transient stat error
        }
      }
    }
    return {
      entries,
      totalBytes,
      auditFilePath: this.auditFilePath,
    };
  }

  public async selfEraseAndLeaveFamily(): Promise<SelfEraseResult> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    let remoteErased = false;
    let localVaultCleared = false;

    if (config.familyId) {
      const vaultSecrets = this.vaultProvider.loadFamilyVault(config.familyId);
      if (vaultSecrets && config.hubApiBaseUrl) {
        try {
          const privKey = await importEd25519PrivateKeyFromPkcs8(
            vaultSecrets.ed25519PrivateKeyPkcs8,
          );
          const pathAndQuery = "/api/v1/agent/self-erase";
          const signed = await signCanonicalRequest({
            privateKey: privKey,
            deviceId: config.deviceId,
            method: "DELETE",
            pathAndQuery,
            rawBody: "",
          });
          const res = await auditedFetch({
            url: `${config.hubApiBaseUrl.replace(/\/+$/, "")}${pathAndQuery}`,
            method: "DELETE",
            headers: { ...signed.headers },
            auditFilePath: this.auditFilePath,
            allowLocalhostHttp: this.allowLocalhostHttp,
            fetchImpl: this.fetchImpl,
          });
          remoteErased = Boolean(res.response && res.response.ok);
        } catch {
          remoteErased = false;
        }
      }
      localVaultCleared = this.vaultProvider.deleteFamilyVault(config.familyId);
    }

    const clearedConfig = saveLocalConfig(this.pluginDataDir, {
      ...config,
      familyId: null,
      hubApiBaseUrl: null,
      dashboardBaseUrl: null,
    });
    const currentSnap = await this.getSnapshot();
    const airGappedSnap = QuotaStateSnapshotSchema.parse({
      ...currentSnap,
      updatedAtMs: Date.now(),
      mode: "local_only",
      activeAccountBlindId: null,
      confirmedAccountFingerprint: null,
      peerActiveLeases: [],
    });
    atomicWriteFileSync(
      this.quotaStatePath,
      JSON.stringify(airGappedSnap, null, 2),
    );
    void clearedConfig;

    return { remoteErased, localVaultCleared };
  }
}

/**
 * Instantiates `FamilyControlRuntime` directly from `@agy-family-control/core`
 * (bundled inside `dist/mcp-app/server.mjs` for zero-`node_modules` standalone installs).
 */
export async function createDefaultRuntimeAdapter(
  opts?: RuntimeAdapterOptions,
): Promise<RuntimeAdapter> {
  const dirs = resolveRuntimeDirectories(opts);
  return new FamilyControlRuntime({
    pluginDataDir: dirs.pluginDataDir,
    localAppDataDir: dirs.localAppDataDir,
    vaultProvider: opts?.vaultProvider,
    fetchImpl: opts?.fetchImpl,
    allowLocalhostHttp: opts?.allowLocalhostHttp,
  });
}

// ============================================================================
// Dry-Run Envelope & Sanitized View-Model Builders
// ============================================================================

export function buildDryRunPulseEnvelope(
  snapshot: QuotaStateSnapshot,
  config: LocalConfig,
  nowMs: number = Date.now(),
): SyncPulseRequest {
  const minuteMs = Math.floor(nowMs / 60_000) * 60_000;
  const envelope: SyncPulseRequest = SyncPulseRequestSchema.parse({
    schemaVersion: 2,
    familyId: config.familyId ?? DEFAULT_DRY_RUN_FAMILY_ID,
    activeAccountBlindId:
      snapshot.activeAccountBlindId ?? DEFAULT_PLACEHOLDER_BLIND_ID,
    knownPolicyRevision: 1,
    quotaSample: {
      sampledAtMinuteMs: minuteMs,
      buckets: snapshot.buckets.slice(0, 32).map((b) => ({
        bucketId: b.bucketId,
        remainingPpm: b.remainingPpm,
        resetAtMs: b.resetAtMs,
      })),
    },
    leaseAction: {
      op: "none",
    },
    eventsBatch: [],
  });
  assertZeroForbiddenOutboundData(envelope, "$.dryRunPulse");
  return envelope;
}

export async function generateDryRunPreview(params: {
  runtime: RuntimeAdapter;
  pluginDataDir: string;
  auditFilePath: string;
}): Promise<NonNullable<UiAppViewState["dryRunPreview"]>> {
  const snapshot = await params.runtime.refreshNow({ dryRunSync: true });
  const config = loadOrCreateLocalConfig(params.pluginDataDir);
  const audit = await params.runtime.readOutboundAuditLog(10);

  const latestDryRun = audit.entries.find(
    (e) =>
      e.dryRun &&
      e.endpointPath === "/api/v1/sync/pulse" &&
      SyncPulseRequestSchema.safeParse(e.payload).success,
  );

  if (latestDryRun) {
    const parsed = SyncPulseRequestSchema.parse(latestDryRun.payload);
    return {
      generatedAtMs: latestDryRun.timestampMs,
      byteLength: latestDryRun.byteLength,
      endpointPath: latestDryRun.endpointPath,
      envelope: parsed,
    };
  }

  // When runtime is in Air-Gapped Local Mode and skipped writing an audit entry, record a verified dry-run preview
  const nowMs = Date.now();
  const envelope = buildDryRunPulseEnvelope(snapshot, config, nowMs);
  const serialized = JSON.stringify(envelope);
  const byteLength = Buffer.byteLength(serialized, "utf8");
  const baseUrl = (config.hubApiBaseUrl || "https://agy-api.example.com").replace(
    /\/+$/,
    "",
  );
  recordOutboundAudit(
    {
      timestampMs: nowMs,
      method: "POST",
      url: `${baseUrl}/api/v1/sync/pulse`,
      endpointPath: "/api/v1/sync/pulse",
      byteLength,
      dryRun: true,
      statusCode: null,
      schemaValidated: true,
      payload: envelope,
    },
    { auditFilePath: params.auditFilePath },
  );

  return {
    generatedAtMs: nowMs,
    byteLength,
    endpointPath: "/api/v1/sync/pulse",
    envelope,
  };
}

function mapWeeklyPaceBadge(
  status: "untouched" | "early" | "steady" | "fast" | "surplus",
  willExhaustEarly: boolean,
): UiPaceBadge {
  if (status === "fast" || willExhaustEarly) {
    return "Overburn";
  }
  if (status === "surplus" || status === "untouched") {
    return "Ahead";
  }
  return "On Track";
}

function maskUuidShort(uuid: string | null): string | null {
  if (!uuid) {
    return null;
  }
  const clean = uuid.trim();
  if (clean.length < 12) {
    return clean;
  }
  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

export function verifyAuditEntriesZeroPii(
  entries: readonly OutboundAuditEntry[],
): { verified: boolean; checkedCount: number; violationDetail: string | null } {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    try {
      assertZeroForbiddenOutboundData(entry.payload, `$.entries[${i}].payload`);
    } catch (err) {
      return {
        verified: false,
        checkedCount: i + 1,
        violationDetail: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return {
    verified: true,
    checkedCount: entries.length,
    violationDetail: null,
  };
}

export async function buildUiAppViewState(params: {
  runtime: RuntimeAdapter;
  pluginDataDir: string;
  activeTab?: PanelTabId;
  dryRunPreview?: UiAppViewState["dryRunPreview"];
  snapshotOverride?: QuotaStateSnapshot;
}): Promise<UiAppViewState> {
  const nowMs = Date.now();
  const config = loadOrCreateLocalConfig(params.pluginDataDir);
  const [snapshot, switchSafety, auditLog] = await Promise.all([
    params.snapshotOverride
      ? Promise.resolve(params.snapshotOverride)
      : params.runtime.getSnapshot(),
    params.runtime.checkSwitchSafety(),
    params.runtime.readOutboundAuditLog(20),
  ]);

  const weeklyBuckets = snapshot.buckets.filter(
    (b) => b.window === "7d" || b.bucketId.includes("weekly"),
  );
  const weeklyPace: UiWeeklyPaceView[] = weeklyBuckets.map((b) => {
    const pace = weeklyPaceSummary({
      remainingPpm: b.remainingPpm,
      resetAtMs: b.resetAtMs,
      nowMs,
    });
    return {
      bucketId: b.bucketId,
      displayName: b.displayName,
      badge: mapWeeklyPaceBadge(pace.status, pace.willExhaustEarly),
      rawStatus: pace.status,
      remainingPct: Number((pace.remainingFraction * 100).toFixed(1)),
      usedPct: Number((pace.usedFraction * 100).toFixed(1)),
      elapsedPct: Number((pace.elapsedFraction * 100).toFixed(1)),
      paceDeltaPct: Number((pace.paceDeltaFraction * 100).toFixed(1)),
      daysUntilReset: Number(pace.daysUntilReset.toFixed(2)),
      dailyBudgetPct: Number((pace.dailyBudgetFraction * 100).toFixed(1)),
      projectedDaysLeft:
        pace.projectedDaysLeft !== null
          ? Number(pace.projectedDaysLeft.toFixed(1))
          : null,
      willExhaustEarly: pace.willExhaustEarly,
    };
  });

  const memberBars: UiBudgetFloorBarView[] = snapshot.myBucketBudgets.map(
    (mb) => {
      const liveBucket = snapshot.buckets.find(
        (b) => b.bucketId === mb.bucketId,
      );
      const poolRem =
        mb.poolOfficialRemainingPpm ?? liveBucket?.remainingPpm ?? null;
      const eff = computeEffectiveMemberBudget({
        allocatedPpm: mb.allocatedPpm,
        burstMaxPpm: mb.burstMaxPpm,
        approvedExtraPpm: mb.approvedExtraPpm,
        myUsedPpm: mb.myUsedPpm,
        poolOfficialRemainingPpm: poolRem,
      });
      return {
        bucketId: mb.bucketId,
        allocatedPct: Number((mb.allocatedPpm / 10_000).toFixed(1)),
        burstMaxPct: Number((mb.burstMaxPpm / 10_000).toFixed(1)),
        approvedExtraPct: Number((mb.approvedExtraPpm / 10_000).toFixed(1)),
        effectiveCeilingPct: Number((eff.effectiveCeilingPpm / 10_000).toFixed(1)),
        myUsedOfPoolPct: Number((mb.myUsedPpm / 10_000).toFixed(1)),
        utilizationOfCeilingPct: Number(
          (eff.utilizationPpm / 10_000).toFixed(1),
        ),
        poolOfficialRemainingPct:
          poolRem !== null ? Number((poolRem / 10_000).toFixed(1)) : null,
        elasticFrozen: eff.elasticFrozen || mb.elasticFrozen,
        hardBlockEnabled: mb.hardBlockEnabled,
        windowResetAtMs: mb.windowResetAtMs,
      };
    },
  );

  const activePeerLeases = snapshot.peerActiveLeases.filter(
    (l) => l.expiresAtMs > nowMs,
  );

  const policy: UiPolicyStateView = {
    zeroCreditBurnEnabled: snapshot.zeroCreditBurnEnabled,
    longTaskGuardEnabled: snapshot.swarmPreflightMinRemainingPpm > 0,
    swarmPreflightMinRemainingPpm: snapshot.swarmPreflightMinRemainingPpm,
    autoDowngradeSwarmModel: snapshot.economyAutopilotEnabled,
    fallbackModel: snapshot.economyTargetModel,
    economyAutoActivateBelowPpm: snapshot.economyAutoActivateBelowPpm,
    switchTier3ExperimentalEnabled: config.experimentalLocalColdVaultSwap,
  };

  let endpointOrigin: string | null = null;
  if (config.hubApiBaseUrl) {
    try {
      endpointOrigin = new URL(config.hubApiBaseUrl).origin;
    } catch {
      endpointOrigin = null;
    }
  }

  const enrolled = Boolean(config.familyId && endpointOrigin);
  const hub: UiHubStatusView = {
    enrolled,
    airGapped: !enrolled || snapshot.mode === "personal_bypass" || snapshot.mode === "local_only",
    privacyMode: config.privacyMode,
    endpointOrigin,
    familyIdMasked: maskUuidShort(config.familyId),
    deviceIdMasked: maskUuidShort(config.deviceId) ?? "00000000...0000",
    accountBlindShort: snapshot.activeAccountBlindId
      ? `${snapshot.activeAccountBlindId.slice(0, 10)}...${snapshot.activeAccountBlindId.slice(-6)}`
      : null,
  };

  const piiCheck = verifyAuditEntriesZeroPii(auditLog.entries);

  const tightest5h = [...snapshot.buckets]
    .filter((b) => b.window === "5h")
    .sort((a, b) => a.remainingPpm - b.remainingPpm)[0];
  const tightPct = tightest5h
    ? `${(tightest5h.remainingPpm / 10_000).toFixed(1)}% (${tightest5h.bucketId})`
    : "shared family budget active";

  const tokenSaverDirective = [
    `[Family Quota Token-Saver Mode — ${tightPct} remaining]`,
    "Keep edits and reads surgical to conserve shared family pool quota:",
    "1) Read targeted line ranges instead of whole files; batch parallel tool calls.",
    "2) Avoid spawning multi-agent fan-outs unless strictly necessary; prefer concise responses.",
    `3) Respect Zero-Credit-Burn (${snapshot.zeroCreditBurnEnabled ? "ON" : "OFF"}) and fallback model (${snapshot.economyTargetModel}).`,
  ].join(" ");

  return {
    serverTimeMs: nowMs,
    activeTab: params.activeTab ?? "quota",
    snapshot,
    policy,
    hub,
    weeklyPace,
    memberBars,
    activePeerLeases,
    switchSafety,
    auditSummary: {
      entryCount: auditLog.entries.length,
      totalBytes: auditLog.totalBytes,
      zeroPiiVerified: piiCheck.verified,
      recentEntries: auditLog.entries.slice(0, 15),
    },
    dryRunPreview: params.dryRunPreview ?? null,
    tokenSaverDirective,
  };
}
