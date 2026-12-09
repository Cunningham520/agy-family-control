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
  readLocalSessionTelemetry,
  readRecentOutboundAuditEntries,
  recordOutboundAudit,
  signCanonicalRequest,
  SyncPulseRequestSchema,
  weeklyPaceSummary,
  withWindowsFsRetrySync,
  type LocalConfig,
  type LocalSessionTelemetrySnapshot,
  type OutboundAuditEntry,
  type QuotaStateSnapshot,
  type SyncPulseRequest,
  type VaultProvider,
} from "@agy-family-control/core";
import type {
  EnrollFamilyHubInput,
  EnrollFamilyHubResult,
  LocalAccountProfile,
  LocalAccountProfilesStore,
  LocalAccountQuotaSlot,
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
  UiLocale,
  UiPaceBadge,
  UiPolicyStateView,
  UiWeeklyPaceView,
} from "./types.ts";
import {
  DEFAULT_UI_LOCALE,
  formatBucketLabel,
  normalizeUiLocale,
} from "./ui/i18n.ts";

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
      path.join(
        home,
        ".gemini",
        "antigravity",
        "plugin_data",
        "agy-family-control",
      ),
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

function readPersistedLocaleFallback(pluginDataDir: string): UiLocale | null {
  for (const filename of ["config.json", "quota-state.json", "ui-locale.json"]) {
    const p = path.join(pluginDataDir, filename);
    if (!fs.existsSync(p)) {
      continue;
    }
    try {
      const parsed = JSON.parse(
        withWindowsFsRetrySync(() => fs.readFileSync(p, "utf8")),
      ) as { locale?: unknown };
      if (parsed.locale === "zh-CN" || parsed.locale === "en") {
        return parsed.locale;
      }
    } catch {
      // Ignore malformed json
    }
  }
  return null;
}

export function resolveEffectiveLocale(params: {
  pluginDataDir: string;
  snapshot?: QuotaStateSnapshot | null;
  config?: LocalConfig | null;
  explicitLocale?: UiLocale;
}): UiLocale {
  if (params.explicitLocale) {
    return normalizeUiLocale(params.explicitLocale);
  }
  const snapLocale = (params.snapshot as { locale?: unknown } | null | undefined)
    ?.locale;
  if (snapLocale === "zh-CN" || snapLocale === "en") {
    return snapLocale;
  }
  const cfgLocale = (params.config as { locale?: unknown } | null | undefined)
    ?.locale;
  if (cfgLocale === "zh-CN" || cfgLocale === "en") {
    return cfgLocale;
  }
  return readPersistedLocaleFallback(params.pluginDataDir) ?? DEFAULT_UI_LOCALE;
}

const PROFILE_KEY_RE = /^[a-f0-9]{8,64}$/i;
const EXTENDED_UI_PREFS_FILE = "ui-prefs.json";
const ACCOUNT_PROFILES_FILE = "account-profiles.json";

export interface ExtendedUiPrefs {
  composerCoexistCompact: boolean;
  sidebarAccountSwitcherEnabled: boolean;
}

function readRawJsonObject(filePath: string): Record<string, unknown> | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      withWindowsFsRetrySync(() => fs.readFileSync(filePath, "utf8")),
    );
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function readExtendedUiPrefs(pluginDataDir: string): ExtendedUiPrefs {
  let composerCoexistCompact: boolean | undefined;
  let sidebarAccountSwitcherEnabled: boolean | undefined;
  for (const filename of ["quota-state.json", "config.json", EXTENDED_UI_PREFS_FILE]) {
    const raw = readRawJsonObject(path.join(pluginDataDir, filename));
    if (!raw) continue;
    if (
      composerCoexistCompact === undefined &&
      typeof raw.composerCoexistCompact === "boolean"
    ) {
      composerCoexistCompact = raw.composerCoexistCompact;
    }
    if (
      sidebarAccountSwitcherEnabled === undefined &&
      typeof raw.sidebarAccountSwitcherEnabled === "boolean"
    ) {
      sidebarAccountSwitcherEnabled = raw.sidebarAccountSwitcherEnabled;
    }
  }
  return {
    composerCoexistCompact: composerCoexistCompact ?? true,
    sidebarAccountSwitcherEnabled: sidebarAccountSwitcherEnabled ?? true,
  };
}

