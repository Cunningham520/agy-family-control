import { z } from "zod";

export interface Env {
  DB: D1Database;
  FAMILY_HUB: DurableObjectNamespace;
  DASHBOARD_HOST: string;
  AGENT_API_HOST: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  REQUIRE_CLOUDFLARE_ACCESS_EDGE?: string;
  SERVER_ACCESS_PEPPER: string;
  DASHBOARD_ADMIN_TOKEN?: string;
  EPHEMERAL_RL_SECRET?: string;
  AGENT_RATE_LIMITER?: RateLimit;
  ENROLL_RATE_LIMITER?: RateLimit;
  RL_DASHBOARD?: RateLimit;
  /** Optional deterministic clock override used exclusively by unit tests. */
  __TEST_NOW_MS?: () => number;
  /** Optional JWKS fetch override used exclusively by unit tests. */
  __TEST_JWKS_FETCHER?: (url: string) => Promise<Response>;
  /** Optional outbound webhook fetch override used exclusively by unit tests. */
  __TEST_WEBHOOK_FETCHER?: (
    url: string,
    init?: RequestInit,
  ) => Promise<Response>;
}

export function getNowMs(env?: Pick<Env, "__TEST_NOW_MS">): number {
  return env?.__TEST_NOW_MS ? env.__TEST_NOW_MS() : Date.now();
}

export const MAX_AGENT_BODY_BYTES = 64 * 1024; // 64 KiB strict hard limit
export const CLOCK_SKEW_MAX_MS = 60_000; // ±60s
export const NONCE_TTL_MS = 120_000; // 120s anti-replay window
export const LEASE_MAX_TTL_MS = 180_000; // 180s self-healing lease cap
export const ENROLL_CODE_TTL_MS = 15 * 60_000; // 15 minutes default
export const ENROLL_CODE_MIN_TTL_SEC = 900;
export const ENROLL_CODE_MAX_TTL_SEC = 86_400;
export const DO_FLUSH_INTERVAL_MS = 5 * 60_000; // 5-minute D1 batch flush
export const DEVICE_FLUSH_TOUCH_INTERVAL_MS = 15 * 60_000; // 15-minute low-write-amp touch
export const INGESTED_RETENTION_MS = 90 * 24 * 60 * 60_000; // 90-day dedup baseline
export const D1_PRUNE_INTERVAL_MS = 24 * 60 * 60_000; // 24h low-freq D1 TTL pruning
export const RESET_BUCKET_MS = 300_000; // 5-minute resetAtMs normalization bucket
export const RESET_ROLLOVER_HYSTERESIS_MS = 120_000; // > prev + 120s required for new window
export const MAX_FUTURE_RESET_MS = 8 * 24 * 60 * 60_000; // +8d upper bound anti-poisoning
export const RECONCILIATION_GRACE_MS = 10 * 60_000; // 10-minute backfill grace
export const RECONCILIATION_GRACE_PULSES = 2; // 2-pulse backfill grace
export const RECONCILIATION_ALERT_COOLDOWN_MS = 15 * 60_000; // 15-minute WS alert dedupe
export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60_000; // 15 minutes
export const PIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_WEBHOOKS_PER_FAMILY = 10;

export function normalizeWindowResetAtMs(
  rawMs: number | null | undefined,
): number {
  if (
    rawMs === null ||
    rawMs === undefined ||
    !Number.isFinite(rawMs) ||
    rawMs <= 0
  ) {
    return 0;
  }
  return Math.round(rawMs / RESET_BUCKET_MS) * RESET_BUCKET_MS;
}

export function isNewQuotaWindow(
  candidateMs: number,
  existingMs: number,
): boolean {
  const normCandidate = normalizeWindowResetAtMs(candidateMs);
  const normExisting = normalizeWindowResetAtMs(existingMs);
  if (normCandidate <= 0) return false;
  if (normExisting <= 0) return true;
  return normCandidate > normExisting + RESET_ROLLOVER_HYSTERESIS_MS;
}

export function isSameQuotaWindow(aMs: number, bMs: number): boolean {
  const normA = normalizeWindowResetAtMs(aMs);
  const normB = normalizeWindowResetAtMs(bMs);
  if (normA === 0 || normB === 0) return normA === normB;
  return Math.abs(normA - normB) <= RESET_ROLLOVER_HYSTERESIS_MS;
}

export const Hex64Schema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, "Expected 64-char lowercase SHA-256/HMAC hex");

export const BucketIdSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._-]{1,47}$/,
    "Invalid normalized bucketId",
  );

export const UuidLikeSchema = z
  .string()
  .regex(
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/,
    "Expected canonical UUID string",
  );

export const DayKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected UTC YYYY-MM-DD dayKey");

/**
 * v1.<base64url(12-byte IV = 16 chars)>.<base64url(ciphertext + 16-byte GCM tag >= 22 chars)>
 */
export const E2eeCiphertextSchema = z
  .string()
  .max(16_384)
  .regex(
    /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/,
    "Expected v1.<iv_b64url>.<ct_tag_b64url> AES-256-GCM envelope",
  );

export const E2eeLargeCiphertextSchema = z
  .string()
  .max(32_768)
  .regex(
    /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/,
    "Expected v1.<iv_b64url>.<ct_tag_b64url> AES-256-GCM envelope",
  );

/**
 * s1.<ephPubRaw65_b64url>.<iv12_b64url>.<ct_tag_b64url>
 * Owner-only ECDH P-256 + HKDF-SHA256 + AES-256-GCM Sealed Box.
 */
export const OwnerSealedBlobSchema = z
  .string()
  .max(32_768)
  .regex(
    /^s1\.[A-Za-z0-9_-]{40,220}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/,
    "Expected s1.<ephPub_b64url>.<iv_b64url>.<ct_tag_b64url> sealed envelope",
  );

export const MAX_FAMILY_SEATS = 6;
export const MAX_CHAT_ROOM_MEMBERS = 6;
export const MAX_CHAT_MESSAGES_PER_ROOM = 200;
export const CHAT_RETENTION_MS = 14 * 24 * 60 * 60_000;
export const GRANT_VOTE_TIMEOUT_MS = 30 * 60_000;
export const WEB_HANDOFF_TTL_MS = 5 * 60_000;
export const WEB_MEMBER_SESSION_TTL_MS = 12 * 60 * 60_000;

