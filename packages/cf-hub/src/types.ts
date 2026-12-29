import { z } from "zod";

export interface Env {
  /** Private PDF store. Only the authenticated admin route may access these objects. */
  ADMIN_GUIDES?: { get(key: string): Promise<{ body: BodyInit } | null> };
  DB: D1Database;
  FAMILY_HUB: DurableObjectNamespace;
  DASHBOARD_HOST: string;
  AGENT_API_HOST: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  REQUIRE_CLOUDFLARE_ACCESS_EDGE?: string;
  SERVER_ACCESS_PEPPER: string;
  /** Optional comma-separated legacy peppers from merged single-family hubs (read-only verification fallback). */
  LEGACY_SERVER_ACCESS_PEPPERS?: string;
  DASHBOARD_ADMIN_TOKEN?: string;
  EPHEMERAL_RL_SECRET?: string;
  WEBHOOK_ENCRYPTION_KEY?: string;
  ALLOW_INSECURE_HTTP_FOR_TESTS?: string;
  SINGLE_ORIGIN_MODE?: string;
  REALTIME_DISABLED?: string;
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
  /** Optional live pricing catalog fetch override used exclusively by unit tests. */
  __TEST_PRICING_FETCHER?: (
    url: string,
    init?: RequestInit,
  ) => Promise<Response>;
  /** Optional internal shared token set by self-hosted Node wrapper for trusted client IP forwarding. */
  __AGY_NODE_INTERNAL_RL_TOKEN?: string;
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
// Accept previous clients' rounded windows, but preserve the provider timestamp going forward.
export const RESET_BUCKET_MS = 300_000;
export const RESET_ROLLOVER_HYSTERESIS_MS = 150_000;
export const WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS = 60 * 60_000; // ±60m weekly/7d cross-device reset drift tolerance (Q45)
export const MAX_FUTURE_RESET_MS = 8 * 24 * 60 * 60_000; // +8d upper bound anti-poisoning
export const RECONCILIATION_GRACE_MS = 10 * 60_000; // 10-minute backfill grace
export const RECONCILIATION_GRACE_PULSES = 2; // 2-pulse backfill grace
export const RECONCILIATION_ALERT_COOLDOWN_MS = 15 * 60_000; // 15-minute WS alert dedupe
export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 15 * 60_000; // 15 minutes
export const PIN_PBKDF2_ITERATIONS = 100_000;
export const MAX_WEBHOOKS_PER_FAMILY = 10;
export const DEVICE_REFRESH_JOB_TTL_MS = 180_000; // 3-minute total remote refresh job window (supports Node pull/claim)
export const DEVICE_REFRESH_CLAIM_LEASE_MS = 90_000; // 90-second running claim lease
export const SELF_BOOST_MAX_SAMPLE_AGE_MS = 15 * 60_000; // 15-minute official sample freshness gate

export const DEFAULT_ALLOCATED_PPM = 250_000; // 25% guaranteed base share
export const DEFAULT_BURST_MAX_PPM = 350_000; // 35% normal elastic burst ceiling (when pool >= 60%)
export const DEFAULT_ELASTIC_FREEZE_FLOOR_PPM = 600_000; // <60% pool remaining tightens back to base share
export const DEFAULT_TAIL_BURST_MAX_PPM = 400_000; // 40% tail-window waste-prevention burst ceiling
export const DEFAULT_TAIL_POOL_FLOOR_PPM = 500_000; // >50% pool remaining required for tail-window release
export const DEFAULT_TAIL_WINDOW_MINUTES_5H = 45; // Last 45m of 5h window
export const DEFAULT_TAIL_WINDOW_MINUTES_WEEKLY = 1_440; // Last 24h (1440m) of weekly/7d window
export const CANONICAL_QUOTA_BUCKETS = [
  "3p-5h",
  "3p-weekly",
  "gemini-5h",
  "gemini-weekly",
] as const;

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
  return Math.round(rawMs);
}

export function quotaWindowHysteresisMs(bucketId?: string): number {
  return bucketId && /(?:^|[-_])(weekly|7d)$/i.test(bucketId)
    ? WEEKLY_RESET_ROLLOVER_HYSTERESIS_MS
    : RESET_ROLLOVER_HYSTERESIS_MS;
}

