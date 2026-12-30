import net from "node:net";
import { z } from "zod";

/**
 * Helper ensuring every wire/storage object schema rejects unknown keys (`Fail-Closed` against PII leakage).
 */
export function strictObject<T extends z.ZodRawShape>(shape: T) {
  return z.object(shape).strict();
}

export const UuidV4Schema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    "Invalid UUID format",
  );

export const Hex64Schema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "Expected lowercase 64-char SHA-256/HMAC hex digest");

export const BucketIdSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._-]{1,47}$/,
    "Bucket ID must be a normalized identifier (2-48 lowercase alphanumeric/._- chars)",
  );

export const DayKeyUtcSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected UTC YYYY-MM-DD day key");

/**
 * Format: v1.<12-byte IV in base64url (16 chars)>.<ciphertext + 16-byte GCM tag in base64url (>=22 chars)>
 */
export const E2eeCipherBlobSchema = z
  .string()
  .regex(
    /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/,
    "Invalid AES-256-GCM v1 E2EE blob format",
  );

/**
 * Format: s1.<ephemeral P-256 SPKI b64url>.<12-byte IV b64url (16 chars)>.<ciphertext + 16-byte GCM tag b64url>
 * Asymmetric ECDH P-256 + AES-256-GCM sealed envelope decryptable ONLY by the Family Owner's private key.
 */
export const OwnerSealedBlobSchema = z
  .string()
  .max(32_768)
  .regex(
    /^s1\.[A-Za-z0-9_-]{40,220}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/,
    "Invalid s1 owner-sealed ECDH+AES-256-GCM envelope format",
  );

export const QuotaAlertTierIdSchema = z.enum([
  "L1_ABUNDANT",
  "L2_STEADY",
  "L3_NOTICE",
  "L4_WARNING",
  "L5_CRITICAL",
  "L6_LOCKED",
]);
export type QuotaAlertTierId = z.infer<typeof QuotaAlertTierIdSchema>;

export const PpmIntSchema = z.number().int().min(0).max(1_000_000);
export const ExtendedPpmIntSchema = z.number().int().min(0).max(2_000_000);
export const NonNegativeSafeIntSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);

export const PricingStatusSchema = z.enum(["priced", "provisional_priced"]);
export type PricingStatus = z.infer<typeof PricingStatusSchema>;

export const PricingSourceSchema = z.enum([
  "official_table",
  "hub_catalog",
  "provisional_fallback",
]);
export type PricingSource = z.infer<typeof PricingSourceSchema>;

export const SeatAllocationModeSchema = z.enum(["auto", "fixed", "excluded"]);
export type SeatAllocationMode = z.infer<typeof SeatAllocationModeSchema>;

export const PolicyEffectiveModeSchema = z.enum(["next_window", "immediate"]);
export type PolicyEffectiveMode = z.infer<typeof PolicyEffectiveModeSchema>;

export const BucketLimitStatusSchema = z.enum([
  "usable",
  "near_limit",
  "at_exact_limit",
  "exceeded",
  "elastic_frozen",
  "pool_exhausted",
  "restricted",
]);
export type BucketLimitStatus = z.infer<typeof BucketLimitStatusSchema>;

export const PoolVerificationStateSchema = z.enum([
  "verified",
  "pending_peer_sync",
  "stale_official",
]);
export type PoolVerificationState = z.infer<typeof PoolVerificationStateSchema>;

export const CalibrationModeSchema = z.enum([
  "solo_verified",
  "full_coverage_verified",
  "prior_cycle_baseline",
  "manual_override",
  "provisional_default",
]);
export type CalibrationMode = z.infer<typeof CalibrationModeSchema>;

export const ScannedSurfaceSchema = z.enum(["desktop", "ide", "cli"]);
export type ScannedSurface = z.infer<typeof ScannedSurfaceSchema>;

export const DeviceRefreshJobStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "failed",
  "expired",
]);
export type DeviceRefreshJobStatus = z.infer<typeof DeviceRefreshJobStatusSchema>;

export const DeviceRefreshFailureReasonSchema = z.enum([
  "account_switched",
  "device_revoked",
  "ls_unavailable",
  "quota_unavailable",
  "sync_failed",
  "stale_sample",
  "lease_expired",
  "unknown",
]);
export type DeviceRefreshFailureReason = z.infer<
  typeof DeviceRefreshFailureReasonSchema
>;

export const SelfBoostBlockingReasonSchema = z.enum([
  "none",
  "weekly_exhausted",
  "pool_exhausted",
  "restricted",
]);
export type SelfBoostBlockingReason = z.infer<
  typeof SelfBoostBlockingReasonSchema
>;

export const WorkloadKindSchema = z.enum([
  "interactive",
  "heavy_goal",
  "heavy_swarm",
]);
export type WorkloadKind = z.infer<typeof WorkloadKindSchema>;

export const AccessPolicySchema = z.enum(["authorized", "restricted"]);
export type AccessPolicy = z.infer<typeof AccessPolicySchema>;

export const PrivacyModeSchema = z.enum([
  "e2ee_strict",
  "pseudonymous_standard",
]);
export type PrivacyMode = z.infer<typeof PrivacyModeSchema>;

// ============================================================================
// v0.5.0 Member Profile v2, Email Prefix-3 Masking, Roster & Integrity Schemas
// ============================================================================

/**
 * Uniform zero-full-email masking rule (`docs/03` §5.6(1)):
 * - local part length >= 4 -> `local.slice(0, 3) + "***@" + domain`
 * - local part length === 3 -> `local.slice(0, 2) + "***@" + domain`
 * - local part length <= 2 -> `local.slice(0, 1) + "***@" + domain`
 */
export function maskEmailPrefix3(email: string): string {
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!clean) {
    return "";
  }
  const atIdx = clean.indexOf("@");
  if (atIdx <= 0 || atIdx === clean.length - 1) {
    return clean.length <= 2 ? `${clean.slice(0, 1)}***` : `${clean.slice(0, 3)}***`;
  }
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length >= 4) {
    return `${local.slice(0, 3)}***@${domain}`;
  }
  if (local.length === 3) {
    return `${local.slice(0, 2)}***@${domain}`;
  }
  return `${local.slice(0, 1)}***@${domain}`;
}

export const MemberServicePermissionsSchema = strictObject({
  antigravity: z.boolean().default(true),
  googleOne: z.boolean().default(false),
  youtubePremium: z.boolean().default(false),
  geminiPro: z.boolean().default(false),
  playFamily: z.boolean().default(false),
});
export type MemberServicePermissions = z.infer<typeof MemberServicePermissionsSchema>;

export const MemberProfileV1Schema = strictObject({
  v: z.literal(1).optional(),
  nickname: z.string().trim().min(1).max(64),
  note: z.string().max(128).optional(),
});
export type MemberProfileV1 = z.infer<typeof MemberProfileV1Schema>;

export const MemberProfileV2Schema = strictObject({
  v: z.literal(2),
  nickname: z.string().trim().min(1).max(64),
  emailMasked: z.string().trim().max(128).default(""),
  permissions: MemberServicePermissionsSchema,
  tags: z.array(z.string().trim().min(1).max(24)).max(8).default([]),
});
export type MemberProfileV2 = z.infer<typeof MemberProfileV2Schema>;

/**
 * Backward-compatible decoder for decrypted `e2ee_profile_blob` payloads
 * (handles both v0.5.0 v2 `{ v: 2, nickname, emailMasked, permissions, tags }` and legacy v1 `{ nickname }`).
 */
export function parseMemberProfileCompat(
  raw: unknown,
  fallbackNickname: string,
  accessPolicy?: AccessPolicy,
): MemberProfileV2 {
  const defaultPermissions: MemberServicePermissions = {
    antigravity: accessPolicy ? accessPolicy === "authorized" : true,
    googleOne: false,
    youtubePremium: false,
    geminiPro: false,
    playFamily: false,
  };
  const v2 = MemberProfileV2Schema.safeParse(raw);
  if (v2.success) {
    return v2.data;
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const nickname =
      typeof obj.nickname === "string" && obj.nickname.trim().length > 0
        ? obj.nickname.trim().slice(0, 64)
        : fallbackNickname;
    const emailMasked =
      typeof obj.emailMasked === "string" ? obj.emailMasked.trim().slice(0, 128) : "";
    const rawPerms =
      obj.permissions && typeof obj.permissions === "object" && !Array.isArray(obj.permissions)
        ? (obj.permissions as Record<string, unknown>)
        : null;
    const permissions: MemberServicePermissions = {
      antigravity:
        typeof rawPerms?.antigravity === "boolean"
          ? rawPerms.antigravity
          : defaultPermissions.antigravity,
      googleOne: Boolean(rawPerms?.googleOne),
      youtubePremium: Boolean(rawPerms?.youtubePremium),
      geminiPro: Boolean(rawPerms?.geminiPro),
      playFamily: Boolean(rawPerms?.playFamily),
    };
    const tags = Array.isArray(obj.tags)
      ? obj.tags
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 24))
          .slice(0, 8)
      : [];
    return {
      v: 2,
      nickname,
      emailMasked,
      permissions,
      tags,
    };
  }
  return {
    v: 2,
    nickname: fallbackNickname,
    emailMasked: "",
    permissions: defaultPermissions,
    tags: [],
  };
}

