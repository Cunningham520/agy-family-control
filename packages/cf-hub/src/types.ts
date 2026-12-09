import { z } from "zod";

export interface Env {
  DB: D1Database;
  FAMILY_HUB: DurableObjectNamespace;
  DASHBOARD_HOST: string;
  AGENT_API_HOST: string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  SERVER_ACCESS_PEPPER: string;
  DASHBOARD_ADMIN_TOKEN?: string;
  EPHEMERAL_RL_SECRET?: string;
  AGENT_RATE_LIMITER?: RateLimit;
  ENROLL_RATE_LIMITER?: RateLimit;
  /** Optional deterministic clock override used exclusively by unit tests. */
  __TEST_NOW_MS?: () => number;
  /** Optional JWKS fetch override used exclusively by unit tests. */
  __TEST_JWKS_FETCHER?: (url: string) => Promise<Response>;
}

export function getNowMs(env?: Pick<Env, "__TEST_NOW_MS">): number {
  return env?.__TEST_NOW_MS ? env.__TEST_NOW_MS() : Date.now();
}

export const MAX_AGENT_BODY_BYTES = 64 * 1024; // 64 KiB strict hard limit
export const CLOCK_SKEW_MAX_MS = 60_000; // ±60s
export const NONCE_TTL_MS = 120_000; // 120s anti-replay window
export const LEASE_MAX_TTL_MS = 180_000; // 180s self-healing lease cap
export const ENROLL_CODE_TTL_MS = 15 * 60_000; // 15 minutes
export const DO_FLUSH_INTERVAL_MS = 5 * 60_000; // 5-minute D1 batch flush
export const DEVICE_FLUSH_TOUCH_INTERVAL_MS = 15 * 60_000; // 15-minute low-write-amp touch
export const INGESTED_RETENTION_MS = 90 * 24 * 60 * 60_000; // 90-day dedup baseline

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
}

export interface PendingGrantSummary {
  grantId: string;
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  extraPpm: number;
  status: "pending" | "approved" | "rejected" | "expired";
  e2eeReasonBlob: string | null;
  approveCount: number;
  rejectCount: number;
  requiredApprovals: number;
  eligibleVoterCount: number;
  myVote?: "approve" | "reject" | null;
  expiresAtMs?: number | null;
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
    memberAccountBlindIds: z.array(Hex64Schema).min(1).max(MAX_CHAT_ROOM_MEMBERS),
  })
  .strict();

export const AgentChatMessageCreateSchema = z
  .object({
    familyId: UuidLikeSchema,
    roomId: UuidLikeSchema,
    msgId: UuidLikeSchema,
    senderAccountBlindId: Hex64Schema,
    msgKind: z.enum(["text", "quota_card", "grant_ref"]).default("text"),
    e2eeBodyBlob: E2eeCiphertextSchema,
    sentAtMs: z.number().int().min(0),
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
      myBucketBudgets: MyBucketBudgetView[];
      peerActiveLeases: PeerActiveLeaseView[];
      adminPublicKeySpkiB64?: string | null;
      reconciliation?: ReconciliationBucketStatus[];
      pendingGrants?: PendingGrantSummary[];
      unreadChatCount?: number;
    };

// ============================================================================
// Dashboard Wire Schemas (Closed Strict Objects — Zero Raw Emails Stored!)
// ============================================================================

export const DashboardBootstrapRequestSchema = z
  .object({
    familyId: UuidLikeSchema,
    adminAccountBlindId: Hex64Schema,
    privacyMode: PrivacyModeSchema.default("e2ee_strict"),
    e2eeProfileBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardMemberUpsertSchema = z
  .object({
    accountBlindId: Hex64Schema,
    role: MemberRoleSchema.default("member"),
    accessPolicy: AccessPolicySchema.default("authorized"),
    /**
     * Optional pre-computed login email input ONLY when admin enables Web Dashboard login
     * for another authorized member: hashed immediately in Worker RAM via
     * HMAC-SHA256(SERVER_ACCESS_PEPPER, normalized) and discarded before D1 write.
     * Clients may alternatively pass `enableSelfWebLogin: true` or omit entirely.
     */
    webLoginEmailForHmacOnly: z.string().email().max(254).optional(),
    clearWebLogin: z.boolean().optional(),
    e2eeProfileBlob: E2eeCiphertextSchema.nullable().optional(),
  })
  .strict();

export const DashboardDeviceActionSchema = z
  .object({
    deviceId: UuidLikeSchema,
    action: z.enum(["revoke", "update_label"]),
    e2eeDeviceLabel: E2eeCiphertextSchema.nullable().optional(),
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

export const DashboardGrantActionSchema = z.discriminatedUnion("op", [
  DashboardGrantCreateSchema,
  DashboardGrantDecisionSchema,
  DashboardGrantVoteSchema,
]);

export const DashboardV2KeysSetupSchema = z
  .object({
    memberAuthProofHex: Hex64Schema,
    ownerAuthProofHex: Hex64Schema,
    adminPublicKeySpkiB64: z.string().min(32).max(512),
    wrappedAdminPrivateKeyBlob: E2eeCiphertextSchema,
    wrappedFamilyKeyForOwnerBlob: E2eeCiphertextSchema,
    keyVersion: z.number().int().min(1).max(1000).default(1),
  })
  .strict();

export const DashboardMemberPinSetSchema = z
  .object({
    accountBlindId: Hex64Schema,
    memberPin: z.string().regex(/^\d{6}$/, "Expected 6-digit numeric PIN"),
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
    memberAccountBlindIds: z.array(Hex64Schema).min(1).max(MAX_CHAT_ROOM_MEMBERS),
    isDefaultFamilyRoom: z.boolean().optional(),
  })
  .strict();

export const DashboardChatRoomMembersUpdateSchema = z
  .object({
    roomId: UuidLikeSchema,
    op: z.enum(["add", "remove"]),
    accountBlindId: Hex64Schema,
  })
  .strict();

export const DashboardChatMessageCreateSchema = z
  .object({
    roomId: UuidLikeSchema,
    msgId: UuidLikeSchema.optional(),
    msgKind: z.enum(["text", "quota_card", "grant_ref"]).default("text"),
    e2eeBodyBlob: E2eeCiphertextSchema,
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
    // Burn proportional work against bBytes length to avoid early-return timing leak
    let dummy = aBytes.byteLength ^ bBytes.byteLength;
    for (let i = 0; i < bBytes.byteLength; i++) {
      dummy |= bBytes[i]! ^ (aBytes[i % Math.max(1, aBytes.byteLength)] ?? 0);
    }
    return dummy === -1;
  }
  return timingSafeEqualBytes(aBytes, bBytes);
}