export function isNewQuotaWindow(
  candidateMs: number,
  existingMs: number,
  bucketId?: string,
): boolean {
  const normCandidate = normalizeWindowResetAtMs(candidateMs);
  const normExisting = normalizeWindowResetAtMs(existingMs);
  if (normCandidate <= 0) return false;
  if (normExisting <= 0) return true;
  return normCandidate > normExisting + quotaWindowHysteresisMs(bucketId);
}

export function isSameQuotaWindow(
  aMs: number,
  bMs: number,
  bucketId?: string,
): boolean {
  const normA = normalizeWindowResetAtMs(aMs);
  const normB = normalizeWindowResetAtMs(bMs);
  if (normA === 0 || normB === 0) return normA === normB;
  return Math.abs(normA - normB) <= quotaWindowHysteresisMs(bucketId);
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
export const PricingSourceSchema = z.enum([
  "official_table",
  "hub_catalog",
  "provisional_fallback",
]);
export const SeatAllocationModeSchema = z.enum(["auto", "fixed", "excluded"]);
export const PolicyEffectiveModeSchema = z.enum(["next_window", "immediate"]);
export const BucketLimitStatusSchema = z.enum([
  "usable",
  "near_limit",
  "at_exact_limit",
  "exceeded",
  "elastic_frozen",
  "pool_exhausted",
  "restricted",
]);
export const PoolVerificationStateSchema = z.enum([
  "verified",
  "pending_peer_sync",
  "stale_official",
]);
export const CalibrationModeSchema = z.enum([
  "solo_verified",
  "full_coverage_verified",
  "prior_cycle_baseline",
  "manual_override",
  "provisional_default",
]);
export const ScannedSurfaceSchema = z.enum(["desktop", "ide", "cli"]);
export const DeviceRefreshJobStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "failed",
  "expired",
]);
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
export const SelfBoostBlockingReasonSchema = z.enum([
  "none",
  "weekly_exhausted",
  "pool_exhausted",
  "restricted",
]);
export const HistoricalAdjustmentReasonKindSchema = z.enum([
  "fork_dedup",
  "pricing_revaluation",
  "fork_dedup_and_pricing",
  "manual_backfill",
]);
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
export const WebhookChannelTypeSchema = z.enum([
  "generic",
  "telegram",
  "feishu",
  "dingtalk",
  "wecom",
  "discord",
]);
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
export type PricingSource = z.infer<typeof PricingSourceSchema>;
export type SeatAllocationMode = z.infer<typeof SeatAllocationModeSchema>;
export type PolicyEffectiveMode = z.infer<typeof PolicyEffectiveModeSchema>;
export type BucketLimitStatus = z.infer<typeof BucketLimitStatusSchema>;
export type PoolVerificationState = z.infer<typeof PoolVerificationStateSchema>;
export type CalibrationMode = z.infer<typeof CalibrationModeSchema>;
export type ScannedSurface = z.infer<typeof ScannedSurfaceSchema>;
export type DeviceRefreshJobStatus = z.infer<typeof DeviceRefreshJobStatusSchema>;
export type DeviceRefreshFailureReason = z.infer<
  typeof DeviceRefreshFailureReasonSchema
>;
export type SelfBoostBlockingReason = z.infer<
  typeof SelfBoostBlockingReasonSchema
>;
export type HistoricalAdjustmentReasonKind = z.infer<
  typeof HistoricalAdjustmentReasonKindSchema
>;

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
    selfBoost: z.literal(true).optional(),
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
    manifestHash: Hex64Schema.nullable().optional(),
    integrityUnavailable: z.boolean().optional(),
    hooksConfigHash: Hex64Schema.nullable().optional(),
    hookSeq: z.number().int().min(0),
    hookLastAtMs: z.number().int().min(0).nullable().optional(),
    stateTamperCount: z.number().int().min(0).max(1_000_000).optional(),
    attestReplyNonce: z.string().min(8).max(128).nullable().optional(),
  })
  .strict();

export type ClientIntegrityPayload = z.infer<typeof ClientIntegrityPayloadSchema>;

export const SessionWatermarkItemSchema = z
  .object({
    sessionDigest: Hex64Schema,
    totalTokens: z.number().int().min(0),
  })
  .strict();

export type SessionWatermarkItem = z.infer<typeof SessionWatermarkItemSchema>;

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
  activeDeviceCount?: number;
  latestClientVersion?: string | null;
  issueOnOtherDevice?: boolean;
  todayUsage: {
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
  };
  usageWindows?: Array<{bucketId:string; windowResetAtMs:number; usedPpm:number; ceilingPpm:number}>;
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