export const IntegrityStatusSchema = z.enum([
  "verified",
  "mismatch",
  "hook_suspect",
  "state_tampered",
  "unknown",
]);
export type IntegrityStatus = z.infer<typeof IntegrityStatusSchema>;

export const PluginInstallLiveStatusSchema = z.enum([
  "installed_online",
  "installed_idle",
  "installed_offline",
  "not_installed",
]);
export type PluginInstallLiveStatus = z.infer<typeof PluginInstallLiveStatusSchema>;

export const AnalysisSeveritySchema = z.enum([
  "ok",
  "info_pending_install",
  "warn_unattributed",
  "critical_unattributed",
  "critical_violation",
]);
export type AnalysisSeverity = z.infer<typeof AnalysisSeveritySchema>;

export const PolicyViolationKindSchema = z.enum([
  "restricted_usage_attempt",
  "restricted_usage_recorded",
  "integrity_mismatch",
  "state_tamper_detected",
  "hook_bypass_suspect",
]);
export type PolicyViolationKind = z.infer<typeof PolicyViolationKindSchema>;

export const ClientIntegrityPayloadSchema = strictObject({
  clientVersion: z.string().min(1).max(32),
  manifestHash: Hex64Schema.nullable().optional(),
  integrityUnavailable: z.boolean().optional(),
  hooksConfigHash: Hex64Schema.nullable().optional(),
  hookSeq: NonNegativeSafeIntSchema,
  hookLastAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  stateTamperCount: NonNegativeSafeIntSchema.optional(),
  attestReplyNonce: z.string().min(1).max(128).nullable().optional(),
});
export type ClientIntegrityPayload = z.infer<typeof ClientIntegrityPayloadSchema>;

export const PolicyViolationAlertSchema = strictObject({
  alertId: z.string().min(1).max(64),
  accountBlindId: Hex64Schema,
  actorRole: z.enum(["admin", "member"]),
  violationKind: PolicyViolationKindSchema,
  bucketId: BucketIdSchema.nullable().optional(),
  detailCode: z.string().max(128).nullable().optional(),
  occurredAtMs: NonNegativeSafeIntSchema,
});
export type PolicyViolationAlert = z.infer<typeof PolicyViolationAlertSchema>;

export const UnmonitoredUsageAnalysisSchema = strictObject({
  analysisSeverity: AnalysisSeveritySchema,
  authorizedNotInstalledBlindIds: z.array(Hex64Schema),
  authorizedOfflineOrSuspectBlindIds: z.array(Hex64Schema),
  restrictedViolationBlindIds: z.array(Hex64Schema),
  worstBucketId: BucketIdSchema.nullable(),
  officialUsedPct: z.number().min(0).max(100),
  reportedTotalUsedPct: z.number().min(0).max(200),
  unattributedGapPct: z.number().min(0).max(100),
  ghostDropPct: z.number().min(0).max(100).default(0),
});
export type UnmonitoredUsageAnalysis = z.infer<typeof UnmonitoredUsageAnalysisSchema>;

export const AgentRosterMemberTodayUsageSchema = strictObject({
  stepsCount: NonNegativeSafeIntSchema,
  totalTokens: NonNegativeSafeIntSchema,
  costMicroUsd: NonNegativeSafeIntSchema,
});
export type AgentRosterMemberTodayUsage = z.infer<
  typeof AgentRosterMemberTodayUsageSchema
>;

export const AgentRosterMemberSchema = strictObject({
  accountBlindId: Hex64Schema,
  role: z.enum(["admin", "member"]),
  accessPolicy: AccessPolicySchema,
  status: z.string().min(1).max(32),
  e2eeProfileBlob: E2eeCipherBlobSchema.nullable(),
  pluginInstalled: z.boolean(),
  activeStatus: PluginInstallLiveStatusSchema,
  lastSeenMs: NonNegativeSafeIntSchema.nullable(),
  integrityStatus: IntegrityStatusSchema,
  clientVersion: z.string().max(32).nullable(),
  activeDeviceCount: NonNegativeSafeIntSchema.optional(),
  latestClientVersion: z.string().max(32).nullable().optional(),
  issueOnOtherDevice: z.boolean().optional(),
  todayUsage: AgentRosterMemberTodayUsageSchema,
  usageWindows: z.array(strictObject({
    bucketId: z.string().min(1).max(100), windowResetAtMs: NonNegativeSafeIntSchema,
    usedPpm: PpmIntSchema, ceilingPpm: PpmIntSchema,
  })).max(64).optional(),
  liveWindowUsedPct: z.number().min(0).max(200).nullable(),
});
export type AgentRosterMember = z.infer<typeof AgentRosterMemberSchema>;

export const VIOLATION_DETAIL_CODE_RE = /^[a-z0-9._:-]{1,64}$/i;

