import type {
  ActiveLease,
  AiCreditsSnapshot,
  ArchiveOldConversationsResult,
  BucketBurnRateSummary,
  ConversationsDiskUsageReport,
  DecodedJoinPackage,
  FamilyCovenantPayload,
  GeminiFallbackHint,
  HealthDoctorReport,
  LocalConfig,
  LocalQuotaBucketState,
  LocalSessionTelemetrySnapshot,
  LocalSyncHealth,
  LocalizedErrorEntry,
  LsSchemaHealth,
  MemberBucketBudgetView,
  OutboundAuditEntry,
  PendingGrantSummary,
  QuietHoursConfig,
  QuotaStateSnapshot,
  ReconciliationBucketStatus,
  RuntimeLeaseActionInput,
  SafetyClassifierLogSummary,
  SlotQueueItem,
  SpikeAlertState,
  SwarmTreeBillingSummary,
  SwarmTreeRollupView,
  SwitchSafetyCheckResult,
  SwitchSafetyStatus,
  SwitchTargetMode,
  SyncPulseRequest,
  WorkloadKind,
} from "@agy-family-control/core";
import type { UiLocale } from "./ui/i18n.ts";

export type { UiLocale };

export const APP_VERSION = "0.4.0";
export const APP_RESOURCE_URI = "ui://family-control/app.html";
export const QUOTA_CURRENT_RESOURCE_URI = "family-control://quota/current";
export const MCP_PLUGIN_TOOL_PREFIX = "mcp_agy-family-control_fc_";

export type PanelTabId = "quota" | "guardrails" | "chat" | "switch" | "privacy";
export type UiThemeOverride = "auto" | "dark" | "light";

/**
 * Strictly local-only multi-account cached quota slot (`${PLUGIN_DATA}/account-profiles.json`).
 * Never transmitted over the network; contains zero OAuth tokens or credentials.
 */
export interface LocalAccountQuotaSlot {
  readonly bucketId: string;
  readonly window: "5h" | "weekly" | "other";
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
}

export interface LocalAccountProfile {
  readonly profileKey: string;
  readonly displayName: string;
  readonly email: string;
  readonly planTier: string;
  readonly alias: string;
  readonly isFamilyAccount: boolean;
  readonly mode: string;
  readonly needsRelogin: boolean;
  readonly syncedAtMs: number;
  readonly buckets: readonly LocalAccountQuotaSlot[];
}

export interface LocalAccountProfilesStore {
  readonly version: 1;
  readonly activeProfileKey: string | null;
  readonly updatedAtMs: number;
  readonly profiles: readonly LocalAccountProfile[];
}

export interface LocalLifecycleReminderPrefs {
  joinDateIso: string | null;
  paidThroughIso: string | null;
  costShareAmount: number | null;
  currency: string;
}

export interface LocalPolicyPatch {
  locale?: UiLocale;
  zeroCreditBurnEnabled?: boolean;
  longTaskGuardEnabled?: boolean;
  swarmPreflightMinRemainingPpm?: number;
  /** Deprecated legacy flag — auto model downgrade remains permanently disabled. */
  autoDowngradeSwarmModel?: boolean;
  fallbackModel?: string;
  composerHudEnabled?: boolean;
  composerCoexistCompact?: boolean;
  composerLocalStatsEnabled?: boolean;
  sidebarAccountSwitcherEnabled?: boolean;
  votePopupEnabled?: boolean;
  switchTier3ExperimentalEnabled?: boolean;
  reportingPaused?: boolean;
  quietHours?: QuietHoursConfig;
  privacyBlurEnabled?: boolean;
  cnyRate?: number;
  themeOverride?: UiThemeOverride;
  lifecyclePrefs?: Partial<LocalLifecycleReminderPrefs>;
}

export interface EnrollFamilyHubInput {
  endpointUrl: string;
  familyId: string;
  familyPasskey: string;
  enrollmentCode: string;
  deviceLabel?: string;
  dashboardUrl?: string;
}