export const SyncCoverageReportSchema = z
  .object({
    scanCompleted: z.boolean(),
    usageThroughAtMs: z.number().int().min(0),
    batchComplete: z.boolean(),
    scannedSurfaces: z.array(ScannedSurfaceSchema).max(4).optional(),
  })
  .strict();

export type SyncCoverageReport = z.infer<typeof SyncCoverageReportSchema>;

export const AgentRefreshJobClaimRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    activeAccountBlindId: Hex64Schema.nullable().optional(),
    jobId: UuidLikeSchema.optional(),
  })
  .strict();

export type AgentRefreshJobClaimRequest = z.infer<
  typeof AgentRefreshJobClaimRequestSchema
>;

export const AgentRefreshJobFinishRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    jobId: UuidLikeSchema,
    claimId: UuidLikeSchema,
    outcome: z.enum(["completed", "failed"]),
    activeAccountBlindId: Hex64Schema.nullable().optional(),
    sampleObservedAtMs: z.number().int().min(0).nullable().optional(),
    syncedAtMs: z.number().int().min(0).nullable().optional(),
    failureReason: DeviceRefreshFailureReasonSchema.nullable().optional(),
  })
  .strict();

export type AgentRefreshJobFinishRequest = z.infer<
  typeof AgentRefreshJobFinishRequestSchema
>;

export interface DeviceRefreshJob {
  jobId: string;
  familyId: string;
  deviceId: string;
  requestedByBlindId: string | null;
  targetBucketId: string | null;
  status: DeviceRefreshJobStatus;
  claimId: string | null;
  requestedAtMs: number;
  claimedAtMs: number | null;
  leaseExpiresAtMs: number | null;
  expiresAtMs: number;
  completedAtMs: number | null;
  sampleObservedAtMs: number | null;
  failureReason: DeviceRefreshFailureReason | null;
  updatedAtMs: number;
}

export interface PendingRefreshJobHint {
  jobId: string;
  requestedAtMs: number;
  expiresAtMs: number;
  targetBucketId?: string | null;
}

export interface PoolVerificationSummary {
  bucketId: string;
  state: PoolVerificationState;
  coveredDeviceCount: number;
  expectedDeviceCount: number;
  unverifiedDeviceCount: number;
  verifiedThroughAtMs: number | null;
  officialSampleAtMs: number | null;
  lastUploadAtMs: number | null;
  calibrationMode: CalibrationMode;
}

export interface SelfBoostReceipt {
  ok: true;
  grantId: string;
  selfBoosted: true;
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  previousCeilingPpm: number;
  effectiveCeilingPpm: number;
  approvedExtraPpm: number;
  usableNow: boolean;
  blockingReason: SelfBoostBlockingReason;
  pairedWeeklyBucketId?: string | null;
  pairedWeeklyUsedPpm?: number | null;
  pairedWeeklyCeilingPpm?: number | null;
  serverTimeMs?: number;
}

export interface SelfBoostSampleStaleError {
  error: "sample_stale";
  sampleAgeMs: number;
  boostConsumed: false;
  maxSampleAgeMs?: number;
  serverTimeMs?: number;
}

export interface PolicySyncReceiptSummary {
  policyRevision: number;
  syncedDevices: number;
  totalActiveDevices: number;
  pendingDeviceIds?: string[];
}