export function persistExtendedUiPrefs(
  pluginDataDir: string,
  patch: Partial<ExtendedUiPrefs>,
): ExtendedUiPrefs {
  const prev = readExtendedUiPrefs(pluginDataDir);
  const next: ExtendedUiPrefs = {
    composerCoexistCompact:
      typeof patch.composerCoexistCompact === "boolean"
        ? patch.composerCoexistCompact
        : prev.composerCoexistCompact,
    sidebarAccountSwitcherEnabled:
      typeof patch.sidebarAccountSwitcherEnabled === "boolean"
        ? patch.sidebarAccountSwitcherEnabled
        : prev.sidebarAccountSwitcherEnabled,
  };
  if (
    patch.composerCoexistCompact === undefined &&
    patch.sidebarAccountSwitcherEnabled === undefined
  ) {
    return next;
  }

  ensureDirSync(pluginDataDir);
  let persistedInPrimary = true;

  const configPath = path.join(pluginDataDir, "config.json");
  const rawConfig = readRawJsonObject(configPath);
  if (rawConfig) {
    const candidate = { ...rawConfig, ...next };
    const checked = LocalConfigSchema.safeParse(candidate);
    if (checked.success) {
      atomicWriteFileSync(configPath, JSON.stringify(checked.data, null, 2));
    } else {
      persistedInPrimary = false;
    }
  } else {
    persistedInPrimary = false;
  }

  const snapPath = path.join(pluginDataDir, "quota-state.json");
  const rawSnap = readRawJsonObject(snapPath);
  if (rawSnap) {
    const candidate = { ...rawSnap, ...next };
    const checked = QuotaStateSnapshotSchema.safeParse(candidate);
    if (checked.success) {
      atomicWriteFileSync(snapPath, JSON.stringify(checked.data, null, 2));
    } else {
      persistedInPrimary = false;
    }
  }

  if (!persistedInPrimary) {
    atomicWriteFileSync(
      path.join(pluginDataDir, EXTENDED_UI_PREFS_FILE),
      JSON.stringify(next, null, 2),
    );
  }
  return next;
}

function sanitizeAccountSlot(raw: unknown): LocalAccountQuotaSlot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const bucketId = typeof obj.bucketId === "string" ? obj.bucketId.trim() : "";
  if (!bucketId || bucketId.toLowerCase().includes("flow")) {
    return null;
  }
  const winRaw = obj.window;
  const window: "5h" | "weekly" | "other" =
    winRaw === "5h" || winRaw === "weekly" || winRaw === "other"
      ? winRaw
      : bucketId.endsWith("-5h")
        ? "5h"
        : bucketId.includes("weekly") || bucketId.endsWith("-7d")
          ? "weekly"
          : "other";
  const remNum = Number(obj.remainingPpm);
  const remainingPpm = Number.isFinite(remNum)
    ? Math.max(0, Math.min(PPM_SCALE, Math.round(remNum)))
    : PPM_SCALE;
  const resetAtMs =
    typeof obj.resetAtMs === "number" && Number.isFinite(obj.resetAtMs)
      ? Math.max(0, Math.round(obj.resetAtMs))
      : null;
  return { bucketId, window, remainingPpm, resetAtMs };
}

function sanitizeAccountProfile(raw: unknown): LocalAccountProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const profileKey =
    typeof obj.profileKey === "string" ? obj.profileKey.trim() : "";
  if (!PROFILE_KEY_RE.test(profileKey)) {
    return null;
  }
  const bucketsRaw = Array.isArray(obj.buckets) ? obj.buckets : [];
  const buckets: LocalAccountQuotaSlot[] = [];
  for (const item of bucketsRaw) {
    const slot = sanitizeAccountSlot(item);
    if (slot) buckets.push(slot);
  }
  return {
    profileKey,
    displayName:
      typeof obj.displayName === "string" ? obj.displayName.slice(0, 120) : "",
    email: typeof obj.email === "string" ? obj.email.slice(0, 200) : "",
    planTier:
      typeof obj.planTier === "string" ? obj.planTier.slice(0, 64) : "",
    alias: typeof obj.alias === "string" ? obj.alias.trim().slice(0, 32) : "",
    isFamilyAccount: Boolean(obj.isFamilyAccount),
    mode: typeof obj.mode === "string" ? obj.mode.slice(0, 48) : "local_only",
    needsRelogin: Boolean(obj.needsRelogin),
    syncedAtMs:
      typeof obj.syncedAtMs === "number" && Number.isFinite(obj.syncedAtMs)
        ? Math.max(0, Math.round(obj.syncedAtMs))
        : 0,
    buckets,
  };
}

/**
 * Safely parses strictly local-only `${PLUGIN_DATA}/account-profiles.json`.
 * Never reads or returns OAuth tokens, cookies, or Flow buckets.
 */