export interface EnrollFamilyHubResult {
  deviceId: string;
  enrolled: boolean;
}

export interface SwitchSafetyReport {
  status: SwitchSafetyStatus;
  safeToSwitch: boolean;
  tier1Ready: boolean;
  lsReachable: boolean;
  storageUnverified: boolean;
  targetMode: SwitchTargetMode;
  activeLocalConversations: number;
  activeChildConversations: number;
  activePresenceLocks: number;
  peerActiveLeases: number;
  blockers: string[];
  recommendedTier: 1 | 2 | 3;
  steps: string[];
}

export interface RequestQuotaOverrideInput {
  bucketId: string;
  extraPpm: number;
  reason?: string;
}

export interface RequestQuotaOverrideResult {
  requested: boolean;
  grantId?: string;
  message: string;
}

export interface OutboundAuditLogReport {
  entries: OutboundAuditEntry[];
  totalBytes: number;
  auditFilePath: string;
}

export interface SelfEraseResult {
  remoteErased: boolean;
  localVaultCleared: boolean;
  retainedLocalVaultForRetry?: boolean;
}

export type DecryptedGrantItem = PendingGrantSummary & {
  reasonText: string | null;
  decryptedReason: string | null;
};

export interface VoteGrantInput {
  grantId: string;
  vote: "approve" | "reject";
}

export interface VoteGrantResult {
  ok: boolean;
  grantId: string;
  status: string;
  approveCount: number;
  rejectCount: number;
  requiredApprovals: number;
  eligibleVoterCount: number;
}

export interface SlotQueueActionInput {
  op: "reserve" | "release" | "request_grace";
  bucketId: string;
  workloadKind: WorkloadKind;
  durationMinutes?: number;
  targetLeaseId?: string;
  graceSeconds?: number;
}

export interface SlotQueueActionResult {
  ok: boolean;
  queueId?: string;
  slotQueue: SlotQueueItem[];
  serverTimeMs: number;
}

export interface WebHandoffLinkResult {
  url: string;
  dashboardUrl: string | null;
  handoffToken: string;
  expiresAtMs: number;
}

export interface ChatRoomsDecryptedResult {
  rooms: Array<{
    roomId: string;
    roomName: string;
    creatorAccountBlindId: string;
    keyVersion: number;
    isDefaultFamilyRoom: boolean;
    memberAccountBlindIds: string[];
    createdAtMs: number;
  }>;
  familyMembers: Array<{
    accountBlindId: string;
    nickname: string;
    accessPolicy: "authorized" | "restricted";
  }>;
}

export interface DecryptedChatMessageItem {
  msgId: string;
  roomId: string;
  senderAccountBlindId: string;
  msgKind: "text" | "quota_card" | "grant_ref";
  text: string;
  sentAtMs: number;
}

/**
 * Strictly typed RuntimeAdapter contract aligned with `@agy-family-control/core` (`FamilyControlRuntime`).
 * Zero `as unknown as RuntimeAdapter` casts!
 */
