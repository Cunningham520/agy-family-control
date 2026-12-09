import type {
  ActiveLease,
  LocalConfig,
  LocalQuotaBucketState,
  LocalSessionTelemetrySnapshot,
  MemberBucketBudgetView,
  OutboundAuditEntry,
  PendingGrantSummary,
  QuotaStateSnapshot,
  ReconciliationBucketStatus,
  SyncPulseRequest,
} from "@agy-family-control/core";
import type { UiLocale } from "./ui/i18n.ts";

export type { UiLocale };

export const APP_RESOURCE_URI = "ui://family-control/app.html";
export const MCP_PLUGIN_TOOL_PREFIX = "mcp_agy-family-control_fc_";

export type PanelTabId = "quota" | "guardrails" | "chat" | "switch" | "privacy";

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

export interface LocalPolicyPatch {
  locale?: UiLocale;
  zeroCreditBurnEnabled?: boolean;
  longTaskGuardEnabled?: boolean;
  /** Deprecated legacy flag — auto model downgrade remains permanently disabled. */
  autoDowngradeSwarmModel?: boolean;
  fallbackModel?: string;
  composerHudEnabled?: boolean;
  composerCoexistCompact?: boolean;
  composerLocalStatsEnabled?: boolean;
  sidebarAccountSwitcherEnabled?: boolean;
  votePopupEnabled?: boolean;
  switchTier3ExperimentalEnabled?: boolean;
}

export interface EnrollFamilyHubInput {
  endpointUrl: string;
  familyId: string;
  familyPasskey: string;
  enrollmentCode: string;
  deviceLabel?: string;
}

export interface EnrollFamilyHubResult {
  deviceId: string;
  enrolled: boolean;
}

export interface SwitchSafetyReport {
  safeToSwitch: boolean;
  tier1Ready: boolean;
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
}

/**
 * Clean RuntimeAdapter contract shared with `@agy-family-control/core` (`FamilyControlRuntime`).
 */
export interface RuntimeAdapter {
  getSnapshot(): Promise<QuotaStateSnapshot>;
  refreshNow(opts?: { dryRunSync?: boolean }): Promise<QuotaStateSnapshot>;
  updateLocalPolicy(patch: LocalPolicyPatch): Promise<QuotaStateSnapshot>;
  enrollFamilyHub(input: EnrollFamilyHubInput): Promise<EnrollFamilyHubResult>;
  checkSwitchSafety(opts?: { locale?: UiLocale }): Promise<SwitchSafetyReport>;
  requestQuotaOverride(
    input: RequestQuotaOverrideInput,
  ): Promise<RequestQuotaOverrideResult>;
  readOutboundAuditLog(limit?: number): Promise<OutboundAuditLogReport>;
  selfEraseAndLeaveFamily(): Promise<SelfEraseResult>;
  getLocalSessionTelemetry?(): LocalSessionTelemetrySnapshot | null;
  listGrantsDecrypted?(): Promise<
    Array<PendingGrantSummary & { decryptedReason: string | null }>
  >;
  voteOnGrant?(
    grantId: string,
    vote: "approve" | "reject",
  ): Promise<{
    ok: boolean;
    grantId: string;
    status: string;
    approveCount: number;
    rejectCount: number;
    requiredApprovals: number;
    eligibleVoterCount: number;
  }>;
  listChatRoomsDecrypted?(): Promise<{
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
  }>;
  createChatRoomEncrypted?(input: {
    roomName: string;
    memberAccountBlindIds: string[];
  }): Promise<{ ok: boolean; roomId: string }>;
  listChatMessagesDecrypted?(
    roomId: string,
    keyVersion?: number,
    limit?: number,
  ): Promise<
    Array<{
      msgId: string;
      roomId: string;
      senderAccountBlindId: string;
      msgKind: "text" | "quota_card" | "grant_ref";
      text: string;
      sentAtMs: number;
    }>
  >;
  sendChatMessageEncrypted?(input: {
    roomId: string;
    text: string;
    msgKind?: "text" | "quota_card" | "grant_ref";
    keyVersion?: number;
  }): Promise<{ ok: boolean; msgId: string }>;
  issueWebHandoffLink?(): Promise<{
    handoffToken: string;
    expiresAtMs: number;
    dashboardUrl: string | null;
  }>;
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
}

export interface UiHubStatusView {
  enrolled: boolean;
  airGapped: boolean;
  privacyMode: "e2ee_strict" | "pseudonymous_standard";
  endpointOrigin: string | null;
  familyIdMasked: string | null;
  deviceIdMasked: string;
  accountBlindShort: string | null;
}

export interface UiAppViewState {
  serverTimeMs: number;
  locale: UiLocale;
  activeTab: PanelTabId;
  snapshot: QuotaStateSnapshot;
  policy: UiPolicyStateView;
  hub: UiHubStatusView;
  weeklyPace: UiWeeklyPaceView[];
  memberBars: UiBudgetFloorBarView[];
  activePeerLeases: ActiveLease[];
  reconciliation: ReconciliationBucketStatus[];
  pendingGrants: PendingGrantSummary[];
  localTelemetry: LocalSessionTelemetrySnapshot | null;
  accountProfiles: LocalAccountProfilesStore | null;
  switchSafety: SwitchSafetyReport;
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
  LocalConfig,
  LocalQuotaBucketState,
  LocalSessionTelemetrySnapshot,
  MemberBucketBudgetView,
  OutboundAuditEntry,
  PendingGrantSummary,
  QuotaStateSnapshot,
  ReconciliationBucketStatus,
  SyncPulseRequest,
};