export function readLocalAccountProfilesSafe(
  pluginDataDir: string,
): LocalAccountProfilesStore | null {
  const filePath = path.join(pluginDataDir, ACCOUNT_PROFILES_FILE);
  const raw = readRawJsonObject(filePath);
  if (!raw || !Array.isArray(raw.profiles)) {
    return null;
  }
  const profiles: LocalAccountProfile[] = [];
  for (const entry of raw.profiles.slice(0, 16)) {
    const clean = sanitizeAccountProfile(entry);
    if (clean) profiles.push(clean);
  }
  const activeProfileKey =
    typeof raw.activeProfileKey === "string" &&
    PROFILE_KEY_RE.test(raw.activeProfileKey.trim())
      ? raw.activeProfileKey.trim()
      : null;
  const updatedAtMs =
    typeof raw.updatedAtMs === "number" && Number.isFinite(raw.updatedAtMs)
      ? Math.max(0, Math.round(raw.updatedAtMs))
      : 0;
  return {
    version: 1,
    activeProfileKey,
    updatedAtMs,
    profiles,
  };
}

export function setLocalAccountAliasSafe(
  pluginDataDir: string,
  profileKey: string,
  alias: string,
): LocalAccountProfilesStore {
  const cleanKey = profileKey.trim();
  if (!PROFILE_KEY_RE.test(cleanKey)) {
    throw new Error("Invalid local account profile key.");
  }
  const store = readLocalAccountProfilesSafe(pluginDataDir);
  if (!store) {
    throw new Error("No local cached account profiles found.");
  }
  const cleanAlias = alias.trim().slice(0, 32);
  let matched = false;
  const nextProfiles = store.profiles.map((profile) => {
    if (profile.profileKey !== cleanKey) {
      return profile;
    }
    matched = true;
    return { ...profile, alias: cleanAlias };
  });
  if (!matched) {
    throw new Error("Account profile not found in local cache.");
  }
  const updated: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey: store.activeProfileKey,
    updatedAtMs: Date.now(),
    profiles: nextProfiles,
  };
  ensureDirSync(pluginDataDir);
  atomicWriteFileSync(
    path.join(pluginDataDir, ACCOUNT_PROFILES_FILE),
    JSON.stringify(updated, null, 2),
  );
  return updated;
}

function parseSnapshotWithOptionalLocale(
  candidate: Record<string, unknown>,
  locale: UiLocale,
): QuotaStateSnapshot {
  const withAll = QuotaStateSnapshotSchema.safeParse({
    ...candidate,
    locale,
  });
  if (withAll.success) {
    return withAll.data;
  }
  const strippedUi: Record<string, unknown> = { ...candidate, locale };
  delete strippedUi.composerCoexistCompact;
  delete strippedUi.sidebarAccountSwitcherEnabled;
  const withLocale = QuotaStateSnapshotSchema.safeParse(strippedUi);
  if (withLocale.success) {
    return withLocale.data;
  }
  const withoutLocale: Record<string, unknown> = { ...strippedUi };
  delete withoutLocale.locale;
  return QuotaStateSnapshotSchema.parse(withoutLocale);
}

function parseConfigWithOptionalLocale(
  candidate: Record<string, unknown>,
  locale: UiLocale,
): LocalConfig {
  const withAll = LocalConfigSchema.safeParse({
    ...candidate,
    locale,
  });
  if (withAll.success) {
    return withAll.data;
  }
  const strippedUi: Record<string, unknown> = { ...candidate, locale };
  delete strippedUi.composerCoexistCompact;
  delete strippedUi.sidebarAccountSwitcherEnabled;
  const withLocale = LocalConfigSchema.safeParse(strippedUi);
  if (withLocale.success) {
    return withLocale.data;
  }
  const withoutLocale: Record<string, unknown> = { ...strippedUi };
  delete withoutLocale.locale;
  return LocalConfigSchema.parse(withoutLocale);
}