export interface RuntimeAdapter {
  getSnapshot(): Promise<QuotaStateSnapshot>;
  refreshNow(opts?: {
    dryRunSync?: boolean;
    leaseAction?: RuntimeLeaseActionInput;
  }): Promise<QuotaStateSnapshot>;
  updateLocalPolicy(patch: LocalPolicyPatch): Promise<QuotaStateSnapshot>;
  enrollFamilyHub(input: EnrollFamilyHubInput): Promise<EnrollFamilyHubResult>;
  checkSwitchSafety(opts?: {
    locale?: UiLocale;
    targetMode?: SwitchTargetMode;
    refreshHubLeases?: boolean;
  }): Promise<SwitchSafetyReport>;
  requestQuotaOverride(
    input: RequestQuotaOverrideInput,
  ): Promise<RequestQuotaOverrideResult>;
  readOutboundAuditLog(limit?: number): Promise<OutboundAuditLogReport>;
  selfEraseAndLeaveFamily(opts?: {
    forceLocalOnly?: boolean;
  }): Promise<SelfEraseResult>;
  getLocalSessionTelemetry(): LocalSessionTelemetrySnapshot | null;
  listGrantsDecrypted(): Promise<DecryptedGrantItem[]>;
  voteOnGrant(input: VoteGrantInput): Promise<VoteGrantResult>;
  withdrawGrant(
    grantId: string,
  ): Promise<{ ok: boolean; grantId: string; status: string }>;
  getSlotQueue(): Promise<{ slotQueue: SlotQueueItem[]; serverTimeMs: number }>;
  slotQueueAction(input: SlotQueueActionInput): Promise<SlotQueueActionResult>;
  getSwarmTreeRollups(limit?: number): SwarmTreeBillingSummary[];
  setReportingPaused(paused: boolean): Promise<QuotaStateSnapshot>;
  listChatRoomsDecrypted(): Promise<ChatRoomsDecryptedResult>;
  createChatRoomEncrypted(input: {
    roomName: string;
    memberAccountBlindIds: string[];
  }): Promise<{ ok: boolean; roomId: string }>;
  listChatMessagesDecrypted(
    roomId: string,
    keyVersion?: number,
    limit?: number,
  ): Promise<DecryptedChatMessageItem[]>;
  sendChatMessageEncrypted(input: {
    roomId: string;
    text: string;
    msgKind?: "text" | "quota_card" | "grant_ref";
    keyVersion?: number;
  }): Promise<{ ok: boolean; msgId: string }>;
  issueWebHandoffLink(): Promise<WebHandoffLinkResult>;
  isRealtimeWsConnected?(): boolean;
  close?(): void;
}

// ============================================================================
// Structured View Model delivered to UI (`ui://family-control/app.html`)
// ============================================================================

export type UiPaceBadge = "Ahead" | "On Track" | "Overburn";

export interface UiWeeklyPaceView {
  bucketId: string;
  displayName: string;
  badge: UiPaceBadge;
  rawStatus: "untouched" | "early" | "steady" | "fast" | "surplus";
  remainingPct: number;
  usedPct: number;
  elapsedPct: number;
  paceDeltaPct: number;
  daysUntilReset: number;
  dailyBudgetPct: number;
  projectedDaysLeft: number | null;
  willExhaustEarly: boolean;
}

export interface UiBudgetFloorBarView {
  bucketId: string;
  allocatedPct: number;
  burstMaxPct: number;
  approvedExtraPct: number;
  effectiveCeilingPct: number;
  myUsedOfPoolPct: number;
  utilizationOfCeilingPct: number;
  poolOfficialRemainingPct: number | null;
  elasticFrozen: boolean;
  hardBlockEnabled: boolean;
  windowResetAtMs: number;
}

export interface UiPolicyStateView {
  locale: UiLocale;
  zeroCreditBurnEnabled: boolean;
  longTaskGuardEnabled: boolean;
  swarmPreflightMinRemainingPpm: number;
  autoDowngradeSwarmModel: boolean;
  fallbackModel: string;
  economyAutoActivateBelowPpm: number;
  composerHudEnabled: boolean;
  composerCoexistCompact: boolean;
  composerLocalStatsEnabled: boolean;
  sidebarAccountSwitcherEnabled: boolean;
  votePopupEnabled: boolean;
  switchTier3ExperimentalEnabled: boolean;
  reportingPaused: boolean;
  quietHours: QuietHoursConfig;
  privacyBlurEnabled: boolean;
  cnyRate: number;
  themeOverride: UiThemeOverride;
}