export const SyncPulseRequestSchema = z
  .object({
    schemaVersion: z.literal(2),
    familyId: z.string().min(1).max(64),
    activeAccountBlindId: Hex64Schema,
    knownPolicyRevision: z.number().int().min(0),
    confirmedPolicyRevision: z.number().int().min(0).optional(),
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
    sessionWatermarks: z.array(SessionWatermarkItemSchema).max(64).optional(),
    syncCoverage: SyncCoverageReportSchema.optional(),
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
  officialSampleAtMs?: number | null;
  lastUploadAtMs?: number | null;
  verifiedThroughAtMs?: number | null;
  coveredDeviceCount?: number;
  expectedDeviceCount?: number;
  verificationState?: PoolVerificationState;
  calibrationMode?: CalibrationMode;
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
  allocationMode?: SeatAllocationMode;
  burstMaxPpm: number;
  elasticFreezeFloorPpm: number;
  tailBurstMaxPpm?: number;
  tailPoolFloorPpm?: number;
  tailWindowMinutes?: number;
  tailReleaseActive?: boolean;
  effectiveCeilingPpm?: number;
  approvedExtraPpm: number;
  myUsedPpm: number;
  poolOfficialRemainingPpm: number | null;
  elasticFrozen: boolean;
  hardBlockEnabled: boolean;
  provisionalUsage?: boolean;
  deferredPersonalLock?: boolean;
  verificationState?: PoolVerificationState;
  verifiedThroughAtMs?: number | null;
  pendingAllocatedPpm?: number | null;
  pendingEffectiveAfterResetMs?: number | null;
  limitStatus?: BucketLimitStatus;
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
      lockedBuckets?: string[];
      pendingRefreshJob?: PendingRefreshJobHint | null;
      poolVerification?: PoolVerificationSummary[];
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
    action: z.enum([
      "revoke",
      "retire",
      "update_label",
      "bind_account",
      "unbind_account",
      "request_refresh",
      "refresh_status",
    ]),
    requestId: UuidLikeSchema.optional(),
    targetBucketId: BucketIdSchema.optional(),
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
    allocationMode: SeatAllocationModeSchema.optional(),
    burstMaxPpm: z.number().int().min(0).max(1_000_000),
    elasticFreezeFloorPpm: z
      .number()
      .int()
      .min(0)
      .max(1_000_000)
      .default(DEFAULT_ELASTIC_FREEZE_FLOOR_PPM),
    tailBurstMaxPpm: z.number().int().min(0).max(1_000_000).optional(),
    tailPoolFloorPpm: z.number().int().min(0).max(1_000_000).optional(),
    tailWindowMinutes: z.number().int().min(0).max(10_080).optional(),
    hardBlockEnabled: z.boolean().default(true),
  })
  .strict();

export const DashboardPoliciesUpsertSchema = z
  .object({
    policies: z.array(DashboardPolicyItemSchema).min(1).max(64),
    applyToAllAuthorized: z.boolean().optional(),
    effectiveMode: PolicyEffectiveModeSchema.optional(),
  })
  .strict();

export const DashboardPoliciesPreviewRequestSchema = z
  .object({
    policies: z.array(DashboardPolicyItemSchema).min(1).max(64),
    applyToAllAuthorized: z.boolean().optional(),
    effectiveMode: PolicyEffectiveModeSchema.optional(),
  })
  .strict();

export type DashboardPoliciesPreviewRequest = z.infer<
  typeof DashboardPoliciesPreviewRequestSchema
>;

export interface DashboardPolicyPreviewDiffItem {
  accountBlindId: string;
  bucketId: string;
  allocationMode: SeatAllocationMode;
  currentAllocatedPpm: number;
  proposedAllocatedPpm: number;
  currentEffectiveCeilingPpm: number;
  proposedEffectiveCeilingPpm: number;
  currentUsedPpm: number;
  wouldImmediatelyRestrict: boolean;
}

export interface DashboardPoliciesPreviewResponse {
  ok: boolean;
  effectiveMode: PolicyEffectiveMode;
  recommendedEffectiveMode: PolicyEffectiveMode;
  bucketTotalsPpm: Record<string, number>;
  items: DashboardPolicyPreviewDiffItem[];
  warnings: Array<{
    bucketId: string;
    accountBlindId?: string;
    reason:
      | "fixed_sum_exceeds_pool"
      | "no_auto_headroom"
      | "immediate_over_limit"
      | "fixed_share_reduced";
  }>;
  syncReceipt: PolicySyncReceiptSummary;
  serverTimeMs: number;
}

export const HistoricalAdjustmentPreviewRequestSchema = z
  .object({
    reasonKind: HistoricalAdjustmentReasonKindSchema.default(
      "fork_dedup_and_pricing",
    ),
    bucketIds: z.array(BucketIdSchema).max(16).optional(),
    fromMs: z.number().int().min(0).optional(),
    toMs: z.number().int().min(0).optional(),
  })
  .strict();

export type HistoricalAdjustmentPreviewRequest = z.infer<
  typeof HistoricalAdjustmentPreviewRequestSchema
>;

export interface HistoricalAdjustmentWindowDelta {
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  beforeCostMicroUsd: number;
  afterCostMicroUsd: number;
  beforeUsedPpm: number;
  afterUsedPpm: number;
  forkDedupDeltaMicroUsd: number;
  pricingRevaluationDeltaMicroUsd: number;
  affectedEventsCount: number;
}