export function createDefaultQuotaSnapshot(
  config: LocalConfig,
  nowMs: number = Date.now(),
  locale: UiLocale = DEFAULT_UI_LOCALE,
): QuotaStateSnapshot {
  const fiveHoursLater = nowMs + 5 * 3_600_000;
  const fiveDaysLater = nowMs + 5 * 86_400_000;
  return parseSnapshotWithOptionalLocale(
    {
      schemaVersion: 2,
      updatedAtMs: nowMs,
      lsVersion: null,
      mode:
        config.familyId && config.hubApiBaseUrl
          ? "authorized_family"
          : "local_only",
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
      composerHudEnabled: config.composerHudEnabled ?? true,
      composerCoexistCompact:
        (config as unknown as Partial<ExtendedUiPrefs>).composerCoexistCompact ?? true,
      composerLocalStatsEnabled: config.composerLocalStatsEnabled ?? true,
      sidebarAccountSwitcherEnabled:
        (config as unknown as Partial<ExtendedUiPrefs>).sidebarAccountSwitcherEnabled ??
        true,
      votePopupEnabled: config.votePopupEnabled ?? true,
      credits: null,
      buckets: [
        {
          bucketId: "gemini-5h",
          displayName: formatBucketLabel("gemini-5h", locale),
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
          displayName: formatBucketLabel("gemini-weekly", locale),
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
          displayName: formatBucketLabel("3p-5h", locale),
          groupName: "Claude / GPT",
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
          displayName: formatBucketLabel("3p-weekly", locale),
          groupName: "Claude / GPT",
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
    },
    locale,
  );
}

export function loadOrCreateLocalConfig(pluginDataDir: string): LocalConfig {
  const configPath = path.join(pluginDataDir, "config.json");
  if (fs.existsSync(configPath)) {
    try {
      const raw = JSON.parse(
        withWindowsFsRetrySync(() => fs.readFileSync(configPath, "utf8")),
      ) as Record<string, unknown>;
      const loc = normalizeUiLocale(raw.locale ?? DEFAULT_UI_LOCALE);
      return parseConfigWithOptionalLocale(raw, loc);
    } catch {
      // Recover safely if config was corrupted
    }
  }
  const fresh = parseConfigWithOptionalLocale(
    {
      schemaVersion: 2,
      deviceId: randomUUID(),
    },
    DEFAULT_UI_LOCALE,
  );
  ensureDirSync(pluginDataDir);
  atomicWriteFileSync(configPath, JSON.stringify(fresh, null, 2));
  return fresh;
}

export function saveLocalConfig(
  pluginDataDir: string,
  config: LocalConfig,
  locale?: UiLocale,
): LocalConfig {
  const effectiveLocale =
    locale ??
    normalizeUiLocale((config as { locale?: unknown }).locale ?? DEFAULT_UI_LOCALE);
  const validated = parseConfigWithOptionalLocale(
    config as unknown as Record<string, unknown>,
    effectiveLocale,
  );
  const configPath = path.join(pluginDataDir, "config.json");
  atomicWriteFileSync(configPath, JSON.stringify(validated, null, 2));
  if (!("locale" in (validated as Record<string, unknown>))) {
    atomicWriteFileSync(
      path.join(pluginDataDir, "ui-locale.json"),
      JSON.stringify({ locale: effectiveLocale }, null, 2),
    );
  }
  return validated;
}

/**
 * Self-contained local RuntimeAdapter fallback reading/writing `${PLUGIN_DATA}/quota-state.json`
 * and `${PLUGIN_DATA}/config.json` directly for isolated unit tests and air-gapped operation.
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
    const currentLocale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      config,
    });
    if (fs.existsSync(this.quotaStatePath)) {
      try {
        const raw = JSON.parse(
          withWindowsFsRetrySync(() =>
            fs.readFileSync(this.quotaStatePath, "utf8"),
          ),
        ) as Record<string, unknown>;
        const loc = normalizeUiLocale(raw.locale ?? currentLocale);
        return parseSnapshotWithOptionalLocale(raw, loc);
      } catch {
        // Fall through to fresh snapshot
      }
    }
    const initial = createDefaultQuotaSnapshot(config, Date.now(), currentLocale);
    atomicWriteFileSync(this.quotaStatePath, JSON.stringify(initial, null, 2));
    return initial;
  }

  public async refreshNow(opts?: {
    dryRunSync?: boolean;
  }): Promise<QuotaStateSnapshot> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const prev = await this.getSnapshot();
    const locale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      snapshot: prev,
      config,
    });
    const nowMs = Date.now();
    const extPrefs = readExtendedUiPrefs(this.pluginDataDir);
    const next: QuotaStateSnapshot = parseSnapshotWithOptionalLocale(
      {
        ...(prev as unknown as Record<string, unknown>),
        updatedAtMs: nowMs,
        zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
        economyAutopilotEnabled: false,
        economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
        economyTargetModel: config.economyTargetModel,
        swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
        composerHudEnabled: config.composerHudEnabled ?? true,
        composerCoexistCompact: extPrefs.composerCoexistCompact,
        composerLocalStatsEnabled: config.composerLocalStatsEnabled ?? true,
        sidebarAccountSwitcherEnabled: extPrefs.sidebarAccountSwitcherEnabled,
        votePopupEnabled: config.votePopupEnabled ?? true,
      },
      locale,
    );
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
    const nextLocale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      snapshot: currentSnap,
      config: currentConfig,
      explicitLocale: patch.locale,
    });

    const nextZeroCredit =
      patch.zeroCreditBurnEnabled ?? currentConfig.zeroCreditBurnEnabled;
    const nextPreflightPpm =
      patch.longTaskGuardEnabled === undefined
        ? currentConfig.swarmPreflightMinRemainingPpm
        : patch.longTaskGuardEnabled
          ? Math.max(
              200_000,
              currentConfig.swarmPreflightMinRemainingPpm || 200_000,
            )
          : 0;
    // v2.0: Auto model downgrade is permanently disabled; pure 6-tier alerts only
    const nextAutoDowngrade = false;
    const nextFallbackModel =
      patch.fallbackModel && patch.fallbackModel.trim().length > 0
        ? patch.fallbackModel.trim().slice(0, 128)
        : currentConfig.economyTargetModel;
    const extPrefs = readExtendedUiPrefs(this.pluginDataDir);
    const nextCoexist =
      patch.composerCoexistCompact ?? extPrefs.composerCoexistCompact;
    const nextSidebarSwitcher =
      patch.sidebarAccountSwitcherEnabled ??
      extPrefs.sidebarAccountSwitcherEnabled;
    const nextComposerHud =
      patch.composerHudEnabled ?? currentConfig.composerHudEnabled ?? true;
    const nextComposerLocalStats =
      patch.composerLocalStatsEnabled ??
      currentConfig.composerLocalStatsEnabled ??
      true;
    const nextVotePopup =
      patch.votePopupEnabled ?? currentConfig.votePopupEnabled ?? true;
    const nextTier3 =
      patch.switchTier3ExperimentalEnabled ??
      currentConfig.experimentalLocalColdVaultSwap;

    const updatedConfig = saveLocalConfig(
      this.pluginDataDir,
      {
        ...currentConfig,
        zeroCreditBurnEnabled: nextZeroCredit,
        swarmPreflightMinRemainingPpm: nextPreflightPpm,
        economyAutopilotEnabled: nextAutoDowngrade,
        economyTargetModel: nextFallbackModel,
        composerHudEnabled: nextComposerHud,
        composerCoexistCompact: nextCoexist,
        composerLocalStatsEnabled: nextComposerLocalStats,
        sidebarAccountSwitcherEnabled: nextSidebarSwitcher,
        votePopupEnabled: nextVotePopup,
        experimentalLocalColdVaultSwap: nextTier3,
      } as LocalConfig,
      nextLocale,
    );

    const updatedSnap = parseSnapshotWithOptionalLocale(
      {
        ...(currentSnap as unknown as Record<string, unknown>),
        updatedAtMs: Date.now(),
        zeroCreditBurnEnabled: updatedConfig.zeroCreditBurnEnabled,
        swarmPreflightMinRemainingPpm:
          updatedConfig.swarmPreflightMinRemainingPpm,
        economyAutopilotEnabled: false,
        economyTargetModel: updatedConfig.economyTargetModel,
        composerHudEnabled: updatedConfig.composerHudEnabled,
        composerCoexistCompact: nextCoexist,
        composerLocalStatsEnabled: updatedConfig.composerLocalStatsEnabled,
        sidebarAccountSwitcherEnabled: nextSidebarSwitcher,
        votePopupEnabled: updatedConfig.votePopupEnabled,
      },
      nextLocale,
    );
    atomicWriteFileSync(
      this.quotaStatePath,
      JSON.stringify(updatedSnap, null, 2),
    );
    persistExtendedUiPrefs(this.pluginDataDir, {
      composerCoexistCompact: nextCoexist,
      sidebarAccountSwitcherEnabled: nextSidebarSwitcher,
    });
    return updatedSnap;
  }

  public async enrollFamilyHub(
    input: EnrollFamilyHubInput,
  ): Promise<EnrollFamilyHubResult> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const snap = await this.getSnapshot();
    const locale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      snapshot: snap,
      config,
    });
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

      saveLocalConfig(
        this.pluginDataDir,
        {
          ...config,
          familyId,
          hubApiBaseUrl: endpointUrl,
        },
        locale,
      );

      const updatedSnap = parseSnapshotWithOptionalLocale(
        {
          ...(snap as unknown as Record<string, unknown>),
          updatedAtMs: Date.now(),
          mode: snap.mode === "local_only" ? "authorized_family" : snap.mode,
        },
        locale,
      );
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

  public async checkSwitchSafety(opts?: {
    locale?: UiLocale;
  }): Promise<SwitchSafetyReport> {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    const snap = await this.getSnapshot();
    const locale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      snapshot: snap,
      config,
      explicitLocale: opts?.locale,
    });
    const isZh = locale === "zh-CN";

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
        isZh
          ? "当前正处于账号身份切换确认过渡期（canRecordQuota 防串账保护已开启）。"
          : "Account transition is currently pending identity confirmation (canRecordQuota guard active).",
      );
    }
    if (activePresenceLocks > 0) {
      blockers.push(
        isZh
          ? `检测到 ${activePresenceLocks} 个活跃 Antigravity 本地会话文件锁，请等待运行中的回复收尾结束。`
          : `${activePresenceLocks} active Antigravity session presence lock(s) detected; wait for running turns to settle.`,
      );
    }
    if (peerActiveLeases > 0) {
      blockers.push(
        isZh
          ? `检测到家庭共享池正有 ${peerActiveLeases} 个活跃 /swarm 或 /goal 重型租约运行中。`
          : `${peerActiveLeases} active family shared /swarm or /goal lease(s) currently running on this pool.`,
      );
    }

    const tier1Ready = activePresenceLocks === 0 && !snap.pendingSwitch;
    const safeToSwitch = tier1Ready && peerActiveLeases === 0;
    const recommendedTier: 1 | 2 | 3 = safeToSwitch ? 1 : 2;

    const steps: string[] = safeToSwitch
      ? isZh
        ? [
            "1. 确认所有编辑器对话标签页已停止流式输出，且 Stop 后台钩子已完成本轮增量同步。",
            "2. 打开 Antigravity 官方账号菜单 -> 点击 Sign Out 退出登录，随后使用目标 Google 账号重新登录。",
            "3. 若切入非家庭组个人账号，插件将在 0 秒内自动进入「私人号静默直通」（0 网络发包、0 配额归集）。",
          ]
        : [
            "1. Confirm all editor tabs have finished streaming and Stop hook synced the latest turn.",
            "2. Open Antigravity Account menu -> click official Sign Out, then Sign In with your target Google account.",
            "3. If switching to a personal non-family account, agy-family-control enters 0-second Personal Bypass (0 network bytes).",
          ]
      : isZh
        ? [
            "1. 请先等待当前运行中的代理轮次与会话文件锁释放，再在本系统账户内执行登出切号。",
            "2. 若需家庭号与个人号同时并发在线：请采用方案二（Tier 2），使用第二个 Windows 10/11 本地系统账户（Win + L）或独立 WSL2 环境。",
            "3. 切勿在 Antigravity.exe 或 language_server_windows_x64.exe 存活时热替换 state.vscdb 或浏览器 Cookie。",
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
    const isZh =
      resolveEffectiveLocale({
        pluginDataDir: this.pluginDataDir,
        snapshot: snap,
        config,
      }) === "zh-CN";
    const grantId = randomUUID();
    const nowMs = Date.now();
    const targetBucket = snap.buckets.find((b) => b.bucketId === input.bucketId);
    const windowResetAtMs = targetBucket?.resetAtMs ?? nowMs + 5 * 3_600_000;

    if (!config.familyId || !config.hubApiBaseUrl) {
      return {
        requested: false,
        message: isZh
          ? "当前处于纯本地离线模式；请先绑定家庭零知识协同中心后再提交远程临时提额申请。"
          : "Currently in Air-Gapped Local Mode. Enroll in a Family E2EE Hub first to submit remote quota override requests.",
      };
    }

    const accountBlindId =
      snap.activeAccountBlindId ?? DEFAULT_PLACEHOLDER_BLIND_ID;
    const vaultSecrets = this.vaultProvider.loadFamilyVault(config.familyId);
    if (!vaultSecrets) {
      return {
        requested: false,
        message: isZh
          ? "未找到本机 Win32 DPAPI 家庭密钥保险箱记录，请重新绑定当前设备。"
          : "Local Win32 DPAPI family vault key not found. Please re-enroll this device.",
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
        const statusStr = res.response ? String(res.response.status) : "offline";
        return {
          requested: false,
          grantId,
          message: isZh
            ? `提交临时提额申请失败（服务端返回 HTTP ${statusStr}）。`
            : `Hub returned HTTP ${statusStr} when submitting grant request.`,
        };
      }

      const pctStr = (input.extraPpm / 10_000).toFixed(0);
      const bucketLabel = formatBucketLabel(
        input.bucketId,
        isZh ? "zh-CN" : "en",
      );
      return {
        requested: true,
        grantId,
        message: isZh
          ? `已通过端到端加密提交「${bucketLabel}」本周期临时提额申请 (+${pctStr}%)，过半同意后即刻生效。`
          : `Submitted E2EE temporary override (+${pctStr}%) for ${bucketLabel}.`,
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
    const currentSnap = await this.getSnapshot();
    const locale = resolveEffectiveLocale({
      pluginDataDir: this.pluginDataDir,
      snapshot: currentSnap,
      config,
    });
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

    saveLocalConfig(
      this.pluginDataDir,
      {
        ...config,
        familyId: null,
        hubApiBaseUrl: null,
        dashboardBaseUrl: null,
      },
      locale,
    );

    const airGappedSnap = parseSnapshotWithOptionalLocale(
      {
        ...(currentSnap as unknown as Record<string, unknown>),
        updatedAtMs: Date.now(),
        mode: "local_only",
        activeAccountBlindId: null,
        confirmedAccountFingerprint: null,
        peerActiveLeases: [],
      },
      locale,
    );
    atomicWriteFileSync(
      this.quotaStatePath,
      JSON.stringify(airGappedSnap, null, 2),
    );

    return { remoteErased, localVaultCleared };
  }

  public getLocalSessionTelemetry(): LocalSessionTelemetrySnapshot | null {
    return readLocalSessionTelemetry(this.pluginDataDir);
  }

  public async listGrantsDecrypted() {
    const snap = await this.getSnapshot();
    return (snap.pendingGrants ?? []).map((g) => ({
      ...g,
      decryptedReason: null,
    }));
  }

  public async voteOnGrant(grantId: string, vote: "approve" | "reject") {
    return {
      ok: true,
      grantId,
      status: vote === "approve" ? "pending" : "pending",
      approveCount: vote === "approve" ? 1 : 0,
      rejectCount: vote === "reject" ? 1 : 0,
      requiredApprovals: 2,
      eligibleVoterCount: 2,
    };
  }

  public async listChatRoomsDecrypted() {
    return { rooms: [], familyMembers: [] };
  }

  public async createChatRoomEncrypted(_input: {
    roomName: string;
    memberAccountBlindIds: string[];
  }): Promise<{ ok: boolean; roomId: string }> {
    throw new Error("Enroll in a Family E2EE Hub first to create group chat rooms.");
  }

  public async listChatMessagesDecrypted() {
    return [];
  }

  public async sendChatMessageEncrypted(_input: {
    roomId: string;
    text: string;
    msgKind?: "text" | "quota_card" | "grant_ref";
    keyVersion?: number;
  }): Promise<{ ok: boolean; msgId: string }> {
    throw new Error("Enroll in a Family E2EE Hub first to send group chat messages.");
  }

  public async issueWebHandoffLink() {
    const config = loadOrCreateLocalConfig(this.pluginDataDir);
    return {
      handoffToken: "",
      expiresAtMs: Date.now(),
      dashboardUrl: config.dashboardBaseUrl ?? null,
    };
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
  }) as unknown as RuntimeAdapter;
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
  explicitLocale?: UiLocale;
  dryRunPreview?: UiAppViewState["dryRunPreview"];
  snapshotOverride?: QuotaStateSnapshot;
}): Promise<UiAppViewState> {
  const nowMs = Date.now();
  const config = loadOrCreateLocalConfig(params.pluginDataDir);
  const snapshot = params.snapshotOverride
    ? params.snapshotOverride
    : await params.runtime.getSnapshot();

  const locale = resolveEffectiveLocale({
    pluginDataDir: params.pluginDataDir,
    snapshot,
    config,
    explicitLocale: params.explicitLocale,
  });

  const [switchSafety, auditLog] = await Promise.all([
    params.runtime.checkSwitchSafety({ locale }),
    params.runtime.readOutboundAuditLog(20),
  ]);

  const nonFlowBuckets = snapshot.buckets.filter(
    (b) => !b.bucketId.toLowerCase().includes("flow"),
  );
  const weeklyBuckets = nonFlowBuckets.filter(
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
      displayName: formatBucketLabel(b.bucketId, locale),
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

  const memberBars: UiBudgetFloorBarView[] = snapshot.myBucketBudgets
    .filter((mb) => !mb.bucketId.toLowerCase().includes("flow"))
    .map((mb) => {
      const liveBucket = nonFlowBuckets.find((b) => b.bucketId === mb.bucketId);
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
    });

  const activePeerLeases = snapshot.peerActiveLeases.filter(
    (l) => !l.bucketId.toLowerCase().includes("flow") && l.expiresAtMs > nowMs,
  );

  const extPrefs = readExtendedUiPrefs(params.pluginDataDir);
  const policy: UiPolicyStateView = {
    locale,
    zeroCreditBurnEnabled: snapshot.zeroCreditBurnEnabled,
    longTaskGuardEnabled: snapshot.swarmPreflightMinRemainingPpm > 0,
    swarmPreflightMinRemainingPpm: snapshot.swarmPreflightMinRemainingPpm,
    autoDowngradeSwarmModel: false,
    fallbackModel: snapshot.economyTargetModel,
    economyAutoActivateBelowPpm: snapshot.economyAutoActivateBelowPpm,
    composerHudEnabled: snapshot.composerHudEnabled ?? config.composerHudEnabled ?? true,
    composerCoexistCompact:
      (snapshot as unknown as Partial<ExtendedUiPrefs>).composerCoexistCompact ??
      (config as unknown as Partial<ExtendedUiPrefs>).composerCoexistCompact ??
      extPrefs.composerCoexistCompact,
    composerLocalStatsEnabled:
      snapshot.composerLocalStatsEnabled ?? config.composerLocalStatsEnabled ?? true,
    sidebarAccountSwitcherEnabled:
      (snapshot as unknown as Partial<ExtendedUiPrefs>).sidebarAccountSwitcherEnabled ??
      (config as unknown as Partial<ExtendedUiPrefs>).sidebarAccountSwitcherEnabled ??
      extPrefs.sidebarAccountSwitcherEnabled,
    votePopupEnabled: snapshot.votePopupEnabled ?? config.votePopupEnabled ?? true,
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
    airGapped:
      !enrolled ||
      snapshot.mode === "personal_bypass" ||
      snapshot.mode === "local_only",
    privacyMode: config.privacyMode,
    endpointOrigin,
    familyIdMasked: maskUuidShort(config.familyId),
    deviceIdMasked: maskUuidShort(config.deviceId) ?? "00000000...0000",
    accountBlindShort: snapshot.activeAccountBlindId
      ? `${snapshot.activeAccountBlindId.slice(0, 10)}...${snapshot.activeAccountBlindId.slice(-6)}`
      : null,
  };

  const piiCheck = verifyAuditEntriesZeroPii(auditLog.entries);

  const tightest5h = [...nonFlowBuckets]
    .filter((b) => b.window === "5h")
    .sort((a, b) => a.remainingPpm - b.remainingPpm)[0];

  const tightestLabel = tightest5h
    ? formatBucketLabel(tightest5h.bucketId, locale, true)
    : "";

  const tokenSaverDirective =
    locale === "zh-CN"
      ? [
          `[家庭配额省流护航模式 — ${tightest5h ? `${tightestLabel} 剩余 ${(tightest5h.remainingPpm / 10_000).toFixed(1)}%` : "家庭共享池保护已启用"}]`,
          "请优先采用低 Token 开销的执行方式以节约家庭共享配额：",
          "1) 优先按精确行号区间读取文件，合并同一轮并行工具调用；",
          "2) 非必要不派生大规模多代理并发扇出，回复保持精炼直击重点；",
          `3) 遵守防超额硬锁 (${snapshot.zeroCreditBurnEnabled ? "已开启" : "已关闭"}) 与 6 档多色用量警醒。`,
        ].join(" ")
      : [
          `[Family Quota Token-Saver Mode — ${tightest5h ? `${tightestLabel} ${(tightest5h.remainingPpm / 10_000).toFixed(1)}% remaining` : "shared family budget active"}]`,
          "Keep edits and reads surgical to conserve shared family pool quota:",
          "1) Read targeted line ranges instead of whole files; batch parallel tool calls.",
          "2) Avoid spawning multi-agent fan-outs unless strictly necessary; prefer concise responses.",
          `3) Respect Zero-Credit-Burn (${snapshot.zeroCreditBurnEnabled ? "ON" : "OFF"}) and 6-tier color usage alerts.`,
        ].join(" ");

  const localTelemetry =
    params.runtime.getLocalSessionTelemetry?.() ??
    readLocalSessionTelemetry(params.pluginDataDir);
  const accountProfiles = readLocalAccountProfilesSafe(params.pluginDataDir);

  return {
    serverTimeMs: nowMs,
    locale,
    activeTab: params.activeTab ?? "quota",
    snapshot: {
      ...snapshot,
      buckets: nonFlowBuckets,
      credits: null,
    },
    policy,
    hub,
    weeklyPace,
    memberBars,
    activePeerLeases,
    reconciliation: (snapshot.reconciliation ?? []).filter(
      (r) => !r.bucketId.toLowerCase().includes("flow"),
    ),
    pendingGrants: (snapshot.pendingGrants ?? []).filter(
      (g) => !g.bucketId.toLowerCase().includes("flow"),
    ),
    localTelemetry,
    accountProfiles,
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