export interface UiHubStatusView {
  enrolled: boolean;
  airGapped: boolean;
  privacyMode: "e2ee_strict" | "pseudonymous_standard";
  endpointOrigin: string | null;
  dashboardOrigin: string | null;
  familyIdMasked: string | null;
  deviceIdMasked: string;
  accountBlindShort: string | null;
  realtimeWsConnected: boolean;
}

export interface UiCacheSavingsView {
  usd: number;
  cny: number;
  cnyRate: number;
  usdText: string;
  cnyText: string;
  combined: string;
  cacheReadTokens: number;
}

export interface UiSafetyCountersView {
  total429Count: number;
  sirFlashLiteCount: number;
  severeInternalRisksAgyCount: number;
  toolSafetyTriggeredCount: number;
  rateLimitedClassifierCount: number;
  lastEventAtMs: number | null;
}

export interface UiSidecarHudStatusView {
  sidecarAlive: boolean;
  sidecarVersion: string | null;
  sidecarHeartbeatMs: number | null;
  hudAttached: boolean;
  activeTargets: number;
  realtimeWsConnected: boolean;
}

export interface UiSoftDiplomacyItem {
  id: string;
  channelScope: "private_first" | "group_neutral";
  title: string;
  body: string;
}

export interface UiAppViewState {
  appVersion: string;
  serverTimeMs: number;
  locale: UiLocale;
  activeTab: PanelTabId;
  snapshot: QuotaStateSnapshot;
  policy: UiPolicyStateView;
  hub: UiHubStatusView;
  weeklyPace: UiWeeklyPaceView[];
  memberBars: UiBudgetFloorBarView[];
  activePeerLeases: ActiveLease[];
  slotQueue: SlotQueueItem[];
  reconciliation: ReconciliationBucketStatus[];
  pendingGrants: PendingGrantSummary[];
  swarmTreeRollups: SwarmTreeRollupView[];
  cacheSavings: UiCacheSavingsView | null;
  safetyStats: UiSafetyCountersView;
  sidecarHud: UiSidecarHudStatusView;
  syncErrorLocalized: LocalizedErrorEntry | null;
  covenant: FamilyCovenantPayload;
  softDiplomacyTemplates: UiSoftDiplomacyItem[];
  lifecyclePrefs: LocalLifecycleReminderPrefs;
  localTelemetry: LocalSessionTelemetrySnapshot | null;
  accountProfiles: LocalAccountProfilesStore | null;
  switchSafety: SwitchSafetyReport;
  auditFileUri?: string | null;
  auditSummary: {
    entryCount: number;
    totalBytes: number;
    zeroPiiVerified: boolean;
    recentEntries: OutboundAuditEntry[];
  };
  dryRunPreview?: {
    generatedAtMs: number;
    byteLength: number;
    endpointPath: string;
    envelope: SyncPulseRequest;
  } | null;
  tokenSaverDirective: string;
}

export type {
  ActiveLease,
  AiCreditsSnapshot,
  ArchiveOldConversationsResult,
  BucketBurnRateSummary,
  ConversationsDiskUsageReport,
  DecodedJoinPackage,
  FamilyCovenantPayload,
  GeminiFallbackHint,
  HealthDoctorReport,
  LocalConfig,
  LocalQuotaBucketState,
  LocalSessionTelemetrySnapshot,
  LocalSyncHealth,
  LocalizedErrorEntry,
  LsSchemaHealth,
  MemberBucketBudgetView,
  OutboundAuditEntry,
  PendingGrantSummary,
  QuietHoursConfig,
  QuotaStateSnapshot,
  ReconciliationBucketStatus,
  RuntimeLeaseActionInput,
  SafetyClassifierLogSummary,
  SlotQueueItem,
  SpikeAlertState,
  SwarmTreeBillingSummary,
  SwarmTreeRollupView,
  SwitchSafetyCheckResult,
  SwitchSafetyStatus,
  SwitchTargetMode,
  SyncPulseRequest,
  WorkloadKind,
};