export function sanitizeViolationDetailCode(
  raw: string | null | undefined,
): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const cleaned = raw
    .trim()
    .replace(/[^a-z0-9._:-]+/gi, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  if (!cleaned || !VIOLATION_DETAIL_CODE_RE.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

export const AgentViolationReportRequestSchema = strictObject({
  familyId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  violationKind: PolicyViolationKindSchema,
  bucketId: BucketIdSchema.optional(),
  detailCode: z.string().regex(VIOLATION_DETAIL_CODE_RE).max(64).optional(),
});
export type AgentViolationReportRequest = z.infer<
  typeof AgentViolationReportRequestSchema
>;

export const AgentViolationReportResponseSchema = strictObject({
  ok: z.boolean(),
  alertId: z.string().min(1).max(64),
  actorRole: z.enum(["admin", "member"]),
  serverTimeMs: NonNegativeSafeIntSchema,
});
export type AgentViolationReportResponse = z.infer<
  typeof AgentViolationReportResponseSchema
>;

export const UiLocaleSchema = z.enum(["zh-CN", "en"]).default("zh-CN");
export type UiLocale = z.infer<typeof UiLocaleSchema>;

/**
 * Strictly local-only runtime account state. NEVER transmitted to cloud!
 */
export const AccountRuntimeModeSchema = z.enum([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family",
]);
export type AccountRuntimeMode = z.infer<typeof AccountRuntimeModeSchema>;

export const E2eeRecordTypeSchema = z.enum([
  "member_profile",
  "device_label",
  "event_detail",
  "rollup_detail",
  "lease_hint",
  "grant_note",
  "chat_room_name",
  "chat_msg",
  "owner_model_summary",
  "chat_room_key",
  "family_ledger",
  "family_covenant",
]);
export type E2eeRecordType = z.infer<typeof E2eeRecordTypeSchema>;

// ============================================================================
// Outbound / Cloud Sync Closed Wire Schemas (docs/03 §4.3 & §5.3)
// ============================================================================

export const QuotaBucketSampleItemSchema = strictObject({
  bucketId: BucketIdSchema,
  remainingPpm: PpmIntSchema,
  resetAtMs: NonNegativeSafeIntSchema.nullable(),
});
export type QuotaBucketSampleItem = z.infer<typeof QuotaBucketSampleItemSchema>;

export const QuotaSampleEnvelopeSchema = strictObject({
  sampledAtMinuteMs: NonNegativeSafeIntSchema,
  buckets: z.array(QuotaBucketSampleItemSchema).max(32),
});
export type QuotaSampleEnvelope = z.infer<typeof QuotaSampleEnvelopeSchema>;

export const LeaseActionSchema = strictObject({
  op: z.enum(["none", "acquire", "renew", "release"]),
  leaseId: UuidV4Schema.optional(),
  bucketId: BucketIdSchema.optional(),
  workloadKind: WorkloadKindSchema.optional(),
  estBurnPpmPerMin: NonNegativeSafeIntSchema.optional(),
  ttlMs: z.number().int().min(1_000).max(180_000).optional(),
  expiresAtMs: NonNegativeSafeIntSchema.optional(),
  e2eeHintBlob: E2eeCipherBlobSchema.nullable().optional(),
});
export type LeaseAction = z.infer<typeof LeaseActionSchema>;

/**
 * Peer lease broadcast structure (`peerActiveLeases`).
 * Deliberately omits `accountBlindId` and `startedAtMs` for intra-family privacy (`docs/03` §4.1 & §5.3).
 */
export const ActiveLeaseSchema = strictObject({
  leaseId: UuidV4Schema,
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  estBurnPpmPerMin: NonNegativeSafeIntSchema,
  expiresAtMs: NonNegativeSafeIntSchema,
  e2eeHintBlob: E2eeCipherBlobSchema.nullable().optional(),
  isOwnOtherDevice: z.boolean().optional(),
});
export type ActiveLease = z.infer<typeof ActiveLeaseSchema>;

export const OutboundUsageEventSchema = strictObject({
  eventId: Hex64Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  occurredMinuteMs: NonNegativeSafeIntSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  totalTokens: NonNegativeSafeIntSchema,
  costMicroUsd: NonNegativeSafeIntSchema,
  pricingStatus: PricingStatusSchema,
  e2eeDetailBlob: E2eeCipherBlobSchema.nullable(),
  payloadHash: Hex64Schema,
});
export type OutboundUsageEvent = z.infer<typeof OutboundUsageEventSchema>;

export const OwnerSealedModelItemSchema = strictObject({
  scopeType: z.enum(["window", "daily"]),
  scopeKey: z.string().min(1).max(64),
  bucketId: BucketIdSchema,
  sealedModelBlob: OwnerSealedBlobSchema,
});
export type OwnerSealedModelItem = z.infer<typeof OwnerSealedModelItemSchema>;

export const PromptCreditsSampleSchema = strictObject({
  available: z.number().nullable(),
  monthly: z.number().nullable(),
  unexpectedDrop: z.boolean().optional(),
});
export type PromptCreditsSample = z.infer<typeof PromptCreditsSampleSchema>;

export const CalibrationSampleSchema = strictObject({
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  deltaRemainingPpm: PpmIntSchema,
  deltaCostMicroUsd: NonNegativeSafeIntSchema,
  sampledAtMinuteMs: NonNegativeSafeIntSchema,
});
export type CalibrationSample = z.infer<typeof CalibrationSampleSchema>;

export const DynamicPriceCatalogItemSchema = strictObject({
  modelPattern: z.string().min(1).max(128),
  displayName: z.string().min(1).max(128).optional(),
  familyBucket: z.string().min(1).max(48),
  inputPerM: z.number().min(0),
  outputPerM: z.number().min(0),
  cacheReadPerM: z.number().min(0),
  cacheWritePerM: z.number().min(0),
  effectiveFromMs: NonNegativeSafeIntSchema.optional(),
});
export type DynamicPriceCatalogItem = z.infer<
  typeof DynamicPriceCatalogItemSchema
>;

export const SlotQueueItemSchema = strictObject({
  queueId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  status: z.string().min(1).max(32),
  reservedFromMs: NonNegativeSafeIntSchema,
  reservedUntilMs: NonNegativeSafeIntSchema,
  graceRequestedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  isOwn: z.boolean().optional(),
});
export type SlotQueueItem = z.infer<typeof SlotQueueItemSchema>;

export const SessionWatermarkItemSchema = strictObject({
  sessionDigest: Hex64Schema,
  totalTokens: NonNegativeSafeIntSchema,
});
export type SessionWatermarkItem = z.infer<typeof SessionWatermarkItemSchema>;

export const SyncCoverageReportSchema = strictObject({
  scanCompleted: z.boolean(),
  usageThroughAtMs: NonNegativeSafeIntSchema,
  batchComplete: z.boolean(),
  scannedSurfaces: z.array(ScannedSurfaceSchema).max(4).optional(),
});
export type SyncCoverageReport = z.infer<typeof SyncCoverageReportSchema>;

export const SyncPulseRequestSchema = strictObject({
  schemaVersion: z.literal(2),
  familyId: UuidV4Schema,
  activeAccountBlindId: Hex64Schema,
  knownPolicyRevision: NonNegativeSafeIntSchema,
  confirmedPolicyRevision: NonNegativeSafeIntSchema.optional(),
  quotaSample: QuotaSampleEnvelopeSchema.nullable(),
  leaseAction: LeaseActionSchema,
  eventsBatch: z.array(OutboundUsageEventSchema).max(100),
  ownerSealedModelBlobs: z.array(OwnerSealedModelItemSchema).max(32).optional(),
  promptCredits: PromptCreditsSampleSchema.optional(),
  calibrationSamples: z.array(CalibrationSampleSchema).max(32).optional(),
  knownPriceCatalogVersion: NonNegativeSafeIntSchema.optional(),
  reportingPaused: z.boolean().optional(),
  clientIntegrity: ClientIntegrityPayloadSchema.optional(),
  sessionWatermarks: z.array(SessionWatermarkItemSchema).max(64).optional(),
  syncCoverage: SyncCoverageReportSchema.optional(),
});
export type SyncPulseRequest = z.infer<typeof SyncPulseRequestSchema>;

export const MemberBucketBudgetViewSchema = strictObject({
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  allocatedPpm: PpmIntSchema,
  allocationMode: SeatAllocationModeSchema.optional(),
  burstMaxPpm: PpmIntSchema,
  tailBurstMaxPpm: PpmIntSchema.optional(),
  tailPoolFloorPpm: PpmIntSchema.optional(),
  tailWindowMinutes: z.number().int().min(0).max(10_080).optional(),
  tailReleaseActive: z.boolean().optional(),
  effectiveCeilingPpm: PpmIntSchema.optional(),
  approvedExtraPpm: PpmIntSchema,
  myUsedPpm: ExtendedPpmIntSchema,
  poolOfficialRemainingPpm: PpmIntSchema.nullable(),
  elasticFreezeFloorPpm: PpmIntSchema.optional(),
  elasticFrozen: z.boolean(),
  hardBlockEnabled: z.boolean(),
  provisionalUsage: z.boolean().optional(),
  deferredPersonalLock: z.boolean().optional(),
  verificationState: PoolVerificationStateSchema.optional(),
  verifiedThroughAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  pendingAllocatedPpm: PpmIntSchema.nullable().optional(),
  pendingEffectiveAfterResetMs: NonNegativeSafeIntSchema.nullable().optional(),
  limitStatus: BucketLimitStatusSchema.optional(),
});
export type MemberBucketBudgetView = z.infer<
  typeof MemberBucketBudgetViewSchema
>;

export const PoolVerificationSummarySchema = strictObject({
  bucketId: BucketIdSchema,
  state: PoolVerificationStateSchema,
  coveredDeviceCount: NonNegativeSafeIntSchema,
  expectedDeviceCount: NonNegativeSafeIntSchema,
  unverifiedDeviceCount: NonNegativeSafeIntSchema,
  verifiedThroughAtMs: NonNegativeSafeIntSchema.nullable(),
  officialSampleAtMs: NonNegativeSafeIntSchema.nullable(),
  lastUploadAtMs: NonNegativeSafeIntSchema.nullable(),
  calibrationMode: CalibrationModeSchema,
});
export type PoolVerificationSummary = z.infer<
  typeof PoolVerificationSummarySchema
>;

export const PendingRefreshJobHintSchema = strictObject({
  jobId: UuidV4Schema,
  requestedAtMs: NonNegativeSafeIntSchema,
  expiresAtMs: NonNegativeSafeIntSchema,
  targetBucketId: BucketIdSchema.nullable().optional(),
});
export type PendingRefreshJobHint = z.infer<typeof PendingRefreshJobHintSchema>;

export const SelfBoostReceiptSchema = strictObject({
  ok: z.literal(true),
  grantId: UuidV4Schema,
  selfBoosted: z.literal(true),
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  previousCeilingPpm: PpmIntSchema,
  effectiveCeilingPpm: PpmIntSchema,
  approvedExtraPpm: PpmIntSchema,
  usableNow: z.boolean(),
  blockingReason: SelfBoostBlockingReasonSchema,
  pairedWeeklyBucketId: BucketIdSchema.nullable().optional(),
  pairedWeeklyUsedPpm: ExtendedPpmIntSchema.nullable().optional(),
  pairedWeeklyCeilingPpm: PpmIntSchema.nullable().optional(),
  serverTimeMs: NonNegativeSafeIntSchema.optional(),
});
export type SelfBoostReceipt = z.infer<typeof SelfBoostReceiptSchema>;

export const SelfBoostSampleStaleErrorSchema = strictObject({
  error: z.literal("sample_stale"),
  sampleAgeMs: NonNegativeSafeIntSchema,
  boostConsumed: z.literal(false),
  maxSampleAgeMs: NonNegativeSafeIntSchema.optional(),
  serverTimeMs: NonNegativeSafeIntSchema.optional(),
});
export type SelfBoostSampleStaleError = z.infer<
  typeof SelfBoostSampleStaleErrorSchema
>;

export const UsageChangeBreakdownSchema = strictObject({
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  updatedAtMs: NonNegativeSafeIntSchema,
  newScannedStepsPpm: z.number().int().min(-2_000_000).max(2_000_000),
  lateBackfillPpm: z.number().int().min(-2_000_000).max(2_000_000),
  pricingOrValuationDeltaPpm: z.number().int().min(-2_000_000).max(2_000_000),
  ceilingChangeDeltaPpm: z.number().int().min(-2_000_000).max(2_000_000),
  pricingSource: PricingSourceSchema.optional(),
});
export type UsageChangeBreakdown = z.infer<typeof UsageChangeBreakdownSchema>;

export const AgentRefreshJobClaimRequestSchema = strictObject({
  familyId: UuidV4Schema,
  activeAccountBlindId: Hex64Schema.nullable().optional(),
  jobId: UuidV4Schema.optional(),
});
export type AgentRefreshJobClaimRequest = z.infer<
  typeof AgentRefreshJobClaimRequestSchema
>;

export const AgentRefreshJobClaimItemSchema = strictObject({
  jobId: UuidV4Schema,
  claimId: UuidV4Schema,
  requestedAtMs: NonNegativeSafeIntSchema,
  claimedAtMs: NonNegativeSafeIntSchema,
  leaseExpiresAtMs: NonNegativeSafeIntSchema,
  expiresAtMs: NonNegativeSafeIntSchema,
  targetBucketId: BucketIdSchema.nullable().optional(),
});
export type AgentRefreshJobClaimItem = z.infer<
  typeof AgentRefreshJobClaimItemSchema
>;

export const AgentRefreshJobClaimResponseSchema = strictObject({
  ok: z.boolean(),
  job: AgentRefreshJobClaimItemSchema.nullable(),
  serverTimeMs: NonNegativeSafeIntSchema,
});
export type AgentRefreshJobClaimResponse = z.infer<
  typeof AgentRefreshJobClaimResponseSchema
>;

export const AgentRefreshJobFinishRequestSchema = strictObject({
  familyId: UuidV4Schema,
  jobId: UuidV4Schema,
  claimId: UuidV4Schema,
  outcome: z.enum(["completed", "failed"]),
  activeAccountBlindId: Hex64Schema.nullable().optional(),
  sampleObservedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  syncedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  failureReason: DeviceRefreshFailureReasonSchema.nullable().optional(),
});
export type AgentRefreshJobFinishRequest = z.infer<
  typeof AgentRefreshJobFinishRequestSchema
>;

export const AgentRefreshJobFinishResponseSchema = strictObject({
  ok: z.boolean(),
  status: DeviceRefreshJobStatusSchema,
  accepted: z.boolean(),
  reason: z.string().max(64).optional(),
  serverTimeMs: NonNegativeSafeIntSchema,
});
export type AgentRefreshJobFinishResponse = z.infer<
  typeof AgentRefreshJobFinishResponseSchema
>;

export const SyncPulseAckSchema = strictObject({
  inserted: NonNegativeSafeIntSchema,
  updated: NonNegativeSafeIntSchema,
  unchanged: NonNegativeSafeIntSchema,
});
export type SyncPulseAck = z.infer<typeof SyncPulseAckSchema>;

export const ReconciliationBucketStatusSchema = strictObject({
  bucketId: BucketIdSchema,
  officialUsedPct: z.number().min(0).max(100),
  reportedTotalUsedPct: z.number().min(0).max(200),
  unattributedGapPct: z.number().min(0).max(100),
  ghostDropPct: z.number().min(0).max(100).default(0),
  status: z.enum([
    "reconciled",
    "minor_drift",
    "alert_unattributed",
    "alert_ghost_drop",
  ]),
  suspectCount: NonNegativeSafeIntSchema.default(0),
  authorizedNotInstalledBlindIds: z.array(Hex64Schema).optional(),
  authorizedOfflineOrSuspectBlindIds: z.array(Hex64Schema).optional(),
  restrictedViolationBlindIds: z.array(Hex64Schema).optional(),
  analysisSeverity: AnalysisSeveritySchema.optional(),
  officialSampleAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  lastUploadAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  verifiedThroughAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  coveredDeviceCount: NonNegativeSafeIntSchema.optional(),
  expectedDeviceCount: NonNegativeSafeIntSchema.optional(),
  verificationState: PoolVerificationStateSchema.optional(),
  calibrationMode: CalibrationModeSchema.optional(),
});
export type ReconciliationBucketStatus = z.infer<
  typeof ReconciliationBucketStatusSchema
>;

export const AgentRosterResponseSchema = strictObject({
  serverTimeMs: NonNegativeSafeIntSchema,
  familyId: UuidV4Schema,
  policyRevision: NonNegativeSafeIntSchema,
  members: z.array(AgentRosterMemberSchema),
  reconciliation: z.array(ReconciliationBucketStatusSchema),
  unmonitoredAnalysis: UnmonitoredUsageAnalysisSchema.nullable(),
  recentViolations: z.array(PolicyViolationAlertSchema),
});
export type AgentRosterResponse = z.infer<typeof AgentRosterResponseSchema>;

export const VotingQuorumModeSchema = z.enum(["all", "active_24h", "online"]);
export type VotingQuorumMode = z.infer<typeof VotingQuorumModeSchema>;

export const PendingGrantSummarySchema = strictObject({
  grantId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  requesterAccountBlindId: Hex64Schema.optional(),
  bucketId: BucketIdSchema,
  bucketOfficialRemainingPpm: PpmIntSchema.nullable().optional(),
  windowResetAtMs: NonNegativeSafeIntSchema,
  extraPpm: PpmIntSchema,
  status: z.enum(["pending", "approved", "rejected", "expired", "withdrawn"]),
  e2eeReasonBlob: E2eeCipherBlobSchema.nullable().optional(),
  approveCount: NonNegativeSafeIntSchema.default(0),
  rejectCount: NonNegativeSafeIntSchema.default(0),
  requiredApprovals: NonNegativeSafeIntSchema.default(1),
  eligibleVoterCount: NonNegativeSafeIntSchema.default(1),
  myVote: z.enum(["approve", "reject"]).nullable().optional(),
  expiresAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  quorumMode: VotingQuorumModeSchema.optional(),
  createdAtMs: NonNegativeSafeIntSchema,
});
export type PendingGrantSummary = z.infer<typeof PendingGrantSummarySchema>;

export const SyncPulseMatchedResponseSchema = strictObject({
  serverTimeMs: NonNegativeSafeIntSchema,
  accountMatched: z.literal(true),
  accessPolicy: AccessPolicySchema,
  policyRevision: NonNegativeSafeIntSchema,
  ack: SyncPulseAckSchema,
  myBucketBudgets: z.array(MemberBucketBudgetViewSchema),
  peerActiveLeases: z.array(ActiveLeaseSchema),
  adminPublicKeySpkiB64: z.string().min(32).max(512).nullable().optional(),
  reconciliation: z.array(ReconciliationBucketStatusSchema).optional(),
  pendingGrants: z.array(PendingGrantSummarySchema).optional(),
  unreadChatCount: NonNegativeSafeIntSchema.optional(),
  droppedRestricted: z.array(Hex64Schema).optional(),
  priceCatalogVersion: NonNegativeSafeIntSchema.optional(),
  priceCatalog: z.array(DynamicPriceCatalogItemSchema).optional(),
  slotQueue: z.array(SlotQueueItemSchema).optional(),
  nextAttestNonce: z.string().min(1).max(128).nullable().optional(),
  rosterRevision: NonNegativeSafeIntSchema.optional(),
  unmonitoredAnalysis: UnmonitoredUsageAnalysisSchema.nullable().optional(),
  recentViolations: z.array(PolicyViolationAlertSchema).optional(),
  lockedBuckets: z.array(BucketIdSchema).max(32).optional(),
  wrappedDataKeyBlob: E2eeCipherBlobSchema.nullable().optional(),
  pendingRefreshJob: PendingRefreshJobHintSchema.nullable().optional(),
  poolVerification: z.array(PoolVerificationSummarySchema).max(16).optional(),
});

export const SyncPulseUnmatchedResponseSchema = strictObject({
  serverTimeMs: NonNegativeSafeIntSchema,
  accountMatched: z.literal(false),
});

export const SyncPulseResponseSchema = z.discriminatedUnion("accountMatched", [
  SyncPulseMatchedResponseSchema,
  SyncPulseUnmatchedResponseSchema,
]);
export type SyncPulseResponse = z.infer<typeof SyncPulseResponseSchema>;

export const DeviceEnrollRequestSchema = strictObject({
  enrollmentCode: z.string().min(12).max(128),
  deviceId: UuidV4Schema,
  publicKeySpkiB64: z.string().min(32).max(256),
  e2eeDeviceLabel: E2eeCipherBlobSchema.nullable().optional(),
});
export type DeviceEnrollRequest = z.infer<typeof DeviceEnrollRequestSchema>;

export const QuotaOverrideRequestOutboundSchema = strictObject({
  grantId: UuidV4Schema,
  familyId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  selfBoost: z.literal(true).optional(),
  requestedExtraPpm: z.number().int().min(10_000).max(1_000_000),
  e2eeReasonBlob: E2eeCipherBlobSchema.nullable(),
});
export type QuotaOverrideRequestOutbound = z.infer<
  typeof QuotaOverrideRequestOutboundSchema
>;

export const AgentGrantVoteRequestSchema = strictObject({
  familyId: UuidV4Schema,
  grantId: UuidV4Schema,
  voterAccountBlindId: Hex64Schema,
  vote: z.enum(["approve", "reject"]),
});
export type AgentGrantVoteRequest = z.infer<typeof AgentGrantVoteRequestSchema>;

export const ChatRoomKeyWrapItemSchema = strictObject({
  accountBlindId: Hex64Schema,
  keyVersion: z.number().int().min(1).default(1),
  wrappedKeyBlob: OwnerSealedBlobSchema,
});
export type ChatRoomKeyWrapItem = z.infer<typeof ChatRoomKeyWrapItemSchema>;

export const AgentChatRoomCreateSchema = strictObject({
  familyId: UuidV4Schema,
  roomId: UuidV4Schema,
  creatorAccountBlindId: Hex64Schema,
  e2eeRoomNameBlob: E2eeCipherBlobSchema,
  memberAccountBlindIds: z.array(Hex64Schema).min(1).max(6),
  roomKeyWraps: z.array(ChatRoomKeyWrapItemSchema).max(6).optional(),
});
export type AgentChatRoomCreate = z.infer<typeof AgentChatRoomCreateSchema>;

export const AgentChatMessageCreateSchema = strictObject({
  keyVersion: z.number().int().positive().optional(),
  familyId: UuidV4Schema,
  roomId: UuidV4Schema,
  msgId: UuidV4Schema,
  senderAccountBlindId: Hex64Schema,
  msgKind: z.enum(["text", "quota_card", "grant_ref"]).default("text"),
  e2eeBodyBlob: E2eeCipherBlobSchema,
  sentAtMs: NonNegativeSafeIntSchema,
});
export type AgentChatMessageCreate = z.infer<
  typeof AgentChatMessageCreateSchema
>;

export const AgentWebHandoffRequestSchema = strictObject({
  familyId: UuidV4Schema,
  accountBlindId: Hex64Schema,
});
export type AgentWebHandoffRequest = z.infer<
  typeof AgentWebHandoffRequestSchema
>;

export const AgentIdentityProbeRequestSchema = strictObject({
  accountBlindId: Hex64Schema,
  familyId: UuidV4Schema.optional(),
  memberEcdhPublicJwk: z.string().min(20).max(2048).optional(),
});
export type AgentIdentityProbeRequest = z.infer<
  typeof AgentIdentityProbeRequestSchema
>;

export const AgentIdentityProbeResponseSchema = strictObject({
  ok: z.boolean(),
  accountMatched: z.boolean(),
  realtimeAvailable: z.boolean().optional(),
  accessPolicy: AccessPolicySchema.nullable().optional(),
  serverTimeMs: NonNegativeSafeIntSchema,
});
export type AgentIdentityProbeResponse = z.infer<
  typeof AgentIdentityProbeResponseSchema
>;

export const AgentGrantWithdrawRequestSchema = strictObject({
  grantId: UuidV4Schema,
});
export type AgentGrantWithdrawRequest = z.infer<
  typeof AgentGrantWithdrawRequestSchema
>;

export const AgentSlotQueueActionRequestSchema = strictObject({
  accountBlindId: Hex64Schema.optional(),
  op: z.enum(["reserve", "release", "request_grace"]),
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  durationMinutes: z.number().int().min(1).max(480).optional(),
  targetLeaseId: UuidV4Schema.optional(),
  graceSeconds: z.number().int().min(10).max(3600).optional(),
});
export type AgentSlotQueueActionRequest = z.infer<
  typeof AgentSlotQueueActionRequestSchema
>;

export const LocalSyncHealthSchema = strictObject({
  lastSuccessAtMs: NonNegativeSafeIntSchema.nullable().default(null),
  lastAttemptAtMs: NonNegativeSafeIntSchema.nullable().default(null),
  lastErrorCode: z.string().max(128).nullable().default(null),
  pendingQueueCount: NonNegativeSafeIntSchema.default(0),
  consecutiveFailures: NonNegativeSafeIntSchema.default(0),
  clockOffsetMs: z.number().int().min(-86_400_000).max(86_400_000).default(0),
  proxyActive: z.boolean().default(false),
  upgradeRequired: z.boolean().optional(),
  minClientVersion: z.string().max(32).nullable().optional(),
  authRevoked: z.boolean().optional(),
  deadLetterCount: NonNegativeSafeIntSchema.optional(),
});
export type LocalSyncHealth = z.infer<typeof LocalSyncHealthSchema>;

export const LsSchemaHealthSchema = strictObject({
  status: z.enum(["ok", "degraded", "drift_detected"]),
  unknownTagCount: NonNegativeSafeIntSchema,
  unknownTagsSample: z.array(z.number().int().min(0)).max(16).default([]),
  fallbackStreak: NonNegativeSafeIntSchema,
  totalDecoded: NonNegativeSafeIntSchema,
  lastUpdatedAtMs: NonNegativeSafeIntSchema,
});
export type LsSchemaHealth = z.infer<typeof LsSchemaHealthSchema>;

export const BucketBurnRateSummarySchema = strictObject({
  bucketId: BucketIdSchema,
  estBurnPpmPerMin: z.number().min(0),
  projectedExhaustAtMs: NonNegativeSafeIntSchema.nullable(),
  minutesToExhaust: z.number().min(0).nullable(),
  willExhaustBeforeReset: z.boolean(),
  sampleCount: NonNegativeSafeIntSchema,
});
export type BucketBurnRateSummary = z.infer<typeof BucketBurnRateSummarySchema>;

export const GeminiFallbackHintSchema = strictObject({
  recommended: z.boolean(),
  thirdPartyBucketId: BucketIdSchema,
  geminiBucketId: BucketIdSchema,
  thirdPartyRemainingPct: z.number().min(0).max(100),
  geminiRemainingPct: z.number().min(0).max(100),
  reasonZh: z.string().max(240),
  reasonEn: z.string().max(240),
  direction: z.enum(["3p_to_gemini", "gemini_to_3p"]).optional(),
  targetBucketId: BucketIdSchema.optional(),
  targetFresh: z.boolean().optional(),
  needsRefresh: z.boolean().optional(),
  targetPersonalHeadroomPpm: ExtendedPpmIntSchema.nullable().optional(),
});
export type GeminiFallbackHint = z.infer<typeof GeminiFallbackHintSchema>;

export const SpikeAlertStateSchema = strictObject({
  active: z.boolean(),
  bucketId: BucketIdSchema,
  deltaPpm: PpmIntSchema,
  windowMinutes: z.number().int().min(1).max(60),
  detectedAtMs: NonNegativeSafeIntSchema,
});
export type SpikeAlertState = z.infer<typeof SpikeAlertStateSchema>;

export const SwarmTreeRollupViewSchema = strictObject({
  rootSessionKey: z.string().min(1).max(64),
  stepsCount: NonNegativeSafeIntSchema,
  totalTokens: NonNegativeSafeIntSchema,
  costMicroUsd: NonNegativeSafeIntSchema,
  thinkingTokens: NonNegativeSafeIntSchema,
  compactionTokens: NonNegativeSafeIntSchema,
});
export type SwarmTreeRollupView = z.infer<typeof SwarmTreeRollupViewSchema>;

export const QuietHoursConfigSchema = strictObject({
  enabled: z.boolean().default(false),
  startHour: z.number().int().min(0).max(23).default(23),
  endHour: z.number().int().min(0).max(23).default(8),
  maxUtilizationPpm: PpmIntSchema.default(600_000),
});
export type QuietHoursConfig = z.infer<typeof QuietHoursConfigSchema>;

// ============================================================================
// Local Runtime Schemas (${PLUGIN_DATA}/quota-state.json & config.json)
// ============================================================================

export const LocalQuotaBucketStateSchema = strictObject({
  bucketId: BucketIdSchema,
  displayName: z.string().min(1).max(120),
  groupName: z.string().min(1).max(120),
  window: z.string().min(1).max(32),
  remainingFraction: z.number().min(0).max(1),
  remainingPpm: PpmIntSchema,
  resetTimeIso: z.string().nullable(),
  resetAtMs: NonNegativeSafeIntSchema.nullable(),
  untouched: z.boolean(),
  likelyReset: z.boolean(),
});
export type LocalQuotaBucketState = z.infer<typeof LocalQuotaBucketStateSchema>;

export const AiCreditsSnapshotSchema = strictObject({
  userTierId: z.string().nullable(),
  userTierName: z.string().nullable(),
  availablePromptCredits: z.number().nullable(),
  availableFlowCredits: z.number().nullable().optional().default(null),
  monthlyPromptCredits: z.number().nullable(),
  monthlyFlowCredits: z.number().nullable().optional().default(null),
});
export type AiCreditsSnapshot = z.infer<typeof AiCreditsSnapshotSchema>;

export const QuotaStateSnapshotSchema = strictObject({
  schemaVersion: z.literal(2),
  locale: UiLocaleSchema,
  updatedAtMs: NonNegativeSafeIntSchema,
  quotaUpdatedAtMs: NonNegativeSafeIntSchema.optional(),
  // Last successful joint desktop sample + member ledger, scoped to this identity.
  confirmedMemberUsage: z.array(strictObject({
    bucketId: BucketIdSchema, windowResetAtMs: NonNegativeSafeIntSchema, usedPpm: PpmIntSchema,
  })).max(32).optional(),
  quotaSource: z.enum(["desktop", "cli"]).optional(),
  quotaError: z.enum(["identity_pending", "ls_unavailable", "quota_unavailable", "signed_out"]).optional(),
  identityGeneration: NonNegativeSafeIntSchema.optional(),
  realtimeAvailable: z.boolean().optional(),
  identityError: z.string().max(128).optional(),
  grantsUpdatedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  lsVersion: z.string().nullable(),
  mode: AccountRuntimeModeSchema,
  activeAccountBlindId: Hex64Schema.nullable(),
  confirmedAccountFingerprint: Hex64Schema.nullable(),
  pendingSwitch: z.boolean(),
  storageUnverified: z.boolean().optional(),
  reportingPaused: z.boolean().optional(),
  inFlightReservedPpm: PpmIntSchema.optional(),
  promptCreditsUnexpectedDrop: z.boolean().optional(),
  previousAvailablePromptCredits: z.number().nullable().optional(),
  zeroCreditBurnEnabled: z.boolean(),
  zeroCreditBurnLocked: z.boolean().optional(),
  lockedBuckets: z.array(BucketIdSchema).max(32).optional(),
  economyAutopilotEnabled: z.boolean().default(false),
  economyAutoActivateBelowPpm: PpmIntSchema.default(150_000),
  economyTargetModel: z.string().min(1).max(128).default("gemini-2.5-pro"),
  swarmPreflightMinRemainingPpm: PpmIntSchema,
  softWarn80Ppm: PpmIntSchema,
  sprintWarn95Ppm: PpmIntSchema,
  hardBlock100Ppm: ExtendedPpmIntSchema,
  runawayLoopHardCapPpm: ExtendedPpmIntSchema,
  quietHours: QuietHoursConfigSchema.optional(),
  composerHudEnabled: z.boolean().default(true),
  composerLocalStatsEnabled: z.boolean().default(true),
  composerCoexistCompact: z.boolean().default(true),
  sidebarAccountSwitcherEnabled: z.boolean().default(true),
  votePopupEnabled: z.boolean().default(true),
  credits: AiCreditsSnapshotSchema.nullable(),
  buckets: z.array(LocalQuotaBucketStateSchema),
  myBucketBudgets: z.array(MemberBucketBudgetViewSchema),
  peerActiveLeases: z.array(ActiveLeaseSchema),
  reconciliation: z.array(ReconciliationBucketStatusSchema).optional(),
  pendingGrants: z.array(PendingGrantSummarySchema).optional(),
  slotQueue: z.array(SlotQueueItemSchema).optional(),
  unreadChatCount: NonNegativeSafeIntSchema.optional(),
  activeLocalContextTokens: NonNegativeSafeIntSchema.optional(),
  activeLocalCacheHitRatio: z.number().min(0).max(1).optional(),
  syncHealth: LocalSyncHealthSchema.optional(),
  lsSchemaHealth: LsSchemaHealthSchema.optional(),
  burnRateByBucket: z.record(BucketIdSchema, BucketBurnRateSummarySchema).optional(),
  bindingBucketId: BucketIdSchema.nullable().optional(),
  geminiFallbackHint: GeminiFallbackHintSchema.nullable().optional(),
  spikeAlert: SpikeAlertStateSchema.nullable().optional(),
  swarmTreeRollups: z.array(SwarmTreeRollupViewSchema).max(16).optional(),
  configWarning: z.string().max(256).nullable().optional(),
  unmonitoredAnalysis: UnmonitoredUsageAnalysisSchema.nullable().optional(),
  recentViolations: z.array(PolicyViolationAlertSchema).optional(),
  nextAttestNonce: z.string().min(1).max(128).nullable().optional(),
  rosterRevision: NonNegativeSafeIntSchema.optional(),
  localIntegrityStatus: IntegrityStatusSchema.optional(),
  localIntegrityModifiedFiles: z.array(z.string().max(128)).max(32).optional(),
  stateTamperDetected: z.boolean().optional(),
  poolVerification: z.array(PoolVerificationSummarySchema).max(16).optional(),
  usageChangeBreakdowns: z.array(UsageChangeBreakdownSchema).max(16).optional(),
  lastSelfBoostReceipt: SelfBoostReceiptSchema.nullable().optional(),
  pendingRefreshJob: PendingRefreshJobHintSchema.nullable().optional(),
  activeSurface: ScannedSurfaceSchema.optional(),
  usageThroughAtMs: NonNegativeSafeIntSchema.optional(),
  confirmedPolicyRevision: NonNegativeSafeIntSchema.optional(),
  sealMac: Hex64Schema.optional(),
});
export type QuotaStateSnapshot = z.infer<typeof QuotaStateSnapshotSchema>;

export const ActiveIdentitySnapshotSchema = strictObject({
  localFingerprint: Hex64Schema.nullable(),
  accountBlindId: Hex64Schema.nullable(),
  mode: AccountRuntimeModeSchema,
  detectedAtMs: NonNegativeSafeIntSchema,
  appStorageMtimeMs: NonNegativeSafeIntSchema.nullable(),
  sealMac: Hex64Schema.optional(),
});
export type ActiveIdentitySnapshot = z.infer<typeof ActiveIdentitySnapshotSchema>;

// Device keys remain in the OS vault. The first binding anchors this installation's state MAC.
export const FamilyLinkSchema = strictObject({
  familyId: UuidV4Schema, deviceId: UuidV4Schema,
  hubApiBaseUrl: z.string().url(), dashboardBaseUrl: z.string().url().nullable(),
  accounts: z.array(strictObject({
    fingerprint: Hex64Schema, blind: Hex64Schema, authorized: z.boolean(),
  })).max(16),
});
export type FamilyLink = z.infer<typeof FamilyLinkSchema>;

export const LocalConfigSchema = strictObject({
  familyLinks: z.array(FamilyLinkSchema).max(16).optional(),
  schemaVersion: z.literal(2),
  locale: UiLocaleSchema,
  deviceId: UuidV4Schema,
  familyId: UuidV4Schema.nullable().default(null),
  hubApiBaseUrl: z.string().url().nullable().default(null),
  dashboardBaseUrl: z.string().url().nullable().default(null),
  privacyMode: PrivacyModeSchema.default("e2ee_strict"),
  personalAccountBlindIds: z.array(Hex64Schema).max(32).default([]),
  knownFamilyAccountBlindIds: z.array(Hex64Schema).max(16).default([]),
  adminPublicKeySpkiB64: z.string().min(32).max(512).nullable().default(null),
  clockOffsetMs: z.number().int().min(-86_400_000).max(86_400_000).default(0),
  proxyUrl: z.string().max(256).nullable().default(null),
  reportingPaused: z.boolean().default(false),
  cnyRate: z.number().min(1).max(20).default(7.25),
  knownPolicyRevision: NonNegativeSafeIntSchema.default(0),
  knownPriceCatalogVersion: NonNegativeSafeIntSchema.default(0),
  quietHours: QuietHoursConfigSchema.optional(),
  swarmTreeCostCapMicroUsd: NonNegativeSafeIntSchema.nullable().default(null),
  privacyBlurEnabled: z.boolean().default(false),
  lastConfigSalvageWarning: z.string().max(256).nullable().default(null),
  zeroCreditBurnEnabled: z.boolean().default(true),
  /** Deprecated v1 flag — v2.0 NEVER auto-downgrades models; kept only for clean config migration. */
  economyAutopilotEnabled: z.boolean().default(false),
  economyAutoActivateBelowPpm: PpmIntSchema.default(150_000),
  economyTargetModel: z.string().min(1).max(128).default("gemini-2.5-pro"),
  swarmPreflightMinRemainingPpm: PpmIntSchema.default(200_000),
  softWarn80Ppm: PpmIntSchema.default(800_000),
  sprintWarn95Ppm: PpmIntSchema.default(950_000),
  hardBlock100Ppm: ExtendedPpmIntSchema.default(1_000_000),
  runawayLoopHardCapPpm: ExtendedPpmIntSchema.default(1_050_000),
  composerHudEnabled: z.boolean().default(true),
  composerLocalStatsEnabled: z.boolean().default(true),
  composerCoexistCompact: z.boolean().default(true),
  sidebarAccountSwitcherEnabled: z.boolean().default(true),
  votePopupEnabled: z.boolean().default(true),
  experimentalLocalColdVaultSwap: z.boolean().default(false),
  sealMac: Hex64Schema.optional(),
});
export type LocalConfig = z.infer<typeof LocalConfigSchema>;

export const OutboundAuditEntrySchema = strictObject({
  timestampMs: NonNegativeSafeIntSchema,
  method: z.enum(["GET", "POST", "PUT", "DELETE", "WS"]),
  url: z.string().min(1).max(512),
  endpointPath: z.string().min(1).max(256),
  byteLength: NonNegativeSafeIntSchema,
  dryRun: z.boolean(),
  statusCode: z.number().int().min(100).max(599).nullable(),
  schemaValidated: z.literal(true),
  payload: z.unknown(),
});
export type OutboundAuditEntry = z.infer<typeof OutboundAuditEntrySchema>;

// ============================================================================
// 12-Category Forbidden Outbound Data Guard (docs/03 §3.2 & §4.3)
// ============================================================================

export type ForbiddenDataCategory =
  | "01_PROMPT_USER_INPUT"
  | "02_AI_RESPONSE_THINKING"
  | "03_CODE_DIFF_RAW_ERROR"
  | "04_WORKSPACE_FILE_PATH"
  | "05_GIT_IDENTITY"
  | "06_RAW_OR_MASKED_EMAIL"
  | "07_OAUTH_OR_SECRET_TOKEN"
  | "08_COOKIE_WEBVIEW_STATE"
  | "09_OS_USER_HOST_HARDWARE"
  | "10_CLIENT_IP_GEOLOCATION"
  | "11_RAW_CONVERSATION_UUID"
  | "12_PERSONAL_BYPASS_ACTIVITY";

export class PrivacyPolicyViolationError extends Error {
  public readonly category: ForbiddenDataCategory;
  public readonly fieldPath: string;

  constructor(
    category: ForbiddenDataCategory,
    fieldPath: string,
    detail: string,
  ) {
    super(`[Zero-Exfiltration Violation: ${category}] at ${fieldPath}: ${detail}`);
    this.name = "PrivacyPolicyViolationError";
    this.category = category;
    this.fieldPath = fieldPath;
  }
}

const FORBIDDEN_KEY_CATEGORY_MAP: Readonly<
  Record<string, ForbiddenDataCategory>
> = {
  // 01: Prompt & User Input
  prompt: "01_PROMPT_USER_INPUT",
  userinput: "01_PROMPT_USER_INPUT",
  lastuserinput: "01_PROMPT_USER_INPUT",
  query: "01_PROMPT_USER_INPUT",
  content: "01_PROMPT_USER_INPUT",
  messages: "01_PROMPT_USER_INPUT",
  userprompt: "01_PROMPT_USER_INPUT",
  // 02: AI Response & Thinking
  plannerresponse: "02_AI_RESPONSE_THINKING",
  thinking: "02_AI_RESPONSE_THINKING",
  reasoning: "02_AI_RESPONSE_THINKING",
  toolcalls: "02_AI_RESPONSE_THINKING",
  toolcall: "02_AI_RESPONSE_THINKING",
  toolargs: "02_AI_RESPONSE_THINKING",
  toolinput: "02_AI_RESPONSE_THINKING",
  toolresponse: "02_AI_RESPONSE_THINKING",
  transcript: "02_AI_RESPONSE_THINKING",
  // 03: Code, Diff & Raw Error Strings
  code: "03_CODE_DIFF_RAW_ERROR",
  diff: "03_CODE_DIFF_RAW_ERROR",
  patch: "03_CODE_DIFF_RAW_ERROR",
  errortext: "03_CODE_DIFF_RAW_ERROR",
  errormessage: "03_CODE_DIFF_RAW_ERROR",
  retryerrors: "03_CODE_DIFF_RAW_ERROR",
  stack: "03_CODE_DIFF_RAW_ERROR",
  stacktrace: "03_CODE_DIFF_RAW_ERROR",
  stderr: "03_CODE_DIFF_RAW_ERROR",
  stdout: "03_CODE_DIFF_RAW_ERROR",
  // 04: Workspace & File Paths
  cwd: "04_WORKSPACE_FILE_PATH",
  workspace: "04_WORKSPACE_FILE_PATH",
  workspacepath: "04_WORKSPACE_FILE_PATH",
  workspacepaths: "04_WORKSPACE_FILE_PATH",
  workspaceuris: "04_WORKSPACE_FILE_PATH",
  projectname: "04_WORKSPACE_FILE_PATH",
  projectpath: "04_WORKSPACE_FILE_PATH",
  transcriptpath: "04_WORKSPACE_FILE_PATH",
  artifactdirectorypath: "04_WORKSPACE_FILE_PATH",
  filepath: "04_WORKSPACE_FILE_PATH",
  // 05: Git Repository Identity
  giturl: "05_GIT_IDENTITY",
  remoteurl: "05_GIT_IDENTITY",
  branch: "05_GIT_IDENTITY",
  branchname: "05_GIT_IDENTITY",
  commit: "05_GIT_IDENTITY",
  commitsha: "05_GIT_IDENTITY",
  gitemail: "05_GIT_IDENTITY",
  // 06: Raw or Half-Masked Google Email
  email: "06_RAW_OR_MASKED_EMAIL",
  accountemail: "06_RAW_OR_MASKED_EMAIL",
  useremail: "06_RAW_OR_MASKED_EMAIL",
  emailmasked: "06_RAW_OR_MASKED_EMAIL",
  idtokenemail: "06_RAW_OR_MASKED_EMAIL",
  lastloginusername: "06_RAW_OR_MASKED_EMAIL",
  // 07: OAuth & Secret Credentials
  accesstoken: "07_OAUTH_OR_SECRET_TOKEN",
  refreshtoken: "07_OAUTH_OR_SECRET_TOKEN",
  idtoken: "07_OAUTH_OR_SECRET_TOKEN",
  csrftoken: "07_OAUTH_OR_SECRET_TOKEN",
  credential: "07_OAUTH_OR_SECRET_TOKEN",
  credentialblob: "07_OAUTH_OR_SECRET_TOKEN",
  passkey: "07_OAUTH_OR_SECRET_TOKEN",
  familypasskey: "07_OAUTH_OR_SECRET_TOKEN",
  ownerkey: "07_OAUTH_OR_SECRET_TOKEN",
  ownermasterkey: "07_OAUTH_OR_SECRET_TOKEN",
  adminprivatekey: "07_OAUTH_OR_SECRET_TOKEN",
  privatekey: "07_OAUTH_OR_SECRET_TOKEN",
  // Local-only session context/speed telemetry MUST NEVER be uploaded
  contextcategories: "02_AI_RESPONSE_THINKING",
  localsessiontelemetry: "02_AI_RESPONSE_THINKING",
  // 08: Cookies & WebView Session
  cookie: "08_COOKIE_WEBVIEW_STATE",
  cookies: "08_COOKIE_WEBVIEW_STATE",
  cfauthorization: "08_COOKIE_WEBVIEW_STATE",
  localstorage: "08_COOKIE_WEBVIEW_STATE",
  // 09: Windows Username, Hostname & Hardware IDs
  username: "09_OS_USER_HOST_HARDWARE",
  osusername: "09_OS_USER_HOST_HARDWARE",
  hostname: "09_OS_USER_HOST_HARDWARE",
  computername: "09_OS_USER_HOST_HARDWARE",
  macaddress: "09_OS_USER_HOST_HARDWARE",
  machineguid: "09_OS_USER_HOST_HARDWARE",
  serialnumber: "09_OS_USER_HOST_HARDWARE",
  // 10: Client IP & Geolocation
  ip: "10_CLIENT_IP_GEOLOCATION",
  clientip: "10_CLIENT_IP_GEOLOCATION",
  cfconnectingip: "10_CLIENT_IP_GEOLOCATION",
  geolocation: "10_CLIENT_IP_GEOLOCATION",
  city: "10_CLIENT_IP_GEOLOCATION",
  country: "10_CLIENT_IP_GEOLOCATION",
  // 11: Raw Conversation / Session UUIDs
  sessionid: "11_RAW_CONVERSATION_UUID",
  conversationid: "11_RAW_CONVERSATION_UUID",
  parentconversationid: "11_RAW_CONVERSATION_UUID",
  rootconversationid: "11_RAW_CONVERSATION_UUID",
  // 12: Personal Non-Family Bypass Activity Telemetry
  nonfamilybypass: "12_PERSONAL_BYPASS_ACTIVITY",
  activeaccountmode: "12_PERSONAL_BYPASS_ACTIVITY",
  personalbypass: "12_PERSONAL_BYPASS_ACTIVITY",
};

// Runtime-constructed token regexes so static OSS scanners never see literal token prefixes in source code
const OAUTH_ACCESS_RE = new RegExp(["ya", "29", "\\.[A-Za-z0-9._-]{6,}"].join(""));
const OAUTH_REFRESH_RE = new RegExp(["1", "//", "0[A-Za-z0-9._-]{6,}"].join(""));
const GITHUB_PAT_RE = new RegExp(["ghp", "_", "[A-Za-z0-9]{16,}"].join(""));
const GOOGLE_API_KEY_RE = new RegExp(["AIza", "Sy", "[A-Za-z0-9_-]{20,}"].join(""));
const JWT_RE = new RegExp(
  ["\\bey", "J[A-Za-z0-9_-]{9,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\b"].join(""),
);
const PEM_KEY_RE = new RegExp(
  ["-----BEGIN [A-Z0-9 ]*PRI", "VATE KEY-----"].join(""),
);

const EMAIL_VALUE_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const MASKED_EMAIL_VALUE_RE = /[A-Za-z0-9]+\*{2,}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const WIN_PATH_VALUE_RE = /\b[A-Za-z]:[\\/][^\s"']+/;
const UNC_PATH_VALUE_RE = /\\\\[A-Za-z0-9_.-]+\\[A-Za-z0-9_.$ -]+/;
const POSIX_PATH_VALUE_RE =
  /(?:^|[\s"'])\/(?:Users|home|root|var|etc|opt|mnt|private)\/[^\s"']+/i;
const OPAQUE_SESSION_TOKEN_RE =
  /\bagy-(?:fam|own|msess|handoff)-(?:v\d|s\d)-[A-Za-z0-9._-]{8,}/;
const GIT_REMOTE_VALUE_RE =
  /(?:ssh:\/\/git@|git@[A-Za-z0-9.-]+:|https?:\/\/[A-Za-z0-9.-]+\/[^\s"']+\.git\b)/i;
const IPV4_VALUE_RE =
  /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/;
const IPV6_CANDIDATE_RE =
  /(?:^|[\s"'(\[=,/])([0-9a-fA-F:]{2,45}(?:%[A-Za-z0-9_.-]+)?)(?=$|[\s"')\],/;])/g;

function containsIpv6AddressLiteral(val: string): boolean {
  if (!val.includes(":")) {
    return false;
  }
  const trimmed = val.trim().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (trimmed.includes(":") && net.isIP(trimmed) === 6) {
    return true;
  }
  IPV6_CANDIDATE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IPV6_CANDIDATE_RE.exec(val)) !== null) {
    const raw = (match[1] ?? "").split("%")[0] ?? "";
    if (!raw.includes(":")) {
      continue;
    }
    // Require either '::' compression or >= 3 colons so HH:MM:SS timestamps never false-positive
    const colonCount = (raw.match(/:/g) ?? []).length;
    if (!raw.includes("::") && colonCount < 3) {
      continue;
    }
    if (net.isIP(raw) === 6) {
      return true;
    }
  }
  return false;
}

function normalizeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

function inspectStringValue(val: string, fieldPath: string): void {
  if (val.toLowerCase().includes("non_family_bypass")) {
    throw new PrivacyPolicyViolationError(
      "12_PERSONAL_BYPASS_ACTIVITY",
      fieldPath,
      "Personal non-family bypass state must never be reported",
    );
  }
  if (
    OAUTH_ACCESS_RE.test(val) ||
    OAUTH_REFRESH_RE.test(val) ||
    GITHUB_PAT_RE.test(val) ||
    GOOGLE_API_KEY_RE.test(val) ||
    JWT_RE.test(val) ||
    PEM_KEY_RE.test(val) ||
    OPAQUE_SESSION_TOKEN_RE.test(val)
  ) {
    throw new PrivacyPolicyViolationError(
      "07_OAUTH_OR_SECRET_TOKEN",
      fieldPath,
      "Credential or secret token signature detected in outbound string",
    );
  }
  if (GIT_REMOTE_VALUE_RE.test(val)) {
    throw new PrivacyPolicyViolationError(
      "05_GIT_IDENTITY",
      fieldPath,
      "Git remote repository URL detected in outbound string",
    );
  }
  if (MASKED_EMAIL_VALUE_RE.test(val) || EMAIL_VALUE_RE.test(val)) {
    throw new PrivacyPolicyViolationError(
      "06_RAW_OR_MASKED_EMAIL",
      fieldPath,
      "Raw or half-masked email address detected in outbound string",
    );
  }
  if (
    WIN_PATH_VALUE_RE.test(val) ||
    UNC_PATH_VALUE_RE.test(val) ||
    POSIX_PATH_VALUE_RE.test(val)
  ) {
    throw new PrivacyPolicyViolationError(
      "04_WORKSPACE_FILE_PATH",
      fieldPath,
      "Filesystem path detected in outbound string",
    );
  }
  if (IPV4_VALUE_RE.test(val) || containsIpv6AddressLiteral(val)) {
    throw new PrivacyPolicyViolationError(
      "10_CLIENT_IP_GEOLOCATION",
      fieldPath,
      "IPv4/IPv6 address literal detected in outbound string",
    );
  }
}

/**
 * Deeply inspects any outbound object/array/primitive before serialization or socket egress.
 * Throws `PrivacyPolicyViolationError` immediately if any of the 12 forbidden categories is found.
 */
export function assertZeroForbiddenOutboundData(
  value: unknown,
  fieldPath = "$",
  seen = new Set<object>(),
): void {
  if (value === null || value === undefined) {
    return;
  }
  if (typeof value === "string") {
    inspectStringValue(value, fieldPath);
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return;
  }
  if (typeof value !== "object") {
    throw new PrivacyPolicyViolationError(
      "03_CODE_DIFF_RAW_ERROR",
      fieldPath,
      `Unsupported non-JSON primitive type: ${typeof value}`,
    );
  }

  if (seen.has(value)) {
    return;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertZeroForbiddenOutboundData(value[i], `${fieldPath}[${i}]`, seen);
    }
    return;
  }

  for (const [rawKey, childVal] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const childPath = `${fieldPath}.${rawKey}`;
    const norm = normalizeKey(rawKey);
    const forbiddenCategory = FORBIDDEN_KEY_CATEGORY_MAP[norm];
    if (forbiddenCategory) {
      throw new PrivacyPolicyViolationError(
        forbiddenCategory,
        childPath,
        `Forbidden outbound key "${rawKey}" is strictly prohibited`,
      );
    }
    assertZeroForbiddenOutboundData(childVal, childPath, seen);
  }
}

/**
 * Recursively strips any forbidden keys from an untrusted diagnostic object for safe local inspection.
 */
export function stripForbiddenKeysRecursive(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenKeysRecursive(item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const norm = normalizeKey(k);
      if (FORBIDDEN_KEY_CATEGORY_MAP[norm]) {
        continue;
      }
      out[k] = stripForbiddenKeysRecursive(v);
    }
    return out;
  }
  return value;
}