export interface HistoricalAdjustmentPreviewResponse {
  ok: boolean;
  previewHash: string;
  reasonKind: HistoricalAdjustmentReasonKind;
  affectedWindows: HistoricalAdjustmentWindowDelta[];
  totalBeforeCostMicroUsd: number;
  totalAfterCostMicroUsd: number;
  totalNetDeltaMicroUsd: number;
  serverTimeMs: number;
}

export const HistoricalAdjustmentApplyRequestSchema = z
  .object({
    adjustmentBatchId: UuidLikeSchema,
    previewHash: Hex64Schema,
    reasonKind: HistoricalAdjustmentReasonKindSchema.default(
      "fork_dedup_and_pricing",
    ),
    bucketIds: z.array(BucketIdSchema).max(16).optional(),
    fromMs: z.number().int().min(0).optional(),
    toMs: z.number().int().min(0).optional(),
  })
  .strict();

export type HistoricalAdjustmentApplyRequest = z.infer<
  typeof HistoricalAdjustmentApplyRequestSchema
>;

export interface HistoricalAdjustmentApplyResponse {
  ok: boolean;
  adjustmentBatchId: string;
  previewHash: string;
  alreadyApplied: boolean;
  affectedWindowsCount: number;
  totalNetDeltaMicroUsd: number;
  appliedAtMs: number;
  serverTimeMs: number;
}

export const DashboardPoolCalibrationSchema = z
  .object({
    op: z.enum(["set", "reset"]),
    bucketId: BucketIdSchema,
    fullPoolMicroUsd: z
      .number()
      .int()
      .min(500_000)
      .max(50_000_000_000)
      .optional(),
    preserveSamples: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) => d.op === "reset" || typeof d.fullPoolMicroUsd === "number",
    "fullPoolMicroUsd is required when op === 'set'",
  );

export type DashboardPoolCalibrationRequest = z.infer<
  typeof DashboardPoolCalibrationSchema
>;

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

export const DashboardKeysRotateEpochSchema = z
  .object({
    wrappedEpochKeyBlob: E2eeCiphertextSchema.optional(),
    wrappedDataKeyBlob: E2eeCiphertextSchema.optional(),
    wrappedPrevEpochKeyBlob: E2eeCiphertextSchema.nullable().optional(),
    wrappedPrevEpochBlob: E2eeCiphertextSchema.nullable().optional(),
    previousKeyVersion: z.number().int().positive(),
    memberAuthProofHex: Hex64Schema,
    ownerAuthProofHex: Hex64Schema,
    adminPublicKeySpkiB64: z.string().min(32).max(512),
    wrappedAdminPrivateKeyBlob: E2eeCiphertextSchema,
    wrappedFamilyKeyForOwnerBlob: E2eeCiphertextSchema,
    ownerEcdhPublicJwk: z.string().min(20).max(2048).optional(),
    reason: z.string().min(1).max(64).optional(),
  })
  .strict()
  .refine(
    (d) => Boolean(d.wrappedEpochKeyBlob || d.wrappedDataKeyBlob),
    "wrappedEpochKeyBlob or wrappedDataKeyBlob is required",
  );

export const DashboardMinClientVersionSchema = z
  .object({
    minClientVersion: z.string().max(32).nullable(),
  })
  .strict();

export const DashboardPricingSyncSchema = z
  .object({
    force: z.boolean().optional(),
    source: z.enum(["auto", "models.dev", "litellm"]).optional(),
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
    op: z.enum(["add", "remove", "rekey"]),
    accountBlindId: Hex64Schema.optional(),
    roomKeyWraps: z
      .array(ChatRoomKeyWrapItemSchema)
      .max(MAX_CHAT_ROOM_MEMBERS)
      .optional(),
  })
  .strict()
  .refine(
    (d) => d.op === "rekey" || Boolean(d.accountBlindId),
    "accountBlindId is required for add/remove",
  );

export const DashboardChatRoomRekeySchema = z
  .object({
    expectedKeyVersion: z.number().int().positive(),
    roomKeyWraps: z
      .array(ChatRoomKeyWrapItemSchema)
      .min(1)
      .max(MAX_CHAT_ROOM_MEMBERS),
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

export {
  MAX_WEBHOOK_RESPONSE_BYTES,
  WEBHOOK_FETCH_TIMEOUT_MS,
  formatZeroPiiWebhookPayload,
  maskWebhookTargetUrl,
  readBoundedResponseText,
  validateWebhookTargetUrl,
  verifyWebhookResponseSuccess,
} from "./webhooks.ts";