export const PricingStatusSchema = z.enum(["priced", "provisional_priced"]);
export const WorkloadKindSchema = z.enum([
  "interactive",
  "heavy_goal",
  "heavy_swarm",
]);
export const PrivacyModeSchema = z.enum([
  "e2ee_strict",
  "pseudonymous_standard",
]);
export const MemberRoleSchema = z.enum(["admin", "member"]);
export const AccessPolicySchema = z.enum(["authorized", "restricted"]);
export const MemberStatusSchema = z.enum(["active", "paused", "expired"]);
export const IntegrityStatusSchema = z.enum([
  "verified",
  "mismatch",
  "hook_suspect",
  "state_tampered",
  "unknown",
]);
export const PluginInstallLiveStatusSchema = z.enum([
  "installed_online",
  "installed_idle",
  "installed_offline",
  "not_installed",
]);
export const ViolationKindSchema = z.enum([
  "restricted_usage_attempt",
  "restricted_usage_recorded",
  "integrity_mismatch",
  "state_tamper_detected",
  "hook_bypass_suspect",
]);
export const AnalysisSeveritySchema = z.enum([
  "ok",
  "info_pending_install",
  "warn_unattributed",
  "critical_unattributed",
  "critical_violation",
]);
export const VotingQuorumModeSchema = z.enum(["all", "active_24h", "online"]);
export const WebhookChannelTypeSchema = z.enum(["generic", "telegram"]);
export const WebhookEventTypeSchema = z.enum([
  "grant_created",
  "grant_decided",
  "pool_threshold",
  "reconciliation_alert",
  "quota_reset",
  "prompt_credits_drop",
  "slot_queue_ready",
  "renewal_reminder",
  "policy_violation",
  "integrity_alert",
]);

export type WebhookChannelType = z.infer<typeof WebhookChannelTypeSchema>;
export type WebhookEventType = z.infer<typeof WebhookEventTypeSchema>;
export type MemberStatus = z.infer<typeof MemberStatusSchema>;
export type IntegrityStatus = z.infer<typeof IntegrityStatusSchema>;
export type PluginInstallLiveStatus = z.infer<typeof PluginInstallLiveStatusSchema>;
export type ViolationKind = z.infer<typeof ViolationKindSchema>;
export type AnalysisSeverity = z.infer<typeof AnalysisSeveritySchema>;
export type VotingQuorumMode = z.infer<typeof VotingQuorumModeSchema>;

// ============================================================================
// 12-Category Forbidden-Key Runtime Sanitizer / Guard (docs/03 §4.3)
// ============================================================================
const FORBIDDEN_WIRE_KEYS = new Set([
  "email",
  "rawemail",
  "emailmasked",
  "maskedemail",
  "prompt",
  "lastuserinput",
  "userinput",
  "response",
  "completion",
  "thinking",
  "thought",
  "code",
  "diff",
  "errortext",
  "stacktrace",
  "cwd",
  "workspacepath",
  "workspacepaths",
  "transcriptpath",
  "artifactdirectorypath",
  "filepath",
  "gitremote",
  "gitbranch",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "csrftoken",
  "cookie",
  "cookies",
  "hostname",
  "computername",
  "macaddress",
  "serialnumber",
  "hwid",
  "ip",
  "clientip",
  "publicip",
  "remoteaddress",
  "non_family_bypass",
  "nonfamilybypass",
  "activeaccountmode",
  "familypasskey",
  "passkey",
  "ownerkey",
  "ownermasterkey",
  "adminprivatekey",
  "contextcategories",
  "localsessiontelemetry",
]);

export function findForbiddenWireKey(
  value: unknown,
  depth = 0,
): string | null {
  if (depth > 16 || value === null || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenWireKey(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const normalized = k.toLowerCase().replace(/[^a-z0-9_]/g, "");
    const collapsed = normalized.replace(/_/g, "");
    if (
      FORBIDDEN_WIRE_KEYS.has(normalized) ||
      FORBIDDEN_WIRE_KEYS.has(collapsed)
    ) {
      return k;
    }
    const nested = findForbiddenWireKey(v, depth + 1);
    if (nested) return `${k}.${nested}`;
  }
  return null;
}

// ============================================================================
// Shared Sub-Schemas (Chat Key Wraps, Calibration, Prompt Credits, Slot Queue)
// ============================================================================

export const ChatRoomKeyWrapItemSchema = z
  .object({
    accountBlindId: Hex64Schema,
    wrappedKeyBlob: z.string().min(20).max(4096),
  })
  .strict();

export type ChatRoomKeyWrapItem = z.infer<typeof ChatRoomKeyWrapItemSchema>;

export const CalibrationSampleSchema = z
  .object({
    bucketId: BucketIdSchema,
    windowResetAtMs: z.number().int().min(0),
    deltaRemainingPpm: z.number().int().min(0).max(1_000_000),
    deltaCostMicroUsd: z.number().int().min(0),
    sampledAtMinuteMs: z.number().int().min(0),
  })
  .strict();

export type CalibrationSample = z.infer<typeof CalibrationSampleSchema>;

export const PromptCreditsSampleSchema = z
  .object({
    available: z.number().min(0).nullable(),
    monthly: z.number().min(0).nullable(),
    unexpectedDrop: z.boolean().optional(),
  })
  .strict();

export type PromptCreditsSample = z.infer<typeof PromptCreditsSampleSchema>;

export const SlotQueueActionSchema = z
  .object({
    op: z.enum(["reserve", "release", "request_grace"]),
    bucketId: BucketIdSchema.optional(),
    workloadKind: WorkloadKindSchema.optional(),
    durationMinutes: z.number().int().min(1).max(480).optional(),
    queueId: UuidLikeSchema.optional(),
    targetLeaseId: UuidLikeSchema.optional(),
    graceSeconds: z.number().int().min(10).max(3600).optional(),
    accountBlindId: Hex64Schema.optional(),
    familyId: UuidLikeSchema.optional(),
  })
  .strict();

export type SlotQueueAction = z.infer<typeof SlotQueueActionSchema>;

export interface SlotQueueItemView {
  queueId: string;
  accountBlindId: string;
  bucketId: string;
  workloadKind: "interactive" | "heavy_goal" | "heavy_swarm";
  status: "waiting" | "active" | "grace_requested" | "released" | "expired";
  reservedFromMs: number;
  reservedUntilMs: number;
  graceRequestedAtMs: number | null;
  isOwn?: boolean;
}

export interface PriceCatalogWireItem {
  modelPattern: string;
  displayName?: string;
  familyBucket: "gemini" | "3p" | "argon";
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
  effectiveFromMs?: number;
}

// ============================================================================
// Agent Wire Schemas (Closed Strict Objects)
// ============================================================================

export const AgentEnrollRequestSchema = z
  .object({
    enrollmentCode: z.string().min(12).max(256),
    deviceId: UuidLikeSchema,
    publicKeySpkiB64: z.string().min(32).max(256),
    e2eeDeviceLabel: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export type AgentEnrollRequest = z.infer<typeof AgentEnrollRequestSchema>;

export const AgentIdentityProbeRequestSchema = z
  .object({
    accountBlindId: Hex64Schema,
    familyId: UuidLikeSchema.optional(),
    memberEcdhPublicJwk: z.string().min(20).max(2048).optional(),
  })
  .strict();

export const AgentGrantRequestSchema = z
  .object({
    grantId: UuidLikeSchema,
    familyId: UuidLikeSchema,
    accountBlindId: Hex64Schema,
    bucketId: BucketIdSchema,
    windowResetAtMs: z.number().int().min(0),
    requestedExtraPpm: z.number().int().min(10_000).max(1_000_000),
    e2eeReasonBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export type AgentGrantRequest = z.infer<typeof AgentGrantRequestSchema>;

export const AgentGrantWithdrawRequestSchema = z
  .object({
    grantId: UuidLikeSchema,
    familyId: UuidLikeSchema.optional(),
    accountBlindId: Hex64Schema.optional(),
  })
  .strict();

export const QuotaSampleBucketSchema = z
  .object({
    bucketId: BucketIdSchema,
    remainingPpm: z.number().int().min(0).max(1_000_000),
    resetAtMs: z.number().int().min(0).nullable(),
  })
  .strict();

export const QuotaSampleSchema = z
  .object({
    sampledAtMinuteMs: z.number().int().min(0),
    buckets: z.array(QuotaSampleBucketSchema).max(32),
  })
  .strict();

export const LeaseActionAcquireSchema = z
  .object({
    op: z.literal("acquire"),
    leaseId: UuidLikeSchema,
    bucketId: BucketIdSchema,
    workloadKind: WorkloadKindSchema,
    estBurnPpmPerMin: z.number().int().min(0).default(0),
    estimatedTokens: z.number().int().min(0).optional(),
    ttlMs: z.number().int().min(1_000).max(LEASE_MAX_TTL_MS).optional(),
    expiresAtMs: z.number().int().min(0).optional(),
    e2eeHintBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const LeaseActionRenewSchema = z
  .object({
    op: z.literal("renew"),
    leaseId: UuidLikeSchema,
    bucketId: BucketIdSchema,
    workloadKind: WorkloadKindSchema,
    estBurnPpmPerMin: z.number().int().min(0).default(0),
    estimatedTokens: z.number().int().min(0).optional(),
    ttlMs: z.number().int().min(1_000).max(LEASE_MAX_TTL_MS).optional(),
    expiresAtMs: z.number().int().min(0).optional(),
    e2eeHintBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const LeaseActionReleaseSchema = z
  .object({
    op: z.literal("release"),
    leaseId: UuidLikeSchema.optional(),
    bucketId: BucketIdSchema.optional(),
    workloadKind: WorkloadKindSchema.optional(),
    estBurnPpmPerMin: z.number().int().min(0).optional(),
    estimatedTokens: z.number().int().min(0).optional(),
    e2eeHintBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const LeaseActionNoneSchema = z
  .object({
    op: z.literal("none"),
    leaseId: UuidLikeSchema.optional(),
    bucketId: BucketIdSchema.optional(),
    workloadKind: WorkloadKindSchema.optional(),
    estBurnPpmPerMin: z.number().int().min(0).optional(),
    estimatedTokens: z.number().int().min(0).optional(),
    e2eeHintBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const LeaseActionSchema = z.discriminatedUnion("op", [
  LeaseActionAcquireSchema,
  LeaseActionRenewSchema,
  LeaseActionReleaseSchema,
  LeaseActionNoneSchema,
]);

export const OutboundUsageEventSchema = z
  .object({
    eventId: Hex64Schema,
    accountBlindId: Hex64Schema,
    bucketId: BucketIdSchema,
    occurredMinuteMs: z.number().int().min(0),
    windowResetAtMs: z.number().int().min(0),
    totalTokens: z.number().int().min(0),
    costMicroUsd: z.number().int().min(0),
    pricingStatus: PricingStatusSchema,
    e2eeDetailBlob: E2eeCiphertextSchema.nullable().optional(),
    payloadHash: Hex64Schema,
  })
  .strict();

export type OutboundUsageEvent = z.infer<typeof OutboundUsageEventSchema>;

export const RollupBreakdownUpdateSchema = z
  .object({
    dayKey: DayKeySchema,
    accountBlindId: Hex64Schema,
    bucketId: BucketIdSchema,
    e2eeModelBreakdown: E2eeCiphertextSchema,
  })
  .strict();

export const OwnerSealedModelItemSchema = z
  .object({
    scopeType: z.enum(["window", "daily"]),
    scopeKey: z.string().min(1).max(64),
    bucketId: BucketIdSchema,
    sealedModelBlob: OwnerSealedBlobSchema,
  })
  .strict();

export type OwnerSealedModelItem = z.infer<typeof OwnerSealedModelItemSchema>;

export const ClientIntegrityPayloadSchema = z
  .object({
    clientVersion: z.string().min(1).max(32),
    manifestHash: Hex64Schema,
    hooksConfigHash: Hex64Schema.nullable().optional(),
    hookSeq: z.number().int().min(0),
    hookLastAtMs: z.number().int().min(0).nullable().optional(),
    stateTamperCount: z.number().int().min(0).max(1_000_000).optional(),
    attestReplyNonce: z.string().min(8).max(128).nullable().optional(),
  })
  .strict();

export type ClientIntegrityPayload = z.infer<typeof ClientIntegrityPayloadSchema>;

export const AgentViolationReportRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    accountBlindId: Hex64Schema,
    violationKind: ViolationKindSchema,
    bucketId: BucketIdSchema.nullable().optional(),
    detailCode: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9._:-]{1,64}$/i, "Invalid detailCode")
      .nullable()
      .optional(),
  })
  .strict();

export type AgentViolationReportRequest = z.infer<
  typeof AgentViolationReportRequestSchema
>;

export interface PolicyViolationAlert {
  alertId: string;
  accountBlindId: string;
  actorRole: "admin" | "member";
  violationKind: ViolationKind;
  bucketId: string | null;
  detailCode: string | null;
  occurredAtMs: number;
}

export interface UnmonitoredUsageAnalysis {
  analysisSeverity: AnalysisSeverity;
  authorizedNotInstalledBlindIds: string[];
  authorizedOfflineOrSuspectBlindIds: string[];
  restrictedViolationBlindIds: string[];
  worstBucketId: string | null;
  officialUsedPct: number;
  reportedTotalUsedPct: number;
  unattributedGapPct: number;
  ghostDropPct: number;
}

export interface AgentRosterMember {
  accountBlindId: string;
  role: "admin" | "member";
  accessPolicy: "authorized" | "restricted";
  status: MemberStatus;
  e2eeProfileBlob: string | null;
  pluginInstalled: boolean;
  activeStatus: PluginInstallLiveStatus;
  lastSeenMs: number | null;
  integrityStatus: IntegrityStatus;
  clientVersion: string | null;
  todayUsage: {
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
  };
  liveWindowUsedPct: number;
}

export interface AgentRosterResponse {
  serverTimeMs: number;
  familyId: string;
  policyRevision: number;
  members: AgentRosterMember[];
  reconciliation: ReconciliationBucketStatus[];
  unmonitoredAnalysis: UnmonitoredUsageAnalysis;
  recentViolations: PolicyViolationAlert[];
}

export const SyncPulseRequestSchema = z
  .object({
    schemaVersion: z.literal(2),
    familyId: z.string().min(1).max(64),
    activeAccountBlindId: Hex64Schema,
    knownPolicyRevision: z.number().int().min(0),
    quotaSample: QuotaSampleSchema.nullable().optional(),
    leaseAction: LeaseActionSchema.optional(),
    eventsBatch: z.array(OutboundUsageEventSchema).max(200).default([]),
    rollupBreakdowns: z.array(RollupBreakdownUpdateSchema).max(32).optional(),
    ownerSealedModelBlobs: z.array(OwnerSealedModelItemSchema).max(32).optional(),
    promptCredits: PromptCreditsSampleSchema.nullable().optional(),
    calibrationSamples: z.array(CalibrationSampleSchema).max(32).optional(),
    knownPriceCatalogVersion: z.number().int().min(0).optional(),
    reportingPaused: z.boolean().optional(),
    clientIntegrity: ClientIntegrityPayloadSchema.nullable().optional(),
  })
  .strict();

export type SyncPulseRequest = z.infer<typeof SyncPulseRequestSchema>;

export interface ReconciliationBucketStatus {
  bucketId: string;
  officialUsedPct: number;
  reportedTotalUsedPct: number;
  unattributedGapPct: number;
  ghostDropPct: number;
  status:
    | "reconciled"
    | "minor_drift"
    | "alert_unattributed"
    | "alert_ghost_drop";
  suspectCount: number;
  authorizedNotInstalledBlindIds?: string[];
  authorizedOfflineOrSuspectBlindIds?: string[];
  restrictedViolationBlindIds?: string[];
  analysisSeverity?: AnalysisSeverity;
}

export interface PendingGrantSummary {
  grantId: string;
  accountBlindId: string;
  requesterAccountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  extraPpm: number;
  status: "pending" | "approved" | "rejected" | "expired" | "withdrawn";
  e2eeReasonBlob: string | null;
  approveCount: number;
  rejectCount: number;
  requiredApprovals: number;
  eligibleVoterCount: number;
  myVote?: "approve" | "reject" | null;
  expiresAtMs?: number | null;
  quorumMode?: VotingQuorumMode;
  bucketOfficialRemainingPpm?: number | null;
  createdAtMs: number;
}

export const AgentGrantVoteRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    grantId: UuidLikeSchema,
    voterAccountBlindId: Hex64Schema,
    vote: z.enum(["approve", "reject"]),
  })
  .strict();

export const AgentChatRoomCreateSchema = z
  .object({
    familyId: UuidLikeSchema,
    roomId: UuidLikeSchema,
    creatorAccountBlindId: Hex64Schema,
    e2eeRoomNameBlob: E2eeCiphertextSchema,
    memberAccountBlindIds: z
      .array(Hex64Schema)
      .min(1)
      .max(MAX_CHAT_ROOM_MEMBERS),
    roomKeyWraps: z
      .array(ChatRoomKeyWrapItemSchema)
      .max(MAX_CHAT_ROOM_MEMBERS)
      .optional(),
  })
  .strict();

export const AgentChatMessageCreateSchema = z
  .object({
    keyVersion: z.number().int().positive().optional(),
    familyId: UuidLikeSchema,
    roomId: UuidLikeSchema,
    msgId: UuidLikeSchema,
    senderAccountBlindId: Hex64Schema,
    msgKind: z.enum(["text", "quota_card", "grant_ref"]).default("text"),
    e2eeBodyBlob: E2eeCiphertextSchema,
    sentAtMs: z.number().int().min(0).optional(),
  })
  .strict();

export const AgentWebHandoffRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    accountBlindId: Hex64Schema,
  })
  .strict();

export interface MyBucketBudgetView {
  bucketId: string;
  windowResetAtMs: number;
  allocatedPpm: number;
  burstMaxPpm: number;
  elasticFreezeFloorPpm: number;
  approvedExtraPpm: number;
  myUsedPpm: number;
  poolOfficialRemainingPpm: number;
  elasticFrozen: boolean;
  hardBlockEnabled: boolean;
}

/**
 * Peer active lease view — strictly omits `accountBlindId`, `deviceId`, and `startedAtMs`
 * per docs/03 §4.1 & §5.3 to prevent intra-family surveillance.
 */
export interface PeerActiveLeaseView {
  leaseId: string;
  bucketId: string;
  workloadKind: "interactive" | "heavy_goal" | "heavy_swarm";
  estBurnPpmPerMin: number;
  expiresAtMs: number;
  e2eeHintBlob?: string;
  isOwnOtherDevice?: boolean;
}

export type SyncPulseResponse =
  | {
      serverTimeMs: number;
      accountMatched: false;
    }
  | {
      serverTimeMs: number;
      accountMatched: true;
      accessPolicy: "authorized" | "restricted";
      policyRevision: number;
      ack: {
        inserted: number;
        updated: number;
        unchanged: number;
      };
      droppedRestricted?: string[];
      myBucketBudgets: MyBucketBudgetView[];
      peerActiveLeases: PeerActiveLeaseView[];
      adminPublicKeySpkiB64?: string | null;
      reconciliation?: ReconciliationBucketStatus[];
      pendingGrants?: PendingGrantSummary[];
      unreadChatCount?: number;
      priceCatalogVersion?: number;
      priceCatalog?: PriceCatalogWireItem[];
      slotQueue?: SlotQueueItemView[];
      nextAttestNonce?: string;
      rosterRevision?: number;
      unmonitoredAnalysis?: UnmonitoredUsageAnalysis;
      recentViolations?: PolicyViolationAlert[];
    };

// ============================================================================
// Dashboard Wire Schemas (Closed Strict Objects — Zero Raw Emails Stored!)
// ============================================================================

export const DashboardBootstrapRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    adminAccountBlindId: Hex64Schema,
    adminAccessPolicy: AccessPolicySchema.default("authorized"),
    privacyMode: PrivacyModeSchema.default("e2ee_strict"),
    e2eeProfileBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardIntegrityHashesUpdateSchema = z
  .object({
    expectedClientHashes: z.array(Hex64Schema).max(32),
  })
  .strict();

export const DashboardMemberUpsertSchema = z
  .object({
    accountBlindId: Hex64Schema,
    role: MemberRoleSchema.default("member"),
    accessPolicy: AccessPolicySchema.default("authorized"),
    status: MemberStatusSchema.optional(),
    expiresAtMs: z.number().int().min(0).nullable().optional(),
    /**
     * Optional pre-computed login email input ONLY when admin enables Web Dashboard login
     * for another authorized member: hashed immediately in Worker RAM via
     * HMAC-SHA256(SERVER_ACCESS_PEPPER, normalized) and discarded before D1 write.
     */
    webLoginEmailForHmacOnly: z.string().email().max(254).optional(),
    clearWebLogin: z.boolean().optional(),
    e2eeProfileBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardMemberPatchSchema = z
  .object({
    role: MemberRoleSchema.optional(),
    accessPolicy: AccessPolicySchema.optional(),
    status: MemberStatusSchema.optional(),
    expiresAtMs: z.number().int().min(0).nullable().optional(),
    webLoginEmailForHmacOnly: z.string().email().max(254).optional(),
    clearWebLogin: z.boolean().optional(),
    e2eeProfileBlob: E2eeCiphertextSchema.nullable().optional(),
    memberEcdhPublicJwk: z.string().min(20).max(2048).nullable().optional(),
  })
  .strict();

export const DashboardOwnerTransferSchema = z
  .object({
    targetAccountBlindId: Hex64Schema,
  })
  .strict();

export const DashboardDeviceActionSchema = z
  .object({
    deviceId: UuidLikeSchema,
    action: z.enum(["revoke", "update_label", "bind_account", "unbind_account"]),
    e2eeDeviceLabel: E2eeCiphertextSchema.nullable().optional(),
    accountBlindId: Hex64Schema.optional(),
  })
  .strict();

export const DashboardEnrollCodeCreateSchema = z
  .object({
    ttlSeconds: z
      .number()
      .int()
      .min(ENROLL_CODE_MIN_TTL_SEC)
      .max(ENROLL_CODE_MAX_TTL_SEC)
      .optional(),
    count: z.number().int().min(1).max(5).optional(),
    boundAccountBlindId: Hex64Schema.nullable().optional(),
  })
  .strict();

export const DashboardPolicyItemSchema = z
  .object({
    accountBlindId: Hex64Schema,
    bucketId: BucketIdSchema,
    allocatedPpm: z.number().int().min(0).max(1_000_000),
    burstMaxPpm: z.number().int().min(0).max(1_000_000),
    elasticFreezeFloorPpm: z.number().int().min(0).max(1_000_000).default(200_000),
    hardBlockEnabled: z.boolean().default(true),
  })
  .strict();

export const DashboardPoliciesUpsertSchema = z
  .object({
    policies: z.array(DashboardPolicyItemSchema).min(1).max(64),
  })
  .strict();

export const DashboardGrantCreateSchema = z
  .object({
    op: z.literal("request"),
    grantId: UuidLikeSchema.optional(),
    accountBlindId: Hex64Schema,
    bucketId: BucketIdSchema,
    windowResetAtMs: z.number().int().min(0),
    extraPpm: z.number().int().min(10_000).max(1_000_000),
    e2eeReasonBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardGrantDecisionSchema = z
  .object({
    op: z.literal("decide"),
    grantId: UuidLikeSchema,
    decision: z.enum(["approved", "rejected"]),
  })
  .strict();

export const DashboardGrantVoteSchema = z
  .object({
    op: z.literal("vote"),
    grantId: UuidLikeSchema,
    vote: z.enum(["approve", "reject"]),
  })
  .strict();

export const DashboardGrantWithdrawSchema = z
  .object({
    op: z.literal("withdraw"),
    grantId: UuidLikeSchema,
  })
  .strict();

export const DashboardGrantActionSchema = z.discriminatedUnion("op", [
  DashboardGrantCreateSchema,
  DashboardGrantDecisionSchema,
  DashboardGrantVoteSchema,
  DashboardGrantWithdrawSchema,
]);

export const DashboardVotingSettingsSchema = z
  .object({
    votingQuorumMode: VotingQuorumModeSchema.optional(),
    votingTtlMinutes: z.number().int().min(5).max(1440).optional(),
  })
  .strict();

export const DashboardV2KeysSetupSchema = z
  .object({
    wrappedDataKeyBlob: E2eeCiphertextSchema.optional(),
    memberAuthProofHex: Hex64Schema,
    ownerAuthProofHex: Hex64Schema,
    adminPublicKeySpkiB64: z.string().min(32).max(512),
    wrappedAdminPrivateKeyBlob: E2eeCiphertextSchema,
    wrappedFamilyKeyForOwnerBlob: E2eeCiphertextSchema,
    ownerEcdhPublicJwk: z.string().min(20).max(2048).optional(),
    keyVersion: z.number().int().min(1).max(1000).default(1),
  })
  .strict();

export const DashboardKeysRotateSchema = z
  .object({
    wrappedDataKeyBlob: E2eeCiphertextSchema,
    previousKeyVersion: z.number().int().positive(),
    memberAuthProofHex: Hex64Schema,
    ownerAuthProofHex: Hex64Schema,
    adminPublicKeySpkiB64: z.string().min(32).max(512),
    wrappedAdminPrivateKeyBlob: E2eeCiphertextSchema,
    wrappedFamilyKeyForOwnerBlob: E2eeCiphertextSchema,
    ownerEcdhPublicJwk: z.string().min(20).max(2048).optional(),
    keyVersion: z.number().int().min(1).max(1000).optional(),
  })
  .strict();

export const DashboardSessionsRevokeSchema = z
  .object({
    accountBlindId: Hex64Schema.optional(),
  })
  .strict();

export const DashboardMemberPinSetSchema = z
  .object({
    accountBlindId: Hex64Schema,
    memberPin: z.string().regex(/^\d{6}$/, "Expected 6-digit numeric PIN"),
  })
  .strict();

export const DashboardMemberEcdhKeySchema = z
  .object({
    previousPublicKey: z.string().max(2048).optional(),
    memberEcdhPublicJwk: z.string().min(20).max(2048),
  })
  .strict();

export const DashboardSeatClaimSchema = z
  .object({
    accountBlindId: Hex64Schema,
    memberPin: z.string().regex(/^\d{6}$/, "Expected 6-digit numeric PIN"),
  })
  .strict();

export const DashboardHandoffRedeemSchema = z
  .object({
    handoffToken: z.string().min(16).max(256),
  })
  .strict();

export const DashboardChatRoomCreateSchema = z
  .object({
    roomId: UuidLikeSchema.optional(),
    e2eeRoomNameBlob: E2eeCiphertextSchema,
    memberAccountBlindIds: z
      .array(Hex64Schema)
      .min(1)
      .max(MAX_CHAT_ROOM_MEMBERS),
    isDefaultFamilyRoom: z.boolean().optional(),
    roomKeyWraps: z
      .array(ChatRoomKeyWrapItemSchema)
      .max(MAX_CHAT_ROOM_MEMBERS)
      .optional(),
  })
  .strict();

export const DashboardChatRoomMembersUpdateSchema = z
  .object({
    expectedKeyVersion: z.number().int().positive().optional(),
    roomId: UuidLikeSchema,
    op: z.enum(["add", "remove"]),
    accountBlindId: Hex64Schema,
    roomKeyWraps: z
      .array(ChatRoomKeyWrapItemSchema)
      .max(MAX_CHAT_ROOM_MEMBERS)
      .optional(),
  })
  .strict();

export const DashboardChatMessageCreateSchema = z
  .object({
    keyVersion: z.number().int().positive().optional(),
    roomId: UuidLikeSchema,
    msgId: UuidLikeSchema.optional(),
    msgKind: z.enum(["text", "quota_card", "grant_ref"]).default("text"),
    e2eeBodyBlob: E2eeCiphertextSchema,
    clientSentAtMs: z.number().int().min(0).optional(),
  })
  .strict();

export const DashboardFamilyLedgerUpdateSchema = z
  .object({
    e2eeLedgerBlob: E2eeLargeCiphertextSchema.nullable().optional(),
    e2eeCovenantBlob: E2eeLargeCiphertextSchema.nullable().optional(),
    e2eeFamilyNameBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardPriceCatalogEntrySchema = z
  .object({
    modelPattern: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9._-]{1,63}$/i, "Invalid modelPattern"),
    effectiveFromMs: z.number().int().min(0).default(1735689600000),
    bucketGroup: z.enum(["gemini", "3p", "argon"]).optional(),
    familyBucket: z.enum(["gemini", "3p", "argon"]).optional(),
    isFlagshipFallback: z.boolean().default(false),
    inMicroPer1M: z.number().int().min(0).optional(),
    outMicroPer1M: z.number().int().min(0).optional(),
    cacheReadMicroPer1M: z.number().int().min(0).optional(),
    cacheWriteMicroPer1M: z.number().int().min(0).optional(),
    inputPerM: z.number().min(0).optional(),
    outputPerM: z.number().min(0).optional(),
    cacheReadPerM: z.number().min(0).optional(),
    cacheWritePerM: z.number().min(0).optional(),
  })
  .strict();

export const DashboardPriceCatalogUpdateSchema = z
  .object({
    entries: z.array(DashboardPriceCatalogEntrySchema).min(1).max(64),
  })
  .strict();

export const DashboardWebhookCreateSchema = z
  .object({
    webhookId: UuidLikeSchema.optional(),
    channelType: WebhookChannelTypeSchema,
    label: z.string().min(1).max(64),
    targetUrl: z.string().min(12).max(1024),
    secretToken: z.string().max(256).nullable().optional(),
    events: z.array(WebhookEventTypeSchema).min(1).max(16),
    enabled: z.boolean().default(true),
    cooldownSec: z.number().int().min(30).max(86_400).default(300),
  })
  .strict();

export const DashboardWebhookUpdateSchema = z
  .object({
    channelType: WebhookChannelTypeSchema.optional(),
    label: z.string().min(1).max(64).optional(),
    targetUrl: z.string().min(12).max(1024).optional(),
    secretToken: z.string().max(256).nullable().optional(),
    events: z.array(WebhookEventTypeSchema).min(1).max(16).optional(),
    enabled: z.boolean().optional(),
    cooldownSec: z.number().int().min(30).max(86_400).optional(),
  })
  .strict();

export const DashboardWebhookRenewalNotifySchema = z
  .object({
    daysRemaining: z.number().int().min(0).max(30),
  })
  .strict();

// ============================================================================
// Pure WebCrypto Encoding & Constant-Time Primitives (Workers + Node 24)
// ============================================================================

const textEncoder = new TextEncoder();

export function utf8Bytes(input: string): Uint8Array {
  return textEncoder.encode(input);
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.byteLength; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64OrUrlToBytes(encoded: string): Uint8Array | null {
  const trimmed = encoded.trim();
  if (!trimmed || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) {
    return null;
  }
  const std = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (std.length % 4)) % 4;
  const padded = std + "=".repeat(padLen);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? utf8Bytes(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Bytes(
  secret: string | Uint8Array,
  message: string | Uint8Array,
): Promise<Uint8Array> {
  const keyBytes = typeof secret === "string" ? utf8Bytes(secret) : secret;
  const msgBytes = typeof message === "string" ? utf8Bytes(message) : message;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, toArrayBuffer(msgBytes));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(
  secret: string | Uint8Array,
  message: string | Uint8Array,
): Promise<string> {
  return bytesToHex(await hmacSha256Bytes(secret, message));
}

/**
 * Constant-time byte comparison: uses Cloudflare Workers' native C++
 * `crypto.subtle.timingSafeEqual` when present, falling back to a constant-time
 * bitwise accumulator on standard WebCrypto (Node 24 / Browser).
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  const subtleWithTse = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (left: ArrayBufferView, right: ArrayBufferView) => boolean;
  };
  if (typeof subtleWithTse.timingSafeEqual === "function") {
    return subtleWithTse.timingSafeEqual(a, b);
  }
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const aBytes = utf8Bytes(a);
  const bBytes = utf8Bytes(b);
  if (aBytes.byteLength !== bBytes.byteLength) {
    let dummy = aBytes.byteLength ^ bBytes.byteLength;
    for (let i = 0; i < bBytes.byteLength; i++) {
      dummy |= bBytes[i]! ^ (aBytes[i % Math.max(1, aBytes.byteLength)] ?? 0);
    }
    return dummy === -1;
  }
  return timingSafeEqualBytes(aBytes, bBytes);
}

// ============================================================================
// Zero-PII Notification Webhooks: Strict SSRF Guard & Formatters (generic + telegram)
// ============================================================================

function isPrivateOrReservedIpv4Octets(
  a: number,
  b: number,
  c: number,
  d: number,
): boolean {
  if (
    [a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved (224.0.0.0+)
  return false;
}

function isBlockedIpv6Literal(bare: string): boolean {
  const lower = bare.toLowerCase();
  if (lower === "::" || lower === "::1" || /^0*:0*:0*:0*:0*:0*:0*:0*1?$/.test(lower)) {
    return true;
  }
  // Unique local fc00::/7 (fc.. or fd..), link-local fe80::/10 (fe8.. - feb..), multicast ff00::/8
  if (/^(?:fc|fd|fe[89ab]|ff)[0-9a-f]{0,2}:/i.test(lower)) {
    return true;
  }
  // IPv4-mapped ::ffff:a.b.c.d or ::ffff:xxxx:yyyy
  const mappedDotted = lower.match(/^::ffff:(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (mappedDotted) {
    return isPrivateOrReservedIpv4Octets(
      Number(mappedDotted[1]),
      Number(mappedDotted[2]),
      Number(mappedDotted[3]),
      Number(mappedDotted[4]),
    );
  }
  const mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1]!, 16);
    const lo = Number.parseInt(mappedHex[2]!, 16);
    return isPrivateOrReservedIpv4Octets(
      (hi >> 8) & 0xff,
      hi & 0xff,
      (lo >> 8) & 0xff,
      lo & 0xff,
    );
  }
  // Reject loopback/unspecified embedded forms like 0:0:0:0:0:ffff:...
  if (lower.includes(":ffff:") || lower.startsWith("0:")) {
    return true;
  }
  return false;
}

export function validateWebhookTargetUrl(
  rawUrl: string,
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "invalid_webhook_url" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "webhook_https_required" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "webhook_credentials_in_url_forbidden" };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host) {
    return { ok: false, error: "invalid_webhook_host" };
  }

  // IPv6 literal wrapped in [...] by URL parser
  if (host.startsWith("[") || host.includes(":")) {
    const bare = host.replace(/^\[|\]$/g, "");
    if (isBlockedIpv6Literal(bare)) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    return { ok: true, normalizedUrl: parsed.toString() };
  }

  // Reject localhost and internal/local suffixes
  if (
    host === "localhost" ||
    host === "metadata" ||
    host === "metadata.google.internal" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".lan")
  ) {
    return { ok: false, error: "webhook_ssrf_blocked" };
  }

  // Reject single-label hostnames (no dot) or obfuscated integer/hex IP literals
  if (!host.includes(".")) {
    return { ok: false, error: "webhook_ssrf_blocked" };
  }

  // Check dotted numeric / hex / octal IPv4 forms
  if (/^(?:\d+|0x[0-9a-f]+)(?:\.(?:\d+|0x[0-9a-f]+))*$/i.test(host)) {
    const parts = host.split(".");
    if (parts.length !== 4) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    // Reject hex or leading-zero octal octets
    if (parts.some((p) => /^0x/i.test(p) || (p.length > 1 && p.startsWith("0")))) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    const nums = parts.map((p) => Number(p));
    if (isPrivateOrReservedIpv4Octets(nums[0]!, nums[1]!, nums[2]!, nums[3]!)) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}

export interface ZeroPiiWebhookEvent {
  eventType: WebhookEventType | "test_ping";
  severity: "info" | "warning" | "critical";
  familyId: string;
  bucketId?: string;
  remainingPct?: number;
  resetAtMs?: number | null;
  grantStatus?: string;
  extraPct?: number;
  approveCount?: number;
  requiredApprovals?: number;
  unattributedGapPct?: number;
  ghostDropPct?: number;
  daysRemaining?: number;
  queueDepth?: number;
  violationKind?: ViolationKind;
  actorRole?: "admin" | "member";
  detailCode?: string | null;
  occurredAtMs: number;
}

function escapeTelegramMarkdownV2(input: string): string {
  return input.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

function summarizeZeroPiiEventLines(
  event: ZeroPiiWebhookEvent,
  dashboardUrl: string,
): { title: string; lines: string[] } {
  const bucketText = event.bucketId ? `Pool: ${event.bucketId}` : "";
  const resetIso =
    event.resetAtMs && event.resetAtMs > 0
      ? new Date(event.resetAtMs).toISOString().replace(/\.\d{3}Z$/, "Z")
      : null;

  switch (event.eventType) {
    case "grant_created":
      return {
        title: "Quota Override Vote Requested",
        lines: [
          bucketText,
          typeof event.extraPct === "number"
            ? `Requested Extra: +${event.extraPct}%`
            : "",
          typeof event.requiredApprovals === "number"
            ? `Approvals Needed: ${event.approveCount ?? 1}/${event.requiredApprovals}`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "grant_decided":
      return {
        title: `Quota Override ${(event.grantStatus ?? "decided").toUpperCase()}`,
        lines: [
          bucketText,
          typeof event.extraPct === "number" ? `Extra: +${event.extraPct}%` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "pool_threshold":
      return {
        title: "Shared Quota Threshold Alert",
        lines: [
          bucketText,
          typeof event.remainingPct === "number"
            ? `Official Remaining: ${event.remainingPct}%`
            : "",
          resetIso ? `Next Reset (UTC): ${resetIso}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "reconciliation_alert":
      return {
        title: "Pool Reconciliation Drift Alert",
        lines: [
          bucketText,
          typeof event.unattributedGapPct === "number"
            ? `Unattributed Gap: ${event.unattributedGapPct}%`
            : "",
          typeof event.ghostDropPct === "number" && event.ghostDropPct > 0
            ? `Shadow Drop: ${event.ghostDropPct}%`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "quota_reset":
      return {
        title: "Quota Pool Refreshed",
        lines: [
          bucketText,
          typeof event.remainingPct === "number"
            ? `Remaining Now: ${event.remainingPct}%`
            : "",
          resetIso ? `Window Until (UTC): ${resetIso}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "prompt_credits_drop":
      return {
        title: "AI Credits Unexpected Decrease",
        lines: [
          "Paid AI Prompt Credits decreased unexpectedly; hard-lock check recommended.",
          `Console: ${dashboardUrl}`,
        ],
      };
    case "slot_queue_ready":
      return {
        title: "Shared Slot Queue Ready",
        lines: [
          bucketText,
          typeof event.queueDepth === "number"
            ? `Active Queue Depth: ${event.queueDepth}`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "renewal_reminder":
      return {
        title: "Family Plan Renewal Reminder",
        lines: [
          typeof event.daysRemaining === "number"
            ? `Upcoming Cycle In: ${event.daysRemaining} day(s)`
            : "Upcoming family subscription renewal window.",
          `Console: ${dashboardUrl}`,
        ],
      };
    case "policy_violation":
      return {
        title: "Fair Policy Violation Alert",
        lines: [
          event.actorRole ? `Actor Role: ${event.actorRole}` : "",
          event.violationKind ? `Violation: ${event.violationKind}` : "",
          bucketText,
          event.detailCode ? `Code: ${event.detailCode}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "integrity_alert":
      return {
        title: "Plugin Integrity / Anti-Tamper Alert",
        lines: [
          event.actorRole ? `Actor Role: ${event.actorRole}` : "",
          event.violationKind ? `Signal: ${event.violationKind}` : "",
          event.detailCode ? `Code: ${event.detailCode}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "test_ping":
    default:
      return {
        title: "AGY Family Control Webhook Test",
        lines: [
          "Zero-PII notification channel verified.",
          `Console: ${dashboardUrl}`,
        ],
      };
  }
}

export async function formatZeroPiiWebhookPayload(
  channelType: WebhookChannelType,
  event: ZeroPiiWebhookEvent,
  opts: { secretToken?: string | null; dashboardHost: string },
): Promise<{
  contentType: string;
  body: string;
  headers: Record<string, string>;
}> {
  const dashboardUrl = `https://${opts.dashboardHost.trim().toLowerCase()}/`;
  const occurredAtIso = new Date(event.occurredAtMs).toISOString();
  const familyIdShort = event.familyId.slice(0, 8);
  const { title, lines } = summarizeZeroPiiEventLines(event, dashboardUrl);

  if (channelType === "telegram") {
    const mdLines = [
      `*${escapeTelegramMarkdownV2(title)}*`,
      ...lines.map((l) => escapeTelegramMarkdownV2(l)),
      escapeTelegramMarkdownV2(`Time: ${occurredAtIso}`),
    ];
    const tgPayload: Record<string, unknown> = {
      text: mdLines.join("\n"),
      parse_mode: "MarkdownV2",
      disable_web_page_preview: true,
    };
    const secretTrim = opts.secretToken?.trim() ?? "";
    if (/^-?\d{5,20}$/.test(secretTrim)) {
      tgPayload.chat_id = secretTrim;
    }
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(tgPayload),
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
    };
  }

  // Generic zero-PII JSON webhook
  const genericPayload: Record<string, unknown> = {
    schema: "agy-fc-webhook-v1",
    eventType: event.eventType,
    severity: event.severity,
    familyIdShort,
    title,
    ...(event.bucketId ? { bucketId: event.bucketId } : {}),
    ...(typeof event.remainingPct === "number"
      ? { remainingPct: event.remainingPct }
      : {}),
    ...(event.resetAtMs && event.resetAtMs > 0
      ? { resetAtIso: new Date(event.resetAtMs).toISOString() }
      : {}),
    ...(event.grantStatus ? { grantStatus: event.grantStatus } : {}),
    ...(typeof event.extraPct === "number" ? { extraPct: event.extraPct } : {}),
    ...(typeof event.approveCount === "number"
      ? { approveCount: event.approveCount }
      : {}),
    ...(typeof event.requiredApprovals === "number"
      ? { requiredApprovals: event.requiredApprovals }
      : {}),
    ...(typeof event.unattributedGapPct === "number"
      ? { unattributedGapPct: event.unattributedGapPct }
      : {}),
    ...(typeof event.ghostDropPct === "number"
      ? { ghostDropPct: event.ghostDropPct }
      : {}),
    ...(typeof event.daysRemaining === "number"
      ? { daysRemaining: event.daysRemaining }
      : {}),
    ...(typeof event.queueDepth === "number"
      ? { queueDepth: event.queueDepth }
      : {}),
    ...(event.violationKind ? { violationKind: event.violationKind } : {}),
    ...(event.actorRole ? { actorRole: event.actorRole } : {}),
    ...(event.detailCode ? { detailCode: event.detailCode } : {}),
    dashboardUrl,
    occurredAtIso,
  };

  const body = JSON.stringify(genericPayload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Agy-Event": event.eventType,
  };
  if (opts.secretToken && opts.secretToken.trim().length > 0) {
    const sigHex = await hmacSha256Hex(opts.secretToken.trim(), body);
    headers["X-Agy-Webhook-Signature"] = `sha256=${sigHex}`;
  }
  return {
    contentType: "application/json; charset=utf-8",
    body,
    headers,
  };
}
