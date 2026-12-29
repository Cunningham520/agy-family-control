import {
  computeAccessLoginHashHex,
  computeV2KeyAuthHashHex,
  computeWebHandoffHashHex,
  computeWebSessionHashHex,
  getAllServerAccessPeppers,
  hashMemberPinPbkdf2,
  verifyMemberPinHash,
} from "./access-jwt.ts";
import type { EnrolledDeviceRecord } from "./auth-ed25519.ts";
import { isMissingSchemaError } from "./db-adapter.ts";
import {
  defaultFullPoolMicroUsd,
  defaultTailWindowMinutes,
} from "./forensics.ts";
import { recordManualPriceOverridePatterns } from "./pricing-sync.ts";
import {
  compareSemver,
  decryptServerSecret,
  encryptServerSecret,
} from "./security.ts";
import {
  type AgentEnrollRequest,
  CANONICAL_QUOTA_BUCKETS,
  type CalibrationMode,
  CHAT_RETENTION_MS,
  type ChatRoomKeyWrapItem,
  DEFAULT_TAIL_BURST_MAX_PPM,
  DEFAULT_TAIL_POOL_FLOOR_PPM,
  DEVICE_REFRESH_CLAIM_LEASE_MS,
  DEVICE_REFRESH_JOB_TTL_MS,
  type DeviceRefreshFailureReason,
  type DeviceRefreshJob,
  type DeviceRefreshJobStatus,
  ENROLL_CODE_MAX_TTL_SEC,
  ENROLL_CODE_MIN_TTL_SEC,
  ENROLL_CODE_TTL_MS,
  type Env,
  GRANT_VOTE_TIMEOUT_MS,
  type HistoricalAdjustmentReasonKind,
  type HistoricalAdjustmentWindowDelta,
  INGESTED_RETENTION_MS,
  type IntegrityStatus,
  MAX_CHAT_MESSAGES_PER_ROOM,
  MAX_CHAT_ROOM_MEMBERS,
  MAX_WEBHOOKS_PER_FAMILY,
  type MemberStatus,
  type OwnerSealedModelItem,
  PIN_LOCKOUT_MS,
  PIN_MAX_FAILED_ATTEMPTS,
  type PendingGrantSummary,
  type PendingRefreshJobHint,
  type PluginInstallLiveStatus,
  type PolicySyncReceiptSummary,
  type PolicyViolationAlert,
  type PriceCatalogWireItem,
  type SeatAllocationMode,
  type ViolationKind,
  type VotingQuorumMode,
  WEBHOOK_FETCH_TIMEOUT_MS,
  WEB_HANDOFF_TTL_MS,
  WEB_MEMBER_SESSION_TTL_MS,
  type WebhookChannelType,
  type WebhookEventType,
  type ZeroPiiWebhookEvent,
  bytesToBase64Url,
  formatZeroPiiWebhookPayload,
  quotaWindowHysteresisMs,
  maskWebhookTargetUrl,
  normalizeWindowResetAtMs,
  sha256Hex,
  validateWebhookTargetUrl,
  verifyWebhookResponseSuccess,
} from "./types.ts";

export interface FamilyRow {
  family_id: string;
  privacy_mode: "e2ee_strict" | "pseudonymous_standard";
  policy_revision: number;
  created_at_ms: number;
  owner_account_blind_id?: string | null;
  voting_quorum_mode?: VotingQuorumMode;
  voting_ttl_minutes?: number;
  price_catalog_version?: number;
  e2ee_ledger_blob?: string | null;
  e2ee_covenant_blob?: string | null;
  e2ee_family_name_blob?: string | null;
  expected_client_hashes_json?: string | null;
}

export interface FamilyAccountRow {
  account_blind_id: string;
  family_id: string;
  role: "admin" | "member";
  access_policy: "authorized" | "restricted";
  e2ee_profile_blob: string | null;
  updated_at_ms: number;
  status?: MemberStatus;
  expires_at_ms?: number | null;
  paused_at_ms?: number | null;
}

export interface MemberPolicyRow {
  family_id: string;
  account_blind_id: string;
  bucket_id: string;
  allocated_ppm: number;
  allocation_mode?: SeatAllocationMode | null;
  burst_max_ppm: number;
  elastic_freeze_floor_ppm: number;
  tail_burst_max_ppm?: number | null;
  tail_pool_floor_ppm?: number | null;
  tail_window_minutes?: number | null;
  pending_allocated_ppm?: number | null;
  pending_burst_max_ppm?: number | null;
  pending_allocation_mode?: SeatAllocationMode | null;
  pending_effective_after_reset_ms?: number | null;
  hard_block_enabled: number;
  updated_at_ms: number;
}

export interface QuotaOverrideGrantRow {
  grant_id: string;
  family_id: string;
  account_blind_id: string;
  bucket_id: string;
  window_reset_at_ms: number;
  extra_ppm: number;
  status: "pending" | "approved" | "rejected";
  e2ee_reason_blob: string | null;
  created_at_ms: number;
  decided_at_ms: number | null;
  withdrawn_at_ms?: number | null;
}

export interface PoolCalibrationRow {
  family_id: string;
  bucket_id: string;
  median_full_pool_micro_usd: number;
  sample_count: number;
  unattributed_drift_streak: number;
  manual_override?: number;
  prior_cycle_usd_per_pct?: number | null;
  calibration_mode?: CalibrationMode | null;
  last_verified_through_at_ms?: number | null;
  price_catalog_version?: number | null;
  updated_at_ms: number;
}

export function resolvePolicyTailFields(p: {
  bucket_id: string;
  allocated_ppm: number;
  burst_max_ppm: number;
  tail_burst_max_ppm?: number | null;
  tail_pool_floor_ppm?: number | null;
  tail_window_minutes?: number | null;
}): {
  tailBurstMaxPpm: number;
  tailPoolFloorPpm: number;
  tailWindowMinutes: number;
} {
  const tailBurstMaxPpm =
    p.allocated_ppm <= 0 && p.burst_max_ppm <= 0
      ? 0
      : p.tail_burst_max_ppm !== null && p.tail_burst_max_ppm !== undefined
        ? Math.min(1_000_000, Math.max(0, Math.floor(p.tail_burst_max_ppm)))
        : Math.min(
            1_000_000,
            Math.max(
              p.allocated_ppm,
              p.burst_max_ppm,
              DEFAULT_TAIL_BURST_MAX_PPM,
            ),
          );
  const tailPoolFloorPpm =
    p.tail_pool_floor_ppm !== null && p.tail_pool_floor_ppm !== undefined
      ? Math.min(1_000_000, Math.max(0, Math.floor(p.tail_pool_floor_ppm)))
      : DEFAULT_TAIL_POOL_FLOOR_PPM;
  const tailWindowMinutes =
    p.tail_window_minutes !== null && p.tail_window_minutes !== undefined
      ? Math.min(10_080, Math.max(0, Math.floor(p.tail_window_minutes)))
      : defaultTailWindowMinutes(p.bucket_id);
  return { tailBurstMaxPpm, tailPoolFloorPpm, tailWindowMinutes };
}

export interface DailyRollupRow {
  day_key: string;
  account_blind_id: string;
  bucket_id: string;
  steps_count: number;
  total_tokens: number;
  cost_micro_usd: number;
  provisional_count: number;
  e2ee_model_breakdown: string | null;
  updated_at_ms: number;
}

export interface PriceCatalogDbRow {
  model_pattern: string;
  effective_from_ms: number;
  bucket_group: "gemini" | "3p" | "argon";
  is_flagship_fallback: number;
  in_micro_per_1m: number;
  out_micro_per_1m: number;
  cache_read_micro_per_1m: number;
  cache_write_micro_per_1m: number;
}

export interface FamilyWebhookRow {
  webhook_id: string;
  family_id: string;
  channel_type: WebhookChannelType;
  label: string;
  target_url: string;
  secret_token: string | null;
  events_json: string;
  enabled: number;
  cooldown_sec: number;
  last_sent_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export function utcDayKeyFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcDayKeyDaysAgo(nowMs: number, daysAgo: number): string {
  return utcDayKeyFromMs(nowMs - daysAgo * 86_400_000);
}

export const MEMBER_ONLINE_WINDOW_MS = 30 * 60_000;
export const MEMBER_IDLE_WINDOW_MS = 24 * 60 * 60_000; // 24 hours

export function classifyMemberLiveActiveStatus(params: {
  pluginInstalled: boolean;
  recentConversation?: boolean;
  isWsOnline?: boolean;
  lastSeenMs: number | null;
  nowMs: number;
}): PluginInstallLiveStatus {
  if (!params.pluginInstalled) {
    return "not_installed";
  }
  if (params.recentConversation) {
    return "installed_online";
  }
  if (
    params.isWsOnline || (params.lastSeenMs !== null &&
    params.lastSeenMs > 0 &&
    params.nowMs - params.lastSeenMs <= MEMBER_IDLE_WINDOW_MS)
  ) {
    return "installed_idle";
  }
  return "installed_offline";
}

const INTEGRITY_SEVERITY_RANK: Record<IntegrityStatus, number> = {
  unknown: 0,
  verified: 1,
  hook_suspect: 2,
  mismatch: 3,
  state_tampered: 4,
};

export function pickWorstIntegrityStatus(
  statuses: IntegrityStatus[],
): IntegrityStatus {
  let worst: IntegrityStatus = "unknown";
  for (const s of statuses) {
    if (INTEGRITY_SEVERITY_RANK[s] > INTEGRITY_SEVERITY_RANK[worst]) {
      worst = s;
    }
  }
  return worst;
}

// A member can have several installations. Pair the status with its own
// version, and retain older findings in the device detail and audit trail.
export function summarizeMemberIntegrity(
  devices: readonly {
    integrityStatus: IntegrityStatus;
    lastIntegrityAtMs: number | null;
    clientVersion: string | null;
    status: string;
    retiredAtMs?: number | null;
  }[],
  nowMs: number,
): {
  integrityStatus: IntegrityStatus;
  clientVersion: string | null;
  activeDeviceCount: number;
  latestClientVersion: string | null;
  issueOnOtherDevice: boolean;
} {
  const active = devices
    .filter((d) => d.status === "active" && !(d.retiredAtMs != null && d.retiredAtMs > 0))
    .sort((a, b) => (b.lastIntegrityAtMs ?? 0) - (a.lastIntegrityAtMs ?? 0));
  const current = active.filter(
    (d) =>
      d.lastIntegrityAtMs !== null &&
      d.lastIntegrityAtMs >= nowMs - MEMBER_IDLE_WINDOW_MS,
  );
  let integrityStatus: IntegrityStatus;
  if (current.length > 0) {
    integrityStatus = pickWorstIntegrityStatus(
      current.map((d) => d.integrityStatus),
    );
  } else if (active.some((d) => d.integrityStatus === "verified")) {
    // Preserve last-verified status when an active device simply crossed >24h idle
    // (avoiding contradiction with `summary.liveState.deviceIntegrityByDeviceId`, #10 Anomaly #5c),
    // while stale tamper/mismatch rows still decay to `"unknown"` after 24h.
    integrityStatus = "verified";
  } else {
    integrityStatus = "unknown";
  }
  const source =
    current.find((d) => d.integrityStatus === integrityStatus) ??
    active.find((d) => d.integrityStatus === integrityStatus) ??
    active[0];
  const versionPool = current.length > 0 ? current : active;
  let latestClientVersion: string | null = active[0]?.clientVersion ?? null;
  for (const d of versionPool) {
    if (!d.clientVersion) continue;
    if (!latestClientVersion) {
      latestClientVersion = d.clientVersion;
      continue;
    }
    const cmp = compareSemver(d.clientVersion, latestClientVersion);
    if (cmp !== null && cmp > 0) {
      latestClientVersion = d.clientVersion;
    }
  }
  const hasVerifiedActiveDevice = active.some(
    (d) => d.integrityStatus === "verified" && d !== source,
  );
  const issueOnOtherDevice = Boolean(
    active.length > 1 &&
      hasVerifiedActiveDevice &&
      integrityStatus !== "verified" &&
      source !== undefined,
  );
  return {
    integrityStatus,
    clientVersion: source?.clientVersion ?? null,
    activeDeviceCount: active.length,
    latestClientVersion,
    issueOnOtherDevice,
  };
}

export function parseExpectedClientHashesJson(
  raw: string | null | undefined,
): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out = new Set<string>();
    for (const item of parsed) {
      if (typeof item === "string") {
        const norm = item.trim().toLowerCase();
        if (/^[0-9a-f]{64}$/.test(norm)) {
          out.add(norm);
        }
      }
    }
    return Array.from(out);
  } catch {
    return [];
  }
}

export async function zeroMemberQuotaPoliciesForRestricted(
  db: D1Database,
  familyId: string,
  accountBlindId: string,
  nowMs: number,
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE member_quota_policies
         SET allocated_ppm = 0,
             burst_max_ppm = 0,
             tail_burst_max_ppm = 0,
             hard_block_enabled = 1,
             updated_at_ms = ?
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(nowMs, familyId, accountBlindId)
      .run();
  } catch (err) {
    if (!isMissingSchemaError(err)) return;
    await db
      .prepare(
        `UPDATE member_quota_policies
         SET allocated_ppm = 0,
             burst_max_ppm = 0,
             hard_block_enabled = 1,
             updated_at_ms = ?
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(nowMs, familyId, accountBlindId)
      .run()
      .catch(() => {});
  }
}

// ============================================================================
// v0.5.0 Fair Policy Violation Alerts & Anti-Tamper Integrity Storage
// ============================================================================

export async function recordPolicyViolationAlert(
  db: D1Database,
  params: {
    alertId?: string;
    familyId: string;
    accountBlindId: string;
    actorRole: "admin" | "member";
    violationKind: ViolationKind;
    bucketId?: string | null;
    detailCode?: string | null;
    occurredAtMs: number;
  },
): Promise<PolicyViolationAlert> {
  const alert: PolicyViolationAlert = {
    alertId: (params.alertId ?? crypto.randomUUID()).toLowerCase(),
    accountBlindId: params.accountBlindId.toLowerCase(),
    actorRole: params.actorRole,
    violationKind: params.violationKind,
    bucketId: params.bucketId ?? null,
    detailCode: params.detailCode ?? null,
    occurredAtMs: params.occurredAtMs,
  };
  try {
    await db
      .prepare(
        `INSERT INTO policy_violation_alerts (
           alert_id, family_id, account_blind_id, actor_role,
           violation_kind, bucket_id, detail_code, occurred_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        alert.alertId,
        params.familyId,
        alert.accountBlindId,
        alert.actorRole,
        alert.violationKind,
        alert.bucketId,
        alert.detailCode,
        alert.occurredAtMs,
      )
      .run();
  } catch {
    // Gracefully skip write on pre-0004 databases while preserving return structure
  }
  return alert;
}

export async function listPolicyViolationAlerts(
  db: D1Database,
  params: {
    familyId: string;
    limit?: number;
    sinceMs?: number | null;
  },
): Promise<PolicyViolationAlert[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.floor(params.limit ?? 30)));
  try {
    const res =
      params.sinceMs !== null &&
      params.sinceMs !== undefined &&
      Number.isSafeInteger(params.sinceMs)
        ? await db
            .prepare(
              `SELECT alert_id, account_blind_id, actor_role, violation_kind,
                      bucket_id, detail_code, occurred_at_ms
               FROM policy_violation_alerts
               WHERE family_id = ? AND occurred_at_ms >= ?
               ORDER BY occurred_at_ms DESC, alert_id DESC
               LIMIT ?`,
            )
            .bind(params.familyId, params.sinceMs, safeLimit)
            .all<{
              alert_id: string;
              account_blind_id: string;
              actor_role: "admin" | "member";
              violation_kind: ViolationKind;
              bucket_id: string | null;
              detail_code: string | null;
              occurred_at_ms: number;
            }>()
        : await db
            .prepare(
              `SELECT alert_id, account_blind_id, actor_role, violation_kind,
                      bucket_id, detail_code, occurred_at_ms
               FROM policy_violation_alerts
               WHERE family_id = ?
               ORDER BY occurred_at_ms DESC, alert_id DESC
               LIMIT ?`,
            )
            .bind(params.familyId, safeLimit)
            .all<{
              alert_id: string;
              account_blind_id: string;
              actor_role: "admin" | "member";
              violation_kind: ViolationKind;
              bucket_id: string | null;
              detail_code: string | null;
              occurred_at_ms: number;
            }>();

    return (res.results ?? []).map((r) => ({
      alertId: r.alert_id,
      accountBlindId: r.account_blind_id,
      actorRole: r.actor_role,
      violationKind: r.violation_kind,
      bucketId: r.bucket_id,
      detailCode: r.detail_code,
      occurredAtMs: r.occurred_at_ms,
    }));
  } catch {
    return [];
  }
}

export async function getFamilyExpectedClientHashes(
  db: D1Database,
  familyId: string,
): Promise<string[]> {
  try {
    const row = await db
      .prepare(
        `SELECT expected_client_hashes_json FROM families WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<{ expected_client_hashes_json: string | null }>();
    return parseExpectedClientHashesJson(row?.expected_client_hashes_json);
  } catch {
    return [];
  }
}

export async function updateFamilyExpectedClientHashes(
  db: D1Database,
  familyId: string,
  hashes: string[],
): Promise<
  | { ok: true; expectedClientHashes: string[]; policyRevision: number }
  | { ok: false; errorCode: string }
> {
  const normalized = Array.from(
    new Set(
      hashes
        .map((h) => h.trim().toLowerCase())
        .filter((h) => /^[0-9a-f]{64}$/.test(h)),
    ),
  );
  const serialized = normalized.length > 0 ? JSON.stringify(normalized) : null;
  try {
    await db
      .prepare(
        `UPDATE families
         SET expected_client_hashes_json = ?,
             policy_revision = policy_revision + 1
         WHERE family_id = ?`,
      )
      .bind(serialized, familyId)
      .run();
  } catch {
    return { ok: false, errorCode: "migration_0004_required" };
  }
  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(familyId)
    .first<{ policy_revision: number }>();
  return {
    ok: true,
    expectedClientHashes: normalized,
    policyRevision: revRow?.policy_revision ?? 1,
  };
}

export async function updateDeviceIntegrityTelemetry(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    integrityStatus: IntegrityStatus;
    clientVersion?: string | null;
    lastManifestHash?: string | null;
    lastHookSeq?: number | null;
    lastIntegrityAtMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE devices
         SET integrity_status = ?,
             client_version = COALESCE(?, client_version),
             last_manifest_hash = COALESCE(?, last_manifest_hash),
             last_hook_seq = CASE
               WHEN ? IS NOT NULL THEN ?
               ELSE last_hook_seq
             END,
             last_integrity_at_ms = ?
         WHERE family_id = ? AND device_id = ? AND COALESCE(last_integrity_at_ms, 0) <= ?`,
      )
      .bind(
        params.integrityStatus,
        params.clientVersion ?? null,
        params.lastManifestHash ?? null,
        params.lastHookSeq ?? null,
        params.lastHookSeq ?? 0,
        params.lastIntegrityAtMs,
        params.familyId,
        params.deviceId,
        params.lastIntegrityAtMs,
      )
      .run();
  } catch {
    // Gracefully skip on pre-0004 DBs
  }
}

// ============================================================================
// Zero-PII Admin Audit Log (`B-47`)
// ============================================================================

export async function recordAdminAuditEvent(
  db: D1Database,
  params: {
    familyId: string;
    actorBlindId?: string | null;
    actionEnum: string;
    targetId?: string | null;
    policyRevision?: number | null;
    occurredAtMs: number;
  },
): Promise<void> {
  try {
    const eventId = crypto.randomUUID().toLowerCase();
    await db
      .prepare(
        `INSERT INTO admin_audit_events (
           event_id, family_id, actor_blind_id, action_enum, target_id,
           policy_revision, occurred_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        eventId,
        params.familyId,
        params.actorBlindId ?? null,
        params.actionEnum,
        params.targetId ?? null,
        params.policyRevision ?? null,
        params.occurredAtMs,
      )
      .run();
  } catch {
    // Gracefully skip on pre-0003 databases
  }
}

export async function queryAdminAuditEvents(
  db: D1Database,
  params: {
    familyId: string;
    beforeMs?: number | null;
    beforeEventId?: string | null;
    limit?: number;
  },
) {
  const safeLimit = Math.min(50, Math.max(1, Math.floor(params.limit ?? 25)));
  const hasComposite =
    params.beforeMs !== null &&
    params.beforeMs !== undefined &&
    Number.isSafeInteger(params.beforeMs) &&
    Boolean(params.beforeEventId);
  const hasBeforeMs =
    params.beforeMs !== null &&
    params.beforeMs !== undefined &&
    Number.isSafeInteger(params.beforeMs);

  try {
    const res = await (hasComposite
      ? db
          .prepare(
            `SELECT event_id, actor_blind_id, action_enum, target_id, policy_revision, occurred_at_ms
             FROM admin_audit_events
             WHERE family_id = ?
               AND (occurred_at_ms < ? OR (occurred_at_ms = ? AND event_id < ?))
             ORDER BY occurred_at_ms DESC, event_id DESC
             LIMIT ?`,
          )
          .bind(
            params.familyId,
            params.beforeMs,
            params.beforeMs,
            params.beforeEventId,
            safeLimit,
          )
      : hasBeforeMs
        ? db
            .prepare(
              `SELECT event_id, actor_blind_id, action_enum, target_id, policy_revision, occurred_at_ms
               FROM admin_audit_events
               WHERE family_id = ? AND occurred_at_ms <= ?
               ORDER BY occurred_at_ms DESC, event_id DESC
               LIMIT ?`,
            )
            .bind(params.familyId, params.beforeMs, safeLimit)
        : db
            .prepare(
              `SELECT event_id, actor_blind_id, action_enum, target_id, policy_revision, occurred_at_ms
               FROM admin_audit_events
               WHERE family_id = ?
               ORDER BY occurred_at_ms DESC, event_id DESC
               LIMIT ?`,
            )
            .bind(params.familyId, safeLimit)
    ).all<{
      event_id: string;
      actor_blind_id: string | null;
      action_enum: string;
      target_id: string | null;
      policy_revision: number | null;
      occurred_at_ms: number;
    }>();

    const events = (res.results ?? []).map((r) => ({
      eventId: r.event_id,
      actorBlindId: r.actor_blind_id,
      actionEnum: r.action_enum,
      targetId: r.target_id,
      policyRevision: r.policy_revision,
      occurredAtMs: r.occurred_at_ms,
    }));
    const last = events.length === safeLimit ? events[events.length - 1] : null;
    return {
      events,
      nextBeforeMs: last ? last.occurredAtMs : null,
      nextBeforeEventId: last ? last.eventId : null,
    };
  } catch {
    return { events: [], nextBeforeMs: null, nextBeforeEventId: null };
  }
}

// ============================================================================
// Device Lookup & Device <-> Account Principal Binding (`B-01`)
// ============================================================================

export async function lookupEnrolledDevice(
  db: D1Database,
  deviceId: string,
): Promise<EnrolledDeviceRecord | null> {
  try {
    return await db
      .prepare(
        `SELECT device_id, family_id, public_key_spki_b64, status,
                last_flushed_at_ms, bound_account_blind_id
         FROM devices
         WHERE device_id = ?`,
      )
      .bind(deviceId)
      .first<EnrolledDeviceRecord>();
  } catch {
    return await db
      .prepare(
        `SELECT device_id, family_id, public_key_spki_b64, status, last_flushed_at_ms
         FROM devices
         WHERE device_id = ?`,
      )
      .bind(deviceId)
      .first<EnrolledDeviceRecord>();
  }
}

export async function getDeviceBoundAccounts(
  db: D1Database,
  deviceId: string,
  primaryBoundFromDevice?: string | null,
): Promise<string[]> {
  const boundSet = new Set<string>();
  if (primaryBoundFromDevice) {
    boundSet.add(primaryBoundFromDevice.toLowerCase());
  }
  try {
    const res = await db
      .prepare(
        `SELECT account_blind_id
         FROM device_bound_accounts
         WHERE device_id = ?`,
      )
      .bind(deviceId)
      .all<{ account_blind_id: string }>();
    for (const r of res.results ?? []) {
      boundSet.add(r.account_blind_id.toLowerCase());
    }
  } catch {
    // Pre-0003 fallback: primaryBoundFromDevice only
  }
  return Array.from(boundSet);
}

export async function bindDeviceToAccount(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    accountBlindId: string;
    nowMs: number;
    setPrimaryIfEmpty?: boolean;
  },
): Promise<void> {
  const blindId = params.accountBlindId.toLowerCase();
  try {
    if (params.setPrimaryIfEmpty !== false) {
      await db
        .prepare(
          `UPDATE devices
           SET bound_account_blind_id = COALESCE(bound_account_blind_id, ?)
           WHERE family_id = ? AND device_id = ?`,
        )
        .bind(blindId, params.familyId, params.deviceId)
        .run();
    }
    await db
      .prepare(
        `INSERT OR IGNORE INTO device_bound_accounts (
           device_id, family_id, account_blind_id, bound_at_ms
         ) VALUES (?, ?, ?, ?)`,
      )
      .bind(params.deviceId, params.familyId, blindId, params.nowMs)
      .run();
  } catch {
    // Gracefully skip on pre-0003 DBs
  }
}

export async function unbindDeviceFromAccount(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    accountBlindId: string;
  },
): Promise<void> {
  const blindId = params.accountBlindId.toLowerCase();
  try {
    await db
      .prepare(
        `DELETE FROM device_bound_accounts
         WHERE family_id = ? AND device_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.deviceId, blindId)
      .run();
    const remaining = await db
      .prepare(
        `SELECT account_blind_id FROM device_bound_accounts
         WHERE family_id = ? AND device_id = ?
         ORDER BY bound_at_ms ASC LIMIT 1`,
      )
      .bind(params.familyId, params.deviceId)
      .first<{ account_blind_id: string }>();
    await db
      .prepare(
        `UPDATE devices
         SET bound_account_blind_id = CASE
           WHEN bound_account_blind_id = ? THEN ?
           ELSE bound_account_blind_id
         END
         WHERE family_id = ? AND device_id = ?`,
      )
      .bind(
        blindId,
        remaining?.account_blind_id ?? null,
        params.familyId,
        params.deviceId,
      )
      .run();
  } catch {
    // Pre-0003 DB
  }
}

/**
 * Atomically consumes a one-time enrollment code via conditional UPDATE
 * (`meta.changes === 1`) and registers the device's Ed25519 SPKI public key,
 * binding `devices.bound_account_blind_id` when the code specifies a seat (`B-01`).
 */
export async function consumeEnrollmentCodeAndRegisterDevice(
  db: D1Database,
  req: AgentEnrollRequest,
  nowMs: number,
): Promise<
  | { ok: true; familyId: string; boundAccountBlindId: string | null }
  | { ok: false; status: 401 | 409; errorCode: string }
> {
  const codeSha256 = await sha256Hex(req.enrollmentCode.trim());

  let hasV3Cols = true;
  let codeRow: {
    code_sha256: string;
    family_id: string;
    expires_at_ms: number;
    consumed_at_ms: number | null;
    bound_account_blind_id?: string | null;
    revoked_at_ms?: number | null;
  } | null = null;

  try {
    codeRow = await db
      .prepare(
        `SELECT code_sha256, family_id, expires_at_ms, consumed_at_ms,
                bound_account_blind_id, revoked_at_ms
         FROM enrollment_codes
         WHERE code_sha256 = ?`,
      )
      .bind(codeSha256)
      .first();
  } catch {
    hasV3Cols = false;
    codeRow = await db
      .prepare(
        `SELECT code_sha256, family_id, expires_at_ms, consumed_at_ms
         FROM enrollment_codes
         WHERE code_sha256 = ?`,
      )
      .bind(codeSha256)
      .first();
  }

  if (!codeRow) {
    return { ok: false, status: 401, errorCode: "invalid_enrollment_code" };
  }
  if (codeRow.revoked_at_ms != null) {
    return { ok: false, status: 401, errorCode: "enrollment_code_revoked" };
  }
  if (codeRow.consumed_at_ms !== null) {
    return {
      ok: false,
      status: 409,
      errorCode: "enrollment_code_already_consumed",
    };
  }
  if (codeRow.expires_at_ms <= nowMs) {
    return { ok: false, status: 401, errorCode: "enrollment_code_expired" };
  }

  const normalizedDeviceId = req.deviceId.trim().toLowerCase();
  const boundAccountBlindId = codeRow.bound_account_blind_id
    ? codeRow.bound_account_blind_id.toLowerCase()
    : null;

  // Prevent cross-family `device_id` takeover BEFORE consuming the enrollment code
  const existingDevice = await db
    .prepare(`SELECT family_id, status FROM devices WHERE device_id = ?`)
    .bind(normalizedDeviceId)
    .first<{ family_id: string; status: string }>();
  if (existingDevice && existingDevice.family_id !== codeRow.family_id) {
    return { ok: false, status: 409, errorCode: "device_id_conflict" };
  }

  const claimRes = await db
    .prepare(
      hasV3Cols
        ? `UPDATE enrollment_codes
           SET consumed_at_ms = ?, consumed_by_device_id = ?
           WHERE code_sha256 = ?
             AND consumed_at_ms IS NULL
             AND revoked_at_ms IS NULL
             AND expires_at_ms > ?`
        : `UPDATE enrollment_codes
           SET consumed_at_ms = ?, consumed_by_device_id = ?
           WHERE code_sha256 = ?
             AND consumed_at_ms IS NULL
             AND expires_at_ms > ?`,
    )
    .bind(nowMs, normalizedDeviceId, codeSha256, nowMs)
    .run();

  const changes = claimRes.meta?.changes ?? 0;
  if (changes !== 1) {
    return {
      ok: false,
      status: 409,
      errorCode: "enrollment_code_already_consumed",
    };
  }

  if (hasV3Cols) {
    const upsertRes = await db
      .prepare(
        `INSERT INTO devices (
           device_id, family_id, public_key_spki_b64, e2ee_device_label,
           status, created_at_ms, last_flushed_at_ms, bound_account_blind_id
         ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           family_id = excluded.family_id,
           public_key_spki_b64 = excluded.public_key_spki_b64,
           e2ee_device_label = excluded.e2ee_device_label,
           status = 'active',
           last_flushed_at_ms = excluded.last_flushed_at_ms,
           bound_account_blind_id = excluded.bound_account_blind_id
         WHERE devices.family_id = excluded.family_id`,
      )
      .bind(
        normalizedDeviceId,
        codeRow.family_id,
        req.publicKeySpkiB64.trim(),
        req.e2eeDeviceLabel ?? null,
        nowMs,
        nowMs,
        boundAccountBlindId,
      )
      .run();

    if ((upsertRes.meta?.changes ?? 0) !== 1) {
      await db
        .prepare(
          `UPDATE enrollment_codes
           SET consumed_at_ms = NULL, consumed_by_device_id = NULL
           WHERE code_sha256 = ? AND consumed_by_device_id = ?`,
        )
        .bind(codeSha256, normalizedDeviceId)
        .run()
        .catch(() => {});
      return { ok: false, status: 409, errorCode: "device_id_conflict" };
    }

    if (boundAccountBlindId) {
      await db
        .prepare(
          `DELETE FROM device_bound_accounts
           WHERE family_id = ? AND device_id = ? AND account_blind_id != ?`,
        )
        .bind(codeRow.family_id, normalizedDeviceId, boundAccountBlindId)
        .run()
        .catch(() => {});
      await bindDeviceToAccount(db, {
        familyId: codeRow.family_id,
        deviceId: normalizedDeviceId,
        accountBlindId: boundAccountBlindId,
        nowMs,
      });
    } else {
      await db
        .prepare(
          `DELETE FROM device_bound_accounts
           WHERE family_id = ? AND device_id = ?`,
        )
        .bind(codeRow.family_id, normalizedDeviceId)
        .run()
        .catch(() => {});
    }
  } else {
    const upsertRes = await db
      .prepare(
        `INSERT INTO devices (
           device_id, family_id, public_key_spki_b64, e2ee_device_label,
           status, created_at_ms, last_flushed_at_ms
         ) VALUES (?, ?, ?, ?, 'active', ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
           family_id = excluded.family_id,
           public_key_spki_b64 = excluded.public_key_spki_b64,
           e2ee_device_label = excluded.e2ee_device_label,
           status = 'active',
           last_flushed_at_ms = excluded.last_flushed_at_ms
         WHERE devices.family_id = excluded.family_id`,
      )
      .bind(
        normalizedDeviceId,
        codeRow.family_id,
        req.publicKeySpkiB64.trim(),
        req.e2eeDeviceLabel ?? null,
        nowMs,
        nowMs,
      )
      .run();

    if ((upsertRes.meta?.changes ?? 0) !== 1) {
      await db
        .prepare(
          `UPDATE enrollment_codes
           SET consumed_at_ms = NULL, consumed_by_device_id = NULL
           WHERE code_sha256 = ? AND consumed_by_device_id = ?`,
        )
        .bind(codeSha256, normalizedDeviceId)
        .run()
        .catch(() => {});
      return { ok: false, status: 409, errorCode: "device_id_conflict" };
    }
  }

  return { ok: true, familyId: codeRow.family_id, boundAccountBlindId };
}

export async function issueOneTimeEnrollmentCodes(
  db: D1Database,
  familyId: string,
  nowMs: number,
  opts?: {
    ttlSeconds?: number;
    count?: number;
    boundAccountBlindId?: string | null;
  },
): Promise<
  Array<{
    enrollmentCode: string;
    codeHash: string;
    expiresAtMs: number;
    boundAccountBlindId: string | null;
  }>
> {
  const ttlSec = Math.min(
    ENROLL_CODE_MAX_TTL_SEC,
    Math.max(
      ENROLL_CODE_MIN_TTL_SEC,
      Math.floor(opts?.ttlSeconds ?? ENROLL_CODE_TTL_MS / 1000),
    ),
  );
  const count = Math.min(5, Math.max(1, Math.floor(opts?.count ?? 1)));
  const boundAccountBlindId = opts?.boundAccountBlindId
    ? opts.boundAccountBlindId.toLowerCase()
    : null;
  const expiresAtMs = nowMs + ttlSec * 1000;

  const issued: Array<{
    enrollmentCode: string;
    codeHash: string;
    expiresAtMs: number;
    boundAccountBlindId: string | null;
  }> = [];

  for (let i = 0; i < count; i++) {
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    const enrollmentCode = `agy-enroll-v1-${bytesToBase64Url(randomBytes)}`;
    const codeSha256 = await sha256Hex(enrollmentCode);

    try {
      await db
        .prepare(
          `INSERT INTO enrollment_codes (
             code_sha256, family_id, expires_at_ms, consumed_at_ms,
             consumed_by_device_id, created_at_ms, bound_account_blind_id, revoked_at_ms
           ) VALUES (?, ?, ?, NULL, NULL, ?, ?, NULL)`,
        )
        .bind(codeSha256, familyId, expiresAtMs, nowMs, boundAccountBlindId)
        .run();
    } catch {
      await db
        .prepare(
          `INSERT INTO enrollment_codes (
             code_sha256, family_id, expires_at_ms, consumed_at_ms,
             consumed_by_device_id, created_at_ms
           ) VALUES (?, ?, ?, NULL, NULL, ?)`,
        )
        .bind(codeSha256, familyId, expiresAtMs, nowMs)
        .run();
    }

    issued.push({
      enrollmentCode,
      codeHash: codeSha256,
      expiresAtMs,
      boundAccountBlindId,
    });
  }

  return issued;
}

export async function issueOneTimeEnrollmentCode(
  db: D1Database,
  familyId: string,
  nowMs: number,
): Promise<{ enrollmentCode: string; expiresAtMs: number }> {
  const [first] = await issueOneTimeEnrollmentCodes(db, familyId, nowMs);
  return {
    enrollmentCode: first!.enrollmentCode,
    expiresAtMs: first!.expiresAtMs,
  };
}

export async function listEnrollmentCodes(
  db: D1Database,
  familyId: string,
  nowMs: number,
) {
  let rows: Array<{
    code_sha256: string;
    expires_at_ms: number;
    consumed_at_ms: number | null;
    consumed_by_device_id: string | null;
    created_at_ms: number;
    bound_account_blind_id?: string | null;
    revoked_at_ms?: number | null;
  }> = [];

  try {
    const res = await db
      .prepare(
        `SELECT code_sha256, expires_at_ms, consumed_at_ms, consumed_by_device_id,
                created_at_ms, bound_account_blind_id, revoked_at_ms
         FROM enrollment_codes
         WHERE family_id = ?
         ORDER BY created_at_ms DESC
         LIMIT 50`,
      )
      .bind(familyId)
      .all<typeof rows[number]>();
    rows = res.results ?? [];
  } catch {
    const res = await db
      .prepare(
        `SELECT code_sha256, expires_at_ms, consumed_at_ms, consumed_by_device_id, created_at_ms
         FROM enrollment_codes
         WHERE family_id = ?
         ORDER BY created_at_ms DESC
         LIMIT 50`,
      )
      .bind(familyId)
      .all<typeof rows[number]>();
    rows = res.results ?? [];
  }

  return rows.map((r) => {
    let status: "active" | "consumed" | "revoked" | "expired" = "active";
    if (r.consumed_at_ms !== null) status = "consumed";
    else if (r.revoked_at_ms != null) status = "revoked";
    else if (r.expires_at_ms <= nowMs) status = "expired";

    return {
      codeHash: r.code_sha256,
      boundAccountBlindId: r.bound_account_blind_id ?? null,
      status,
      createdAtMs: r.created_at_ms,
      expiresAtMs: r.expires_at_ms,
      consumedAtMs: r.consumed_at_ms,
      consumedByDeviceId: r.consumed_by_device_id,
      revokedAtMs: r.revoked_at_ms ?? null,
    };
  });
}

export async function revokeEnrollmentCode(
  db: D1Database,
  familyId: string,
  codeHash: string,
  nowMs: number,
): Promise<{ ok: true } | { ok: false; status: 404 | 409; errorCode: string }> {
  try {
    const existing = await db
      .prepare(
        `SELECT code_sha256, consumed_at_ms, revoked_at_ms
         FROM enrollment_codes
         WHERE family_id = ? AND code_sha256 = ?`,
      )
      .bind(familyId, codeHash.toLowerCase())
      .first<{
        code_sha256: string;
        consumed_at_ms: number | null;
        revoked_at_ms: number | null;
      }>();
    if (!existing) {
      return { ok: false, status: 404, errorCode: "enrollment_code_not_found" };
    }
    if (existing.consumed_at_ms !== null) {
      return {
        ok: false,
        status: 409,
        errorCode: "enrollment_code_already_consumed",
      };
    }
    await db
      .prepare(
        `UPDATE enrollment_codes
         SET revoked_at_ms = ?
         WHERE family_id = ? AND code_sha256 = ? AND consumed_at_ms IS NULL`,
      )
      .bind(nowMs, familyId, codeHash.toLowerCase())
      .run();
    return { ok: true };
  } catch {
    // Pre-0003 fallback: hard delete unconsumed code
    const del = await db
      .prepare(
        `DELETE FROM enrollment_codes
         WHERE family_id = ? AND code_sha256 = ? AND consumed_at_ms IS NULL`,
      )
      .bind(familyId, codeHash.toLowerCase())
      .run();
    if ((del.meta?.changes ?? 0) === 0) {
      return { ok: false, status: 404, errorCode: "enrollment_code_not_found" };
    }
    return { ok: true };
  }
}

// ============================================================================
// Complete & Chunked Device Erasure (`B-19`, `B-26`)
// ============================================================================

export async function eraseDeviceFromD1(
  db: D1Database,
  familyId: string,
  deviceId: string,
  nowMs: number,
): Promise<{ deletedEvents: number }> {
  const deviceEventsRes = await db
    .prepare(
      `SELECT occurred_minute_ms, account_blind_id, bucket_id, total_tokens, cost_micro_usd, pricing_status
       FROM usage_events
       WHERE family_id = ? AND device_id = ?`,
    )
    .bind(familyId, deviceId)
    .all<{
      occurred_minute_ms: number;
      account_blind_id: string;
      bucket_id: string;
      total_tokens: number;
      cost_micro_usd: number;
      pricing_status: string;
    }>();

  const existingEvents = deviceEventsRes.results ?? [];
  const rollupSubtractions = new Map<
    string,
    {
      dayKey: string;
      accountBlindId: string;
      bucketId: string;
      steps: number;
      tokens: number;
      cost: number;
      prov: number;
    }
  >();

  for (const ev of existingEvents) {
    const dayKey = utcDayKeyFromMs(ev.occurred_minute_ms);
    const key = `${dayKey}|${ev.account_blind_id}|${ev.bucket_id}`;
    const cur = rollupSubtractions.get(key) ?? {
      dayKey,
      accountBlindId: ev.account_blind_id,
      bucketId: ev.bucket_id,
      steps: 0,
      tokens: 0,
      cost: 0,
      prov: 0,
    };
    cur.steps += 1;
    cur.tokens += ev.total_tokens;
    cur.cost += ev.cost_micro_usd;
    cur.prov += ev.pricing_status === "provisional_priced" ? 1 : 0;
    rollupSubtractions.set(key, cur);
  }

  const batchStmts: D1PreparedStatement[] = [];
  // Remove only this device's contribution, preserving other devices in the same hour.
  const hourlyEnabled = await db.prepare("SELECT 1 FROM usage_rollups_hourly LIMIT 1").first()
    .then(() => true, err => { if (!isMissingSchemaError(err)) throw err; return false; });
  if (hourlyEnabled)
  batchStmts.push(db.prepare(`UPDATE usage_rollups_hourly AS h SET
    steps_count=MAX(0,h.steps_count-x.steps), total_tokens=MAX(0,h.total_tokens-x.tokens),
    cost_micro_usd=MAX(0,h.cost_micro_usd-x.cost), updated_at_ms=?
    FROM (SELECT account_blind_id,bucket_id,(occurred_minute_ms/3600000)*3600000 AS hour,
      COUNT(*) AS steps,SUM(total_tokens) AS tokens,SUM(cost_micro_usd) AS cost
      FROM usage_events WHERE family_id=? AND device_id=? GROUP BY account_blind_id,bucket_id,hour) AS x
    WHERE h.family_id=? AND h.account_blind_id=x.account_blind_id AND h.bucket_id=x.bucket_id AND h.hour_ms=x.hour`)
    .bind(nowMs,familyId,deviceId,familyId));
  for (const sub of rollupSubtractions.values()) {
    batchStmts.push(
      db
        .prepare(
          `UPDATE usage_rollups_daily
           SET steps_count = MAX(0, steps_count - ?),
               total_tokens = MAX(0, total_tokens - ?),
               cost_micro_usd = MAX(0, cost_micro_usd - ?),
               provisional_count = MAX(0, provisional_count - ?),
               e2ee_model_breakdown = CASE
                 WHEN MAX(0, steps_count - ?) <= 0 THEN NULL
                 ELSE e2ee_model_breakdown
               END,
               updated_at_ms = ?
           WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = ?`,
        )
        .bind(
          sub.steps,
          sub.tokens,
          sub.cost,
          sub.prov,
          sub.steps,
          nowMs,
          familyId,
          sub.dayKey,
          sub.accountBlindId,
          sub.bucketId,
        ),
    );
    batchStmts.push(
      db
        .prepare(
          `DELETE FROM usage_rollups_daily
           WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = ?
             AND steps_count <= 0 AND total_tokens <= 0 AND cost_micro_usd <= 0`,
        )
        .bind(familyId, sub.dayKey, sub.accountBlindId, sub.bucketId),
    );
  }

  batchStmts.push(
    db
      .prepare(`DELETE FROM usage_events WHERE family_id = ? AND device_id = ?`)
      .bind(familyId, deviceId),
    db
      .prepare(
        `DELETE FROM enrollment_codes WHERE family_id = ? AND consumed_by_device_id = ?`,
      )
      .bind(familyId, deviceId),
    db
      .prepare(`DELETE FROM devices WHERE family_id = ? AND device_id = ?`)
      .bind(familyId, deviceId),
  );

  // Execute in safe chunks of 50 statements to stay well below D1 batch limits (`B-26`)
  const CHUNK_SIZE = 50;
  for (let i = 0; i < batchStmts.length; i += CHUNK_SIZE) {
    await db.batch(batchStmts.slice(i, i + CHUNK_SIZE));
  }

  // Complete cleanup across 0002 / 0003 extension tables (graceful on older schemas)
  await db
    .prepare(
      `DELETE FROM device_bound_accounts WHERE family_id = ? AND device_id = ?`,
    )
    .bind(familyId, deviceId)
    .run()
    .catch(() => {});

  await db
    .prepare(
      `DELETE FROM owner_sealed_model_usage_v2 WHERE family_id = ? AND device_id = ?`,
    )
    .bind(familyId, deviceId)
    .run()
    .catch(() => {});

  await db
    .prepare(
      `UPDATE family_member_identities
       SET last_device_id = NULL
       WHERE family_id = ? AND last_device_id = ?`,
    )
    .bind(familyId, deviceId)
    .run()
    .catch(() => {});

  return { deletedEvents: existingEvents.length };
}

// ============================================================================
// Low-Frequency D1 TTL Pruning (called from DO `alarm()` at most once per 24h)
// ============================================================================

export async function pruneExpiredD1Records(
  db: D1Database,
  familyId: string,
  nowMs: number,
): Promise<void> {
  const sessionCutoff = nowMs - 3_600_000;
  const codeCutoff = nowMs - 7 * 86_400_000;
  const refreshJobCutoff = nowMs - 7 * 86_400_000;
  const dropSnapshotCutoff = nowMs - 14 * 86_400_000;
  const hourlyCutoff = nowMs - 30 * 86_400_000;
  const soloSampleCutoff = nowMs - 30 * 86_400_000;
  const retentionCutoff = nowMs - INGESTED_RETENTION_MS;

  const pruneStatements: Array<[string, unknown[]]> = [
    [
      `DELETE FROM usage_events WHERE family_id = ? AND occurred_minute_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM enrollment_codes WHERE family_id = ? AND expires_at_ms < ?`,
      [familyId, codeCutoff],
    ],
    [
      `DELETE FROM web_member_sessions WHERE family_id = ? AND expires_at_ms < ?`,
      [familyId, sessionCutoff],
    ],
    [
      `DELETE FROM web_handoff_tokens WHERE family_id = ? AND expires_at_ms < ?`,
      [familyId, sessionCutoff],
    ],
    [
      `DELETE FROM admin_audit_events WHERE family_id = ? AND occurred_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM policy_violation_alerts WHERE family_id = ? AND occurred_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM usage_rollups_hourly WHERE family_id = ? AND hour_ms < ?`,
      [familyId, hourlyCutoff],
    ],
    [
      `DELETE FROM forensics_drop_snapshots WHERE family_id = ? AND detected_at_ms < ?`,
      [familyId, dropSnapshotCutoff],
    ],
    [
      `DELETE FROM forensics_solo_samples WHERE family_id = ? AND detected_at_ms < ?`,
      [familyId, soloSampleCutoff],
    ],
    [
      `DELETE FROM forensics_events WHERE family_id = ? AND occurred_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM device_refresh_jobs WHERE family_id = ? AND updated_at_ms < ?`,
      [familyId, refreshJobCutoff],
    ],
    [
      `DELETE FROM owner_sealed_model_usage WHERE family_id = ? AND updated_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM owner_sealed_model_usage_v2 WHERE family_id = ? AND updated_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM usage_bucket_high_water WHERE family_id = ? AND updated_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM session_watermarks WHERE family_id = ? AND last_seen_at_ms < ?`,
      [familyId, retentionCutoff],
    ],
    [
      `DELETE FROM quota_override_grants
       WHERE family_id = ?
         AND (
           (status IN ('approved', 'rejected') AND COALESCE(decided_at_ms, created_at_ms) < ?)
           OR window_reset_at_ms < ?
         )`,
      [familyId, retentionCutoff, retentionCutoff],
    ],
    [
      `DELETE FROM quota_grant_votes
       WHERE family_id = ?
         AND grant_id NOT IN (
           SELECT grant_id FROM quota_override_grants WHERE family_id = ?
         )`,
      [familyId, familyId],
    ],
  ];

  for (const [sql, binds] of pruneStatements) {
    await db
      .prepare(sql)
      .bind(...binds)
      .run()
      .catch(() => {});
  }
}

// ============================================================================
// Member Lifecycle: Last-Admin Guard, Patch, Soft-Remove, Owner Transfer (`B-15`, `B-16`, v0.5.0 Fair Admin)
// ============================================================================

/**
 * Counts other active admins in the family (`role = 'admin' AND status = 'active'`).
 * v0.5.0 Fair Admin Decoupling: intentionally does NOT require `access_policy = 'authorized'`,
 * allowing an admin (even the sole admin!) to set themselves to `restricted` (0% Antigravity
 * permission) while retaining full Web Dashboard administrative authority.
 */
export async function countOtherActiveAdmins(
  db: D1Database,
  familyId: string,
  excludeAccountBlindId: string,
  nowMs: number,
): Promise<number> {
  try {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM family_accounts
         WHERE family_id = ?
           AND account_blind_id != ?
           AND role = 'admin'
           AND status = 'active'
           AND (expires_at_ms IS NULL OR expires_at_ms > ?)`,
      )
      .bind(familyId, excludeAccountBlindId, nowMs)
      .first<{ cnt: number }>();
    return Number(row?.cnt ?? 0);
  } catch {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM family_accounts
         WHERE family_id = ?
           AND account_blind_id != ?
           AND role = 'admin'`,
      )
      .bind(familyId, excludeAccountBlindId)
      .first<{ cnt: number }>();
    return Number(row?.cnt ?? 0);
  }
}

/** Backward-compatible alias for `countOtherActiveAdmins` (decoupled from `access_policy` in v0.5.0). */
export const countOtherActiveAuthorizedAdmins = countOtherActiveAdmins;

export async function patchFamilyMember(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    accountBlindId: string;
    patch: {
      role?: "admin" | "member";
      accessPolicy?: "authorized" | "restricted";
      status?: MemberStatus;
      expiresAtMs?: number | null;
      e2eeProfileBlob?: string | null;
      webLoginEmailForHmacOnly?: string;
      clearWebLogin?: boolean;
      memberEcdhPublicJwk?: string | null;
    };
    nowMs: number;
  },
): Promise<
  | { ok: true; policyRevision: number }
  | { ok: false; status: 404 | 409; errorCode: string }
> {
  let existing: {
    account_blind_id: string;
    role: "admin" | "member";
    access_policy: "authorized" | "restricted";
    e2ee_profile_blob: string | null;
    status?: MemberStatus;
    expires_at_ms?: number | null;
    paused_at_ms?: number | null;
  } | null = null;

  let hasV3 = true;
  try {
    existing = await db
      .prepare(
        `SELECT account_blind_id, role, access_policy, e2ee_profile_blob,
                status, expires_at_ms, paused_at_ms
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .first();
  } catch {
    hasV3 = false;
    existing = await db
      .prepare(
        `SELECT account_blind_id, role, access_policy, e2ee_profile_blob
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .first();
  }

  if (!existing) {
    return { ok: false, status: 404, errorCode: "member_not_found" };
  }

  const nextRole = params.patch.role ?? existing.role;
  const nextAccessPolicy = params.patch.accessPolicy ?? existing.access_policy;
  const nextStatus: MemberStatus =
    params.patch.status ?? existing.status ?? "active";
  const nextExpiresAtMs =
    params.patch.expiresAtMs !== undefined
      ? params.patch.expiresAtMs
      : (existing.expires_at_ms ?? null);
  const nextPausedAtMs =
    nextStatus === "paused"
      ? (existing.paused_at_ms ?? params.nowMs)
      : null;

  // v0.5.0 Fair Admin Decoupling: last-admin guard checks ONLY `role='admin' AND status='active'`.
  // An active admin may switch themselves to `access_policy='restricted'` freely!
  const wasActiveAdmin =
    existing.role === "admin" &&
    (existing.status ?? "active") === "active";
  const willBeActiveAdmin =
    nextRole === "admin" &&
    nextStatus === "active" &&
    (nextExpiresAtMs === null || nextExpiresAtMs > params.nowMs);

  if (wasActiveAdmin && !willBeActiveAdmin) {
    const otherAdmins = await countOtherActiveAdmins(
      db,
      params.familyId,
      params.accountBlindId,
      params.nowMs,
    );
    if (otherAdmins < 1) {
      return {
        ok: false,
        status: 409,
        errorCode: "last_admin_cannot_be_demoted",
      };
    }
  }

  let updateLoginHash = false;
  let nextLoginHash: string | null = null;
  if (
    (nextAccessPolicy === "restricted" && nextRole !== "admin") ||
    nextStatus !== "active" ||
    params.patch.clearWebLogin
  ) {
    updateLoginHash = true;
    nextLoginHash = null;
  } else if (params.patch.webLoginEmailForHmacOnly) {
    updateLoginHash = true;
    nextLoginHash = await computeAccessLoginHashHex(
      pepper,
      params.patch.webLoginEmailForHmacOnly,
      params.familyId,
    );
  }

  const nextProfileBlob =
    params.patch.e2eeProfileBlob !== undefined
      ? params.patch.e2eeProfileBlob
      : existing.e2ee_profile_blob;

  const stmts: D1PreparedStatement[] = [];
  if (hasV3) {
    if (updateLoginHash) {
      stmts.push(
        db
          .prepare(
            `UPDATE family_accounts
             SET role = ?, access_policy = ?, status = ?, expires_at_ms = ?,
                 paused_at_ms = ?, access_login_hash = ?, e2ee_profile_blob = ?,
                 updated_at_ms = ?
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(
            nextRole,
            nextAccessPolicy,
            nextStatus,
            nextExpiresAtMs,
            nextPausedAtMs,
            nextLoginHash,
            nextProfileBlob,
            params.nowMs,
            params.familyId,
            params.accountBlindId,
          ),
      );
    } else {
      stmts.push(
        db
          .prepare(
            `UPDATE family_accounts
             SET role = ?, access_policy = ?, status = ?, expires_at_ms = ?,
                 paused_at_ms = ?, e2ee_profile_blob = ?, updated_at_ms = ?
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(
            nextRole,
            nextAccessPolicy,
            nextStatus,
            nextExpiresAtMs,
            nextPausedAtMs,
            nextProfileBlob,
            params.nowMs,
            params.familyId,
            params.accountBlindId,
          ),
      );
    }
  } else {
    if (updateLoginHash) {
      stmts.push(
        db
          .prepare(
            `UPDATE family_accounts
             SET role = ?, access_policy = ?, access_login_hash = ?,
                 e2ee_profile_blob = ?, updated_at_ms = ?
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(
            nextRole,
            nextAccessPolicy,
            nextLoginHash,
            nextProfileBlob,
            params.nowMs,
            params.familyId,
            params.accountBlindId,
          ),
      );
    } else {
      stmts.push(
        db
          .prepare(
            `UPDATE family_accounts
             SET role = ?, access_policy = ?, e2ee_profile_blob = ?, updated_at_ms = ?
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(
            nextRole,
            nextAccessPolicy,
            nextProfileBlob,
            params.nowMs,
            params.familyId,
            params.accountBlindId,
          ),
      );
    }
  }

  stmts.push(
    db
      .prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      )
      .bind(params.familyId),
  );

  await db.batch(stmts);

  // Restricted members & restricted admins ALWAYS have 0% Antigravity quota floor/burst
  if (nextAccessPolicy === "restricted") {
    await zeroMemberQuotaPoliciesForRestricted(
      db,
      params.familyId,
      params.accountBlindId,
      params.nowMs,
    );
  }

  // Revoke active Web sessions/handoffs and evict chat room memberships/key wraps
  // if paused, expired, or non-admin restricted.
  const isExpired = nextExpiresAtMs !== null && nextExpiresAtMs <= params.nowMs;
  if (
    nextStatus !== "active" ||
    isExpired ||
    (nextAccessPolicy === "restricted" && nextRole !== "admin")
  ) {
    await db
      .prepare(
        `DELETE FROM web_member_sessions WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});
    await db
      .prepare(
        `DELETE FROM web_handoff_tokens WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});

    let affectedRooms: string[] = [];
    try {
      const roomsRes = await db
        .prepare(
          `SELECT room_id FROM chat_room_members WHERE family_id = ? AND account_blind_id = ?`,
        )
        .bind(params.familyId, params.accountBlindId)
        .all<{ room_id: string }>();
      affectedRooms = (roomsRes.results ?? []).map((r) => r.room_id);
    } catch {
      affectedRooms = [];
    }
    await db
      .prepare(
        `DELETE FROM chat_room_members WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});
    await db
      .prepare(
        `DELETE FROM chat_room_key_wraps WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});
    for (const roomId of affectedRooms) {
      await db
        .prepare(
          `UPDATE chat_rooms SET key_version = key_version + 1 WHERE family_id = ? AND room_id = ?`,
        )
        .bind(params.familyId, roomId)
        .run()
        .catch(() => {});
    }
  }

  if (params.patch.memberEcdhPublicJwk !== undefined) {
    await setMemberEcdhPublicKey(db, {
      familyId: params.familyId,
      accountBlindId: params.accountBlindId,
      memberEcdhPublicJwk: params.patch.memberEcdhPublicJwk,
      nowMs: params.nowMs,
    });
  }

  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(params.familyId)
    .first<{ policy_revision: number }>();

  return { ok: true, policyRevision: revRow?.policy_revision ?? 1 };
}

export async function removeFamilyMember(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      policyRevision: number;
      revokedDeviceIds: string[];
      requiresEpochRotation: boolean;
    }
  | { ok: false; status: 404 | 409; errorCode: string }
> {
  const memberRow = await db
    .prepare(
      `SELECT account_blind_id, role, access_policy
       FROM family_accounts
       WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.accountBlindId)
    .first<{
      account_blind_id: string;
      role: "admin" | "member";
      access_policy: "authorized" | "restricted";
    }>();

  if (!memberRow) {
    return { ok: false, status: 404, errorCode: "member_not_found" };
  }

  // Last-admin guard (v0.5.0: guards any active admin, even if restricted)
  if (memberRow.role === "admin") {
    const otherAdmins = await countOtherActiveAdmins(
      db,
      params.familyId,
      params.accountBlindId,
      params.nowMs,
    );
    if (otherAdmins < 1) {
      return {
        ok: false,
        status: 409,
        errorCode: "last_admin_cannot_be_removed",
      };
    }
  }

  // Owner transfer guard
  try {
    const fam = await db
      .prepare(
        `SELECT owner_account_blind_id FROM families WHERE family_id = ?`,
      )
      .bind(params.familyId)
      .first<{ owner_account_blind_id: string | null }>();
    if (fam?.owner_account_blind_id === params.accountBlindId) {
      return {
        ok: false,
        status: 409,
        errorCode: "transfer_owner_before_removal",
      };
    }
  } catch {
    // Pre-0003 DB
  }

  // Find devices bound to this member (revoke devices exclusively bound to them; unbind shared PCs)
  const revokedDeviceIds: string[] = [];
  try {
    const boundDevs = await db
      .prepare(
        `SELECT DISTINCT device_id FROM (
           SELECT device_id FROM devices WHERE family_id = ? AND bound_account_blind_id = ?
           UNION
           SELECT device_id FROM device_bound_accounts WHERE family_id = ? AND account_blind_id = ?
         )`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        params.familyId,
        params.accountBlindId,
      )
      .all<{ device_id: string }>();

    for (const d of boundDevs.results ?? []) {
      const otherBindings = await db
        .prepare(
          `SELECT account_blind_id FROM device_bound_accounts
           WHERE family_id = ? AND device_id = ? AND account_blind_id != ?
           LIMIT 1`,
        )
        .bind(params.familyId, d.device_id, params.accountBlindId)
        .first<{ account_blind_id: string }>();

      if (otherBindings) {
        await unbindDeviceFromAccount(db, {
          familyId: params.familyId,
          deviceId: d.device_id,
          accountBlindId: params.accountBlindId,
        });
      } else {
        await db
          .prepare(
            `UPDATE devices SET status = 'revoked' WHERE family_id = ? AND device_id = ?`,
          )
          .bind(params.familyId, d.device_id)
          .run();
        await db
          .prepare(
            `DELETE FROM device_bound_accounts WHERE family_id = ? AND device_id = ?`,
          )
          .bind(params.familyId, d.device_id)
          .run();
        revokedDeviceIds.push(d.device_id);
      }
    }
  } catch {
    // Pre-0003 DB
  }

  // Find chat rooms member belonged to so we bump their key_version (`B-03`)
  let affectedRooms: string[] = [];
  let requiresEpochRotation = false;
  try {
    const roomsRes = await db
      .prepare(
        `SELECT m.room_id, r.is_default_family_room
         FROM chat_room_members m
         JOIN chat_rooms r ON r.family_id = m.family_id AND r.room_id = m.room_id
         WHERE m.family_id = ? AND m.account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .all<{ room_id: string; is_default_family_room: number }>();
    const rows = roomsRes.results ?? [];
    affectedRooms = rows.map((r) => r.room_id);
    if (rows.some((r) => r.is_default_family_room === 1)) {
      requiresEpochRotation = true;
    }
  } catch {
    affectedRooms = [];
  }
  if (!requiresEpochRotation && revokedDeviceIds.length > 0) {
    requiresEpochRotation = true;
  }

  // Core atomic removal freeing the 6-seat cap
  const coreStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `DELETE FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId),
    db
      .prepare(
        `DELETE FROM member_quota_policies WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId),
    db
      .prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      )
      .bind(params.familyId),
  ];
  await db.batch(coreStmts);

  // Withdraw requester's own pending grants
  try {
    await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = 'rejected', decided_at_ms = ?, withdrawn_at_ms = ?
         WHERE family_id = ? AND account_blind_id = ? AND status = 'pending'`,
      )
      .bind(params.nowMs, params.nowMs, params.familyId, params.accountBlindId)
      .run();
  } catch {
    await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = 'rejected', decided_at_ms = ?
         WHERE family_id = ? AND account_blind_id = ? AND status = 'pending'`,
      )
      .bind(params.nowMs, params.familyId, params.accountBlindId)
      .run();
  }

  // Cleanup 0002 / 0003 member state
  const cleanupTables: Array<[string, unknown[]]> = [
    [
      `DELETE FROM web_member_sessions WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM web_handoff_tokens WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM pin_lockouts WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM family_member_identities WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM chat_room_members WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM chat_room_key_wraps WHERE family_id = ? AND account_blind_id = ?`,
      [params.familyId, params.accountBlindId],
    ],
    [
      `DELETE FROM quota_grant_votes
       WHERE family_id = ? AND voter_account_blind_id = ?
         AND grant_id IN (
           SELECT grant_id FROM quota_override_grants
           WHERE family_id = ? AND status = 'pending'
         )`,
      [params.familyId, params.accountBlindId, params.familyId],
    ],
    [
      `UPDATE quota_grant_meta SET
        approve_count=(SELECT COUNT(*) FROM quota_grant_votes v WHERE v.grant_id=quota_grant_meta.grant_id AND vote='approve'),
        reject_count=(SELECT COUNT(*) FROM quota_grant_votes v WHERE v.grant_id=quota_grant_meta.grant_id AND vote='reject')
       WHERE family_id=? AND grant_id IN (SELECT grant_id FROM quota_override_grants WHERE family_id=? AND status='pending')`,
      [params.familyId, params.familyId],
    ],
  ];
  for (const [sql, binds] of cleanupTables) {
    await db
      .prepare(sql)
      .bind(...binds)
      .run()
      .catch(() => {});
  }

  for (const roomId of affectedRooms) {
    await db
      .prepare(
        `UPDATE chat_rooms SET key_version = key_version + 1 WHERE family_id = ? AND room_id = ?`,
      )
      .bind(params.familyId, roomId)
      .run()
      .catch(() => {});
  }

  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(params.familyId)
    .first<{ policy_revision: number }>();

  return {
    ok: true,
    policyRevision: revRow?.policy_revision ?? 1,
    revokedDeviceIds,
    requiresEpochRotation,
  };
}

export async function transferFamilyOwner(
  db: D1Database,
  params: {
    familyId: string;
    targetAccountBlindId: string;
    nowMs: number;
  },
): Promise<
  | { ok: true; policyRevision: number }
  | { ok: false; status: 400 | 404; errorCode: string }
> {
  let target: {
    account_blind_id: string;
    access_policy: "authorized" | "restricted";
    status?: MemberStatus;
    expires_at_ms?: number | null;
  } | null = null;
  try {
    target = await db
      .prepare(
        `SELECT account_blind_id, access_policy, status, expires_at_ms
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.targetAccountBlindId)
      .first();
  } catch {
    target = await db
      .prepare(
        `SELECT account_blind_id, access_policy
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.targetAccountBlindId)
      .first();
  }

  if (!target) {
    return { ok: false, status: 404, errorCode: "member_not_found" };
  }
  const isActive =
    (target.status ?? "active") === "active" &&
    (target.expires_at_ms == null || target.expires_at_ms > params.nowMs);
  if (!isActive) {
    return { ok: false, status: 400, errorCode: "target_must_be_active_authorized" };
  }

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE family_accounts
         SET role = 'admin', updated_at_ms = ?
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.nowMs, params.familyId, params.targetAccountBlindId),
  ];

  try {
    await db.batch([
      ...stmts,
      db
        .prepare(
          `UPDATE families
           SET owner_account_blind_id = ?, policy_revision = policy_revision + 1
           WHERE family_id = ?`,
        )
        .bind(params.targetAccountBlindId, params.familyId),
    ]);
  } catch {
    await db.batch([
      ...stmts,
      db
        .prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        )
        .bind(params.familyId),
    ]);
  }

  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(params.familyId)
    .first<{ policy_revision: number }>();

  return { ok: true, policyRevision: revRow?.policy_revision ?? 1 };
}

export async function revokeWebSessionByToken(
  db: D1Database,
  pepper: string,
  familyId: string,
  rawSessionToken: string,
): Promise<boolean> {
  if (!rawSessionToken.trim()) return false;
  const sessionHash = await computeWebSessionHashHex(pepper, rawSessionToken);
  try {
    const res = await db
      .prepare(
        `DELETE FROM web_member_sessions WHERE family_id = ? AND session_hash = ?`,
      )
      .bind(familyId, sessionHash)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function revokeFamilySessions(
  db: D1Database,
  familyId: string,
  accountBlindId?: string | null,
): Promise<number> {
  const scope = accountBlindId ? "family_id = ? AND account_blind_id = ?" : "family_id = ?";
  const args = accountBlindId ? [familyId, accountBlindId] : [familyId];
  const results = await db.batch([
    db.prepare("DELETE FROM web_member_sessions WHERE " + scope).bind(...args),
    db.prepare("DELETE FROM web_handoff_tokens WHERE consumed_at_ms IS NULL AND " + scope).bind(...args),
  ]);
  return results.reduce((sum, item) => sum + item.meta.changes, 0);
}

// ============================================================================
// Dashboard Read Queries — 100% Pre-Aggregated Rollup Reads (<1,000 rows_read)
// ============================================================================

/**
 * Normalizes dual-window twin bucket IDs (`gemini-5h` + `gemini-weekly`, `3p-5h` + `3p-weekly`)
 * into a single model-pool group key so aggregate totals NEVER double-count the same steps
 * across 5-hour and weekly rollups while keeping single-bucket datasets 100% intact.
 */
export function rollupPoolGroupKey(bucketId: string): string {
  return bucketId.toLowerCase().replace(/-(?:5h|weekly|7d)$/i, "") || bucketId.toLowerCase();
}

export function dedupeRollupWindowTwins<
  T extends {
    readonly bucketId: string;
    readonly stepsCount: number;
    readonly totalTokens: number;
    readonly costMicroUsd: number;
    readonly provisionalCount?: number;
  },
>(
  rows: readonly T[],
  scopeKey: (row: T) => string,
): Array<{
  scope: string;
  poolGroup: string;
  stepsCount: number;
  totalTokens: number;
  costMicroUsd: number;
  provisionalCount: number;
}> {
  const byTwin = new Map<
    string,
    {
      scope: string;
      poolGroup: string;
      stepsCount: number;
      totalTokens: number;
      costMicroUsd: number;
      provisionalCount: number;
    }
  >();
  for (const row of rows) {
    const scope = scopeKey(row);
    const poolGroup = rollupPoolGroupKey(row.bucketId);
    const key = `${scope}|${poolGroup}`;
    const prev = byTwin.get(key);
    const steps = Math.max(0, Number(row.stepsCount) || 0);
    const tokens = Math.max(0, Number(row.totalTokens) || 0);
    const cost = Math.max(0, Number(row.costMicroUsd) || 0);
    const prov = Math.max(0, Number(row.provisionalCount) || 0);
    if (!prev) {
      byTwin.set(key, {
        scope,
        poolGroup,
        stepsCount: steps,
        totalTokens: tokens,
        costMicroUsd: cost,
        provisionalCount: prov,
      });
    } else {
      prev.stepsCount = Math.max(prev.stepsCount, steps);
      prev.totalTokens = Math.max(prev.totalTokens, tokens);
      prev.costMicroUsd = Math.max(prev.costMicroUsd, cost);
      prev.provisionalCount = Math.max(prev.provisionalCount, prov);
    }
  }
  return Array.from(byTwin.values());
}

export async function queryDashboardSummary(
  db: D1Database,
  familyId: string,
  nowMs: number,
) {
  const todayKey = utcDayKeyFromMs(nowMs);

  const fetchFamily = async (): Promise<FamilyRow | null> => {
    try {
      return await db
        .prepare(
          `SELECT family_id, privacy_mode, policy_revision, created_at_ms,
                  owner_account_blind_id, voting_quorum_mode, voting_ttl_minutes,
                  price_catalog_version, e2ee_ledger_blob, e2ee_covenant_blob,
                  e2ee_family_name_blob, expected_client_hashes_json
           FROM families
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .first<FamilyRow>();
    } catch {
      try {
        return await db
          .prepare(
            `SELECT family_id, privacy_mode, policy_revision, created_at_ms,
                    owner_account_blind_id, voting_quorum_mode, voting_ttl_minutes,
                    price_catalog_version, e2ee_ledger_blob, e2ee_covenant_blob,
                    e2ee_family_name_blob
             FROM families
             WHERE family_id = ?`,
          )
          .bind(familyId)
          .first<FamilyRow>();
      } catch {
        return await db
          .prepare(
            `SELECT family_id, privacy_mode, policy_revision, created_at_ms
             FROM families
             WHERE family_id = ?`,
          )
          .bind(familyId)
          .first<FamilyRow>();
      }
    }
  };

  const [family, todayRollupsRes, calibrationsRes, pendingGrantsRes, recentViolations] =
    await Promise.all([
      fetchFamily(),
      db
        .prepare(
          `SELECT day_key, account_blind_id, bucket_id, steps_count, total_tokens,
                  cost_micro_usd, provisional_count, e2ee_model_breakdown, updated_at_ms
           FROM usage_rollups_daily
           WHERE family_id = ? AND day_key = ?`,
        )
        .bind(familyId, todayKey)
        .all<DailyRollupRow>(),
      (async () => {
        try {
          return await db
            .prepare(
              `SELECT family_id, bucket_id, median_full_pool_micro_usd, sample_count,
                      unattributed_drift_streak, manual_override, prior_cycle_usd_per_pct,
                      calibration_mode, last_verified_through_at_ms, price_catalog_version,
                      updated_at_ms
               FROM pool_calibrations
               WHERE family_id = ?`,
            )
            .bind(familyId)
            .all<PoolCalibrationRow>();
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
          try {
            return await db
              .prepare(
                `SELECT family_id, bucket_id, median_full_pool_micro_usd, sample_count,
                        unattributed_drift_streak, manual_override, updated_at_ms
                 FROM pool_calibrations
                 WHERE family_id = ?`,
              )
              .bind(familyId)
              .all<PoolCalibrationRow>();
          } catch (err2) {
            if (!isMissingSchemaError(err2)) throw err2;
            return await db
              .prepare(
                `SELECT family_id, bucket_id, median_full_pool_micro_usd, sample_count,
                        unattributed_drift_streak, updated_at_ms
                 FROM pool_calibrations
                 WHERE family_id = ?`,
              )
              .bind(familyId)
              .all<PoolCalibrationRow>();
          }
        }
      })(),
      db
        .prepare(
          `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
                  extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
           FROM quota_override_grants
           WHERE family_id = ? AND status = 'pending'
           ORDER BY created_at_ms DESC
           LIMIT 25`,
        )
        .bind(familyId)
        .all<QuotaOverrideGrantRow>(),
      listPolicyViolationAlerts(db, { familyId, limit: 30 }),
    ]);

  const todayRows = todayRollupsRes.results ?? [];
  const todayByBucket = new Map<
    string,
    {
      bucketId: string;
      stepsCount: number;
      totalTokens: number;
      costMicroUsd: number;
      provisionalCount: number;
    }
  >();

  let todayTotalSteps = 0;
  let todayTotalTokens = 0;
  let todayTotalCostMicroUsd = 0;

  for (const row of todayRows) {
    const b = todayByBucket.get(row.bucket_id) ?? {
      bucketId: row.bucket_id,
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
      provisionalCount: 0,
    };
    b.stepsCount += row.steps_count;
    b.totalTokens += row.total_tokens;
    b.costMicroUsd += row.cost_micro_usd;
    b.provisionalCount += row.provisional_count;
    todayByBucket.set(row.bucket_id, b);
  }
  for (const dedup of dedupeRollupWindowTwins(
    todayRows.map((r) => ({
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
      provisionalCount: r.provisional_count,
    })),
    (r) => r.accountBlindId,
  )) {
    todayTotalSteps += dedup.stepsCount;
    todayTotalTokens += dedup.totalTokens;
    todayTotalCostMicroUsd += dedup.costMicroUsd;
  }

  const calByBucket = new Map<string, PoolCalibrationRow>();
  for (const c of calibrationsRes.results ?? []) {
    calByBucket.set(c.bucket_id, c);
  }
  const orderedCalBuckets = Array.from(
    new Set<string>([...CANONICAL_QUOTA_BUCKETS, ...calByBucket.keys()]),
  );
  const calibrations = orderedCalBuckets.map((bucketId) => {
    const c = calByBucket.get(bucketId);
    const defMicroUsd = defaultFullPoolMicroUsd(bucketId);
    const manualOverride = (c?.manual_override ?? 0) === 1;
    const sampleCount = c?.sample_count ?? 0;
    const calibrationMode: CalibrationMode =
      c?.calibration_mode ??
      (manualOverride
        ? "manual_override"
        : sampleCount >= 4
          ? "solo_verified"
          : "provisional_default");
    const calibrated =
      manualOverride ||
      calibrationMode === "solo_verified" ||
      calibrationMode === "full_coverage_verified" ||
      calibrationMode === "prior_cycle_baseline" ||
      sampleCount >= 4;
    const medianFullPoolMicroUsd =
      c && c.median_full_pool_micro_usd > 0
        ? c.median_full_pool_micro_usd
        : defMicroUsd;
    return {
      bucketId,
      medianFullPoolMicroUsd,
      defaultFullPoolMicroUsd: defMicroUsd,
      sampleCount,
      calibrated,
      manualOverride,
      calibrationMode,
      priorCycleUsdPerPct: c?.prior_cycle_usd_per_pct ?? null,
      lastVerifiedThroughAtMs: c?.last_verified_through_at_ms ?? 0,
      priceCatalogVersion: c?.price_catalog_version ?? 0,
      unattributedDriftStreak: c?.unattributed_drift_streak ?? 0,
      unattributedDriftAlert: (c?.unattributed_drift_streak ?? 0) >= 2,
      updatedAtMs: c?.updated_at_ms ?? 0,
    };
  });

  const policySyncReceipt = family
    ? await queryPolicySyncReceipt(db, familyId, family.policy_revision)
    : null;

  return {
    family: family
      ? {
          familyId: family.family_id,
          privacyMode: family.privacy_mode,
          policyRevision: family.policy_revision,
          createdAtMs: family.created_at_ms,
          ownerAccountBlindId: family.owner_account_blind_id ?? null,
          votingQuorumMode: family.voting_quorum_mode ?? "all",
          votingTtlMinutes: family.voting_ttl_minutes ?? 30,
          priceCatalogVersion: family.price_catalog_version ?? 1,
          hasE2eeLedger: Boolean(family.e2ee_ledger_blob),
          hasE2eeCovenant: Boolean(family.e2ee_covenant_blob),
          e2eeFamilyNameBlob: family.e2ee_family_name_blob ?? null,
          expectedClientHashesCount: parseExpectedClientHashesJson(
            family.expected_client_hashes_json,
          ).length,
        }
      : null,
    expectedClientHashes: parseExpectedClientHashesJson(
      family?.expected_client_hashes_json,
    ),
    todayKey,
    ...(policySyncReceipt ? { policySyncReceipt } : {}),
    todayTotals: {
      stepsCount: todayTotalSteps,
      totalTokens: todayTotalTokens,
      costMicroUsd: todayTotalCostMicroUsd,
      buckets: Array.from(todayByBucket.values()),
    },
    calibrations,
    pendingGrants: (pendingGrantsRes.results ?? []).map((g) => ({
      grantId: g.grant_id,
      accountBlindId: g.account_blind_id,
      requesterAccountBlindId: g.account_blind_id,
      bucketId: g.bucket_id,
      windowResetAtMs: g.window_reset_at_ms,
      extraPpm: g.extra_ppm,
      status: g.status,
      e2eeReasonBlob: g.e2ee_reason_blob,
      createdAtMs: g.created_at_ms,
    })),
    recentViolations,
  };
}

/**
 * 30-day trends & member rankings — reads 100% from `usage_rollups_daily`.
 * NEVER scans `usage_events`!
 */
export async function queryDashboardTrends30d(
  db: D1Database,
  familyId: string,
  nowMs: number,
  days = 30,
) {
  const clampedDays = Math.min(90, Math.max(1, Math.floor(days)));
  const sinceDayKey = utcDayKeyDaysAgo(nowMs, clampedDays - 1);

  const rollupsRes = await db
    .prepare(
      `SELECT day_key, account_blind_id, bucket_id, steps_count, total_tokens,
              cost_micro_usd, provisional_count, e2ee_model_breakdown, updated_at_ms
       FROM usage_rollups_daily
       WHERE family_id = ? AND day_key >= ?
       ORDER BY day_key ASC`,
    )
    .bind(familyId, sinceDayKey)
    .all<DailyRollupRow>();

  const rows = rollupsRes.results ?? [];

  const dailyByKey = new Map<
    string,
    {
      dayKey: string;
      stepsCount: number;
      totalTokens: number;
      costMicroUsd: number;
      provisionalCount: number;
      byBucket: Record<
        string,
        { stepsCount: number; totalTokens: number; costMicroUsd: number }
      >;
    }
  >();

  const memberTotals = new Map<
    string,
    {
      accountBlindId: string;
      stepsCount: number;
      totalTokens: number;
      costMicroUsd: number;
      provisionalCount: number;
    }
  >();

  const rollupRows = rows.map((r) => {
    const dayEntry = dailyByKey.get(r.day_key) ?? {
      dayKey: r.day_key,
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
      provisionalCount: 0,
      byBucket: {},
    };
    const b = dayEntry.byBucket[r.bucket_id] ?? {
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
    };
    b.stepsCount += r.steps_count;
    b.totalTokens += r.total_tokens;
    b.costMicroUsd += r.cost_micro_usd;
    dayEntry.byBucket[r.bucket_id] = b;
    dailyByKey.set(r.day_key, dayEntry);

    return {
      dayKey: r.day_key,
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
      provisionalCount: r.provisional_count,
      e2eeModelBreakdown: r.e2ee_model_breakdown,
    };
  });

  // Deduplicate dual-window (`*-5h` & `*-weekly`) twins per (dayKey, accountBlindId, poolGroup)
  // so 7d/30d totals, peaks, daily averages, and member rankings reflect 1x real consumption.
  for (const dedup of dedupeRollupWindowTwins(
    rows.map((r) => ({
      dayKey: r.day_key,
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
      provisionalCount: r.provisional_count,
    })),
    (r) => `${r.dayKey}|${r.accountBlindId}`,
  )) {
    const sepIdx = dedup.scope.indexOf("|");
    const dayKey = sepIdx >= 0 ? dedup.scope.slice(0, sepIdx) : dedup.scope;
    const accountBlindId = sepIdx >= 0 ? dedup.scope.slice(sepIdx + 1) : "";
    const dayEntry = dailyByKey.get(dayKey);
    if (dayEntry) {
      dayEntry.stepsCount += dedup.stepsCount;
      dayEntry.totalTokens += dedup.totalTokens;
      dayEntry.costMicroUsd += dedup.costMicroUsd;
      dayEntry.provisionalCount += dedup.provisionalCount;
    }
    if (accountBlindId) {
      const mEntry = memberTotals.get(accountBlindId) ?? {
        accountBlindId,
        stepsCount: 0,
        totalTokens: 0,
        costMicroUsd: 0,
        provisionalCount: 0,
      };
      mEntry.stepsCount += dedup.stepsCount;
      mEntry.totalTokens += dedup.totalTokens;
      mEntry.costMicroUsd += dedup.costMicroUsd;
      mEntry.provisionalCount += dedup.provisionalCount;
      memberTotals.set(accountBlindId, mEntry);
    }
  }

  const memberRankings = Array.from(memberTotals.values()).sort(
    (a, b) => b.costMicroUsd - a.costMicroUsd,
  );

  return {
    sinceDayKey,
    days: clampedDays,
    dailySeries: Array.from(dailyByKey.values()),
    memberRankings,
    rollups: rollupRows,
  };
}

/**
 * Members, devices, 6-choose-N policies, and current-day rollup snapshot.
 * NEVER touches `usage_events`!
 */
export async function queryDashboardMembers(
  db: D1Database,
  familyId: string,
  nowMs: number,
) {
  const todayKey = utcDayKeyFromMs(nowMs);

  const fetchAccounts = async () => {
    try {
      return await db
        .prepare(
          `SELECT account_blind_id, role, access_policy, status, expires_at_ms, paused_at_ms,
                  CASE WHEN access_login_hash IS NOT NULL THEN 1 ELSE 0 END AS has_web_login,
                  e2ee_profile_blob, updated_at_ms
           FROM family_accounts
           WHERE family_id = ?
           ORDER BY role ASC, account_blind_id ASC`,
        )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          role: "admin" | "member";
          access_policy: "authorized" | "restricted";
          status?: MemberStatus;
          expires_at_ms?: number | null;
          paused_at_ms?: number | null;
          has_web_login: number;
          e2ee_profile_blob: string | null;
          updated_at_ms: number;
        }>();
    } catch {
      return await db
        .prepare(
          `SELECT account_blind_id, role, access_policy,
                  CASE WHEN access_login_hash IS NOT NULL THEN 1 ELSE 0 END AS has_web_login,
                  e2ee_profile_blob, updated_at_ms
           FROM family_accounts
           WHERE family_id = ?
           ORDER BY role ASC, account_blind_id ASC`,
        )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          role: "admin" | "member";
          access_policy: "authorized" | "restricted";
          status?: MemberStatus;
          expires_at_ms?: number | null;
          paused_at_ms?: number | null;
          has_web_login: number;
          e2ee_profile_blob: string | null;
          updated_at_ms: number;
        }>();
    }
  };

  const fetchDevices = async () => {
    type DevRow = {
      device_id: string;
      e2ee_device_label: string | null;
      status: "active" | "revoked";
      created_at_ms: number;
      last_flushed_at_ms: number;
      bound_account_blind_id?: string | null;
      integrity_status?: IntegrityStatus;
      client_version?: string | null;
      last_manifest_hash?: string | null;
      last_hook_seq?: number;
      last_integrity_at_ms?: number | null;
      usage_through_at_ms?: number;
      synced_policy_revision?: number;
      retired_at_ms?: number | null;
    };
    try {
      return await db
        .prepare(
          `SELECT device_id, e2ee_device_label, status, created_at_ms,
                  last_flushed_at_ms, bound_account_blind_id,
                  integrity_status, client_version, last_manifest_hash,
                  last_hook_seq, last_integrity_at_ms,
                  usage_through_at_ms, synced_policy_revision, retired_at_ms
           FROM devices
           WHERE family_id = ?
           ORDER BY created_at_ms DESC`,
        )
        .bind(familyId)
        .all<DevRow>();
    } catch {
      try {
        return await db
          .prepare(
            `SELECT device_id, e2ee_device_label, status, created_at_ms,
                    last_flushed_at_ms, bound_account_blind_id,
                    integrity_status, client_version, last_manifest_hash,
                    last_hook_seq, last_integrity_at_ms
             FROM devices
             WHERE family_id = ?
             ORDER BY created_at_ms DESC`,
          )
          .bind(familyId)
          .all<DevRow>();
      } catch {
        try {
          return await db
            .prepare(
              `SELECT device_id, e2ee_device_label, status, created_at_ms,
                      last_flushed_at_ms, bound_account_blind_id
               FROM devices
               WHERE family_id = ?
               ORDER BY created_at_ms DESC`,
            )
            .bind(familyId)
            .all<DevRow>();
        } catch {
          return await db
            .prepare(
              `SELECT device_id, e2ee_device_label, status, created_at_ms, last_flushed_at_ms
               FROM devices
               WHERE family_id = ?
               ORDER BY created_at_ms DESC`,
            )
            .bind(familyId)
            .all<DevRow>();
        }
      }
    }
  };

  const fetchIdentities = async () => {
    type IdentRow = {
      account_blind_id: string;
      has_pin: number;
      plugin_installed: number;
      last_device_id?: string | null;
      last_seen_window_ms: number | null;
      active_status: "installed_active" | "installed_idle" | "not_installed";
      member_ecdh_public_jwk?: string | null;
      updated_at_ms: number;
    };
    try {
      return await db
        .prepare(
          `SELECT account_blind_id,
                  CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pin,
                  plugin_installed, last_device_id, last_seen_window_ms, active_status,
                  member_ecdh_public_jwk, updated_at_ms
           FROM family_member_identities
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<IdentRow>();
    } catch {
      return await db
        .prepare(
          `SELECT account_blind_id,
                  CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pin,
                  plugin_installed, last_device_id, last_seen_window_ms, active_status, updated_at_ms
           FROM family_member_identities
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<IdentRow>()
        .catch(() => ({ results: [] }));
    }
  };

  const [
    accountsRes,
    devicesRes,
    policiesRes,
    todayRollupsRes,
    identitiesRes,
    deviceBindingsRes,
  ] = await Promise.all([
    fetchAccounts(),
    fetchDevices(),
    (async () => {
      try {
        return await db
          .prepare(
            `SELECT family_id, account_blind_id, bucket_id, allocated_ppm, allocation_mode,
                    burst_max_ppm, elastic_freeze_floor_ppm, tail_burst_max_ppm,
                    tail_pool_floor_ppm, tail_window_minutes,
                    pending_allocated_ppm, pending_burst_max_ppm,
                    pending_allocation_mode, pending_effective_after_reset_ms,
                    hard_block_enabled, updated_at_ms
             FROM member_quota_policies
             WHERE family_id = ?`,
          )
          .bind(familyId)
          .all<MemberPolicyRow>();
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        try {
          return await db
            .prepare(
              `SELECT family_id, account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                      elastic_freeze_floor_ppm, tail_burst_max_ppm, tail_pool_floor_ppm,
                      tail_window_minutes, hard_block_enabled, updated_at_ms
               FROM member_quota_policies
               WHERE family_id = ?`,
            )
            .bind(familyId)
            .all<MemberPolicyRow>();
        } catch (err2) {
          if (!isMissingSchemaError(err2)) throw err2;
          return await db
            .prepare(
              `SELECT family_id, account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                      elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
               FROM member_quota_policies
               WHERE family_id = ?`,
            )
            .bind(familyId)
            .all<MemberPolicyRow>();
        }
      }
    })(),
    db
      .prepare(
        `SELECT day_key, account_blind_id, bucket_id, steps_count, total_tokens,
                cost_micro_usd, provisional_count, e2ee_model_breakdown, updated_at_ms
         FROM usage_rollups_daily
         WHERE family_id = ? AND day_key = ?`,
      )
      .bind(familyId, todayKey)
      .all<DailyRollupRow>(),
    fetchIdentities(),
    db
      .prepare(
        `SELECT device_id, account_blind_id FROM device_bound_accounts WHERE family_id = ?`,
      )
      .bind(familyId)
      .all<{ device_id: string; account_blind_id: string }>()
      .catch(() => ({ results: [] })),
  ]);

  const policiesByMember = new Map<
    string,
    Array<{
      bucketId: string;
      allocatedPpm: number;
      allocationMode: SeatAllocationMode;
      burstMaxPpm: number;
      elasticFreezeFloorPpm: number;
      tailBurstMaxPpm: number;
      tailPoolFloorPpm: number;
      tailWindowMinutes: number;
      pendingAllocatedPpm: number | null;
      pendingEffectiveAfterResetMs: number | null;
      hardBlockEnabled: boolean;
      updatedAtMs: number;
    }>
  >();

  for (const p of policiesRes.results ?? []) {
    const list = policiesByMember.get(p.account_blind_id) ?? [];
    const tailFields = resolvePolicyTailFields(p);
    list.push({
      bucketId: p.bucket_id,
      allocatedPpm: p.allocated_ppm,
      allocationMode:
        p.allocated_ppm <= 0 && p.burst_max_ppm <= 0
          ? "excluded"
          : (p.allocation_mode ?? (p.allocated_ppm <= 0 ? "excluded" : "auto")),
      burstMaxPpm: p.burst_max_ppm,
      elasticFreezeFloorPpm: p.elastic_freeze_floor_ppm,
      ...tailFields,
      pendingAllocatedPpm: p.pending_allocated_ppm ?? null,
      pendingEffectiveAfterResetMs: p.pending_effective_after_reset_ms ?? null,
      hardBlockEnabled: p.hard_block_enabled === 1,
      updatedAtMs: p.updated_at_ms,
    });
    policiesByMember.set(p.account_blind_id, list);
  }

  const todayUsageByMember = new Map<
    string,
    { stepsCount: number; totalTokens: number; costMicroUsd: number }
  >();
  for (const dedup of dedupeRollupWindowTwins(
    (todayRollupsRes.results ?? []).map((r) => ({
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
    })),
    (r) => r.accountBlindId,
  )) {
    const cur = todayUsageByMember.get(dedup.scope) ?? {
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
    };
    cur.stepsCount += dedup.stepsCount;
    cur.totalTokens += dedup.totalTokens;
    cur.costMicroUsd += dedup.costMicroUsd;
    todayUsageByMember.set(dedup.scope, cur);
  }

  const identityByMember = new Map<
    string,
    {
      hasPin: boolean;
      pluginInstalled: boolean;
      lastDeviceId: string | null;
      lastSeenMs: number | null;
      activeStatus: PluginInstallLiveStatus;
      memberEcdhPublicJwk: string | null;
    }
  >();
  for (const idRow of identitiesRes.results ?? []) {
    const installed = idRow.plugin_installed === 1;
    // Fix B-27: use `last_seen_window_ms` (not `updated_at_ms`) so PIN edits don't falsely mark idle seats active!
    const lastSeenMs = installed ? (idRow.last_seen_window_ms ?? null) : null;
    const activeStatus = classifyMemberLiveActiveStatus({
      pluginInstalled: installed,
      lastSeenMs,
      nowMs,
    });
    identityByMember.set(idRow.account_blind_id, {
      hasPin: idRow.has_pin === 1,
      pluginInstalled: installed,
      lastDeviceId: idRow.last_device_id ?? null,
      lastSeenMs,
      activeStatus,
      memberEcdhPublicJwk: idRow.member_ecdh_public_jwk ?? null,
    });
  }

  const bindingsByDevice = new Map<string, Set<string>>();
  for (const b of deviceBindingsRes.results ?? []) {
    const s = bindingsByDevice.get(b.device_id) ?? new Set<string>();
    s.add(b.account_blind_id);
    bindingsByDevice.set(b.device_id, s);
  }

  const devices = (devicesRes.results ?? []).map((d) => {
    const set = bindingsByDevice.get(d.device_id) ?? new Set<string>();
    if (d.bound_account_blind_id) set.add(d.bound_account_blind_id);
    return {
      deviceId: d.device_id,
      e2eeDeviceLabel: d.e2ee_device_label,
      status: d.status,
      boundAccountBlindId: d.bound_account_blind_id ?? null,
      boundAccountBlindIds: Array.from(set),
      integrityStatus: (d.integrity_status ?? "unknown") as IntegrityStatus,
      clientVersion: d.client_version ?? null,
      lastManifestHash: d.last_manifest_hash ?? null,
      lastHookSeq: Number(d.last_hook_seq ?? 0),
      lastIntegrityAtMs: d.last_integrity_at_ms ?? null,
      usageThroughAtMs: Number(d.usage_through_at_ms ?? 0),
      syncedPolicyRevision: Number(d.synced_policy_revision ?? 0),
      retiredAtMs: d.retired_at_ms ?? null,
      createdAtMs: d.created_at_ms,
      lastFlushedAtMs: d.last_flushed_at_ms,
    };
  });

  const activeDevicesByAccount = new Map<
    string,
    Array<(typeof devices)[number]>
  >();
  for (const dev of devices) {
    if (dev.status !== "active") continue;
    for (const acctId of dev.boundAccountBlindIds) {
      const list = activeDevicesByAccount.get(acctId) ?? [];
      list.push(dev);
      activeDevicesByAccount.set(acctId, list);
    }
  }

  const members = (accountsRes.results ?? []).map((a) => {
    const ident = identityByMember.get(a.account_blind_id);
    const effectiveStatus: MemberStatus =
      a.status === "paused"
        ? "paused"
        : a.status === "expired" ||
            (a.expires_at_ms != null && a.expires_at_ms <= nowMs)
          ? "expired"
          : "active";
    const boundDevs = activeDevicesByAccount.get(a.account_blind_id) ?? [];
    if (
      ident?.lastDeviceId &&
      !boundDevs.some((d) => d.deviceId === ident.lastDeviceId)
    ) {
      const lastDev = devices.find(
        (d) => d.deviceId === ident.lastDeviceId && d.status === "active",
      );
      if (lastDev) boundDevs.push(lastDev);
    }
    const {
      integrityStatus,
      clientVersion,
      activeDeviceCount,
      latestClientVersion,
      issueOnOtherDevice,
    } = summarizeMemberIntegrity(boundDevs, nowMs);
    return {
      accountBlindId: a.account_blind_id,
      role: a.role,
      accessPolicy: a.access_policy,
      status: effectiveStatus,
      expiresAtMs: a.expires_at_ms ?? null,
      pausedAtMs: a.paused_at_ms ?? null,
      hasWebLogin: a.has_web_login === 1,
      hasPin: ident?.hasPin ?? false,
      pluginInstalled: ident?.pluginInstalled ?? false,
      activeStatus: ident?.activeStatus ?? ("not_installed" as PluginInstallLiveStatus),
      lastSeenMs: ident?.lastSeenMs ?? null,
      integrityStatus,
      clientVersion,
      activeDeviceCount,
      latestClientVersion,
      issueOnOtherDevice,
      memberEcdhPublicJwk: ident?.memberEcdhPublicJwk ?? null,
      e2eeProfileBlob: a.e2ee_profile_blob,
      updatedAtMs: a.updated_at_ms,
      policies: policiesByMember.get(a.account_blind_id) ?? [],
      todayUsage: todayUsageByMember.get(a.account_blind_id) ?? {
        stepsCount: 0,
        totalTokens: 0,
        costMicroUsd: 0,
      },
    };
  });

  return {
    todayKey,
    members,
    devices,
  };
}

/**
 * Paginated `LIMIT 25` event reconciliation query with composite cursor
 * `(beforeMinuteMs, beforeEventId)` + optional filters (`B-26`).
 */
export async function queryDashboardEventsPage(
  db: D1Database,
  familyId: string,
  beforeMinuteMs: number | null,
  limit = 25,
  filters?: {
    beforeEventId?: string | null;
    accountBlindId?: string | null;
    bucketId?: string | null;
    fromMs?: number | null;
    toMs?: number | null;
  },
) {
  const safeLimit = Math.min(25, Math.max(1, Math.floor(limit)));
  const whereClauses: string[] = ["family_id = ?"];
  const bindings: unknown[] = [familyId];

  if (beforeMinuteMs !== null && Number.isSafeInteger(beforeMinuteMs)) {
    if (filters?.beforeEventId) {
      whereClauses.push(
        "(occurred_minute_ms < ? OR (occurred_minute_ms = ? AND event_id < ?))",
      );
      bindings.push(beforeMinuteMs, beforeMinuteMs, filters.beforeEventId);
    } else {
      whereClauses.push("occurred_minute_ms <= ?");
      bindings.push(beforeMinuteMs);
    }
  }
  if (filters?.accountBlindId) {
    whereClauses.push("account_blind_id = ?");
    bindings.push(filters.accountBlindId);
  }
  if (filters?.bucketId) {
    whereClauses.push("bucket_id = ?");
    bindings.push(filters.bucketId);
  }
  if (
    filters?.fromMs !== null &&
    filters?.fromMs !== undefined &&
    Number.isSafeInteger(filters.fromMs)
  ) {
    whereClauses.push("occurred_minute_ms >= ?");
    bindings.push(filters.fromMs);
  }
  if (
    filters?.toMs !== null &&
    filters?.toMs !== undefined &&
    Number.isSafeInteger(filters.toMs)
  ) {
    whereClauses.push("occurred_minute_ms <= ?");
    bindings.push(filters.toMs);
  }

  bindings.push(safeLimit);

  const eventsRes = await db
    .prepare(
      `SELECT device_id, event_id, account_blind_id, bucket_id, occurred_minute_ms,
              window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status, e2ee_detail_blob
       FROM usage_events
       WHERE ${whereClauses.join(" AND ")}
       ORDER BY occurred_minute_ms DESC, event_id DESC
       LIMIT ?`,
    )
    .bind(...bindings)
    .all<{
      device_id: string;
      event_id: string;
      account_blind_id: string;
      bucket_id: string;
      occurred_minute_ms: number;
      window_reset_at_ms: number;
      total_tokens: number;
      cost_micro_usd: number;
      pricing_status: "priced" | "provisional_priced";
      e2ee_detail_blob: string | null;
    }>();

  const events = (eventsRes.results ?? []).map((e) => ({
    deviceId: e.device_id,
    eventId: e.event_id,
    accountBlindId: e.account_blind_id,
    bucketId: e.bucket_id,
    occurredMinuteMs: e.occurred_minute_ms,
    windowResetAtMs: e.window_reset_at_ms,
    totalTokens: e.total_tokens,
    costMicroUsd: e.cost_micro_usd,
    pricingStatus: e.pricing_status,
    e2eeDetailBlob: e.e2ee_detail_blob,
  }));

  const last = events.length === safeLimit ? events[events.length - 1]! : null;
  const nextBeforeMinuteMs = last ? last.occurredMinuteMs : null;
  const nextBeforeEventId = last ? last.eventId : null;

  return {
    events,
    nextBeforeMinuteMs,
    nextBeforeEventId,
  };
}

// ============================================================================
// Dual-Key Zero-Knowledge Auth, Key Rotation, Member PIN & Lockout
// ============================================================================

export interface FamilyV2KeysRow {
  family_id: string;
  member_auth_hash: string;
  owner_auth_hash: string;
  admin_public_key_spki_b64: string;
  wrapped_data_key_blob?: string | null;
  wrapped_admin_private_key_blob: string;
  wrapped_family_key_for_owner_blob: string;
  key_version: number;
  updated_at_ms: number;
}

export async function upsertFamilyV2Keys(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    memberAuthProofHex: string;
    ownerAuthProofHex: string;
    adminPublicKeySpkiB64: string;
    wrappedAdminPrivateKeyBlob: string;
    wrappedFamilyKeyForOwnerBlob: string;
    ownerEcdhPublicJwk?: string;
    keyVersion: number;
    previousKeyVersion?: number;
    wrappedDataKeyBlob?: string;
    nowMs: number;
  },
): Promise<void> {
  const [memberAuthHash, ownerAuthHash] = await Promise.all([
    computeV2KeyAuthHashHex(pepper, "member", params.memberAuthProofHex),
    computeV2KeyAuthHashHex(pepper, "owner", params.ownerAuthProofHex),
  ]);

  let write: D1Result<unknown>;
  try {
    write = await db
      .prepare(
        `INSERT INTO family_v2_keys (
           family_id, member_auth_hash, owner_auth_hash, admin_public_key_spki_b64,
           wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
           key_version, updated_at_ms, wrapped_data_key_blob
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(family_id) DO UPDATE SET
           member_auth_hash = excluded.member_auth_hash,
           owner_auth_hash = excluded.owner_auth_hash,
           admin_public_key_spki_b64 = excluded.admin_public_key_spki_b64,
           wrapped_admin_private_key_blob = excluded.wrapped_admin_private_key_blob,
           wrapped_family_key_for_owner_blob = excluded.wrapped_family_key_for_owner_blob,
           key_version = excluded.key_version,
           updated_at_ms = excluded.updated_at_ms,
           wrapped_data_key_blob = excluded.wrapped_data_key_blob
         WHERE family_v2_keys.key_version = ?`,
      )
      .bind(
        params.familyId,
        memberAuthHash,
        ownerAuthHash,
        params.adminPublicKeySpkiB64,
        params.wrappedAdminPrivateKeyBlob,
        params.wrappedFamilyKeyForOwnerBlob,
        params.keyVersion,
        params.nowMs,
        params.wrappedDataKeyBlob ?? null,
        params.previousKeyVersion ?? -1,
      )
      .run();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    write = await db
      .prepare(
        `INSERT INTO family_v2_keys (
           family_id, member_auth_hash, owner_auth_hash, admin_public_key_spki_b64,
           wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
           key_version, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(family_id) DO UPDATE SET
           member_auth_hash = excluded.member_auth_hash,
           owner_auth_hash = excluded.owner_auth_hash,
           admin_public_key_spki_b64 = excluded.admin_public_key_spki_b64,
           wrapped_admin_private_key_blob = excluded.wrapped_admin_private_key_blob,
           wrapped_family_key_for_owner_blob = excluded.wrapped_family_key_for_owner_blob,
           key_version = excluded.key_version,
           updated_at_ms = excluded.updated_at_ms
         WHERE family_v2_keys.key_version = ?`,
      )
      .bind(
        params.familyId,
        memberAuthHash,
        ownerAuthHash,
        params.adminPublicKeySpkiB64,
        params.wrappedAdminPrivateKeyBlob,
        params.wrappedFamilyKeyForOwnerBlob,
        params.keyVersion,
        params.nowMs,
        params.previousKeyVersion ?? -1,
      )
      .run();
  }
  if (!write.meta.changes) throw new Error("key_version_conflict");

  // Also record into `family_key_versions` ring when 0003 is present
  await db
    .prepare(
      `INSERT OR REPLACE INTO family_key_versions (
         family_id, key_version, family_key_verifier, owner_key_verifier,
         owner_ecdh_public_jwk, created_at_ms
       ) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      params.familyId,
      params.keyVersion,
      memberAuthHash,
      ownerAuthHash,
      params.ownerEcdhPublicJwk ?? params.adminPublicKeySpkiB64,
      params.nowMs,
    )
    .run()
    .catch((err) => {
      if (!isMissingSchemaError(err)) throw err;
    });

  // Seed epoch 1 when wrappedDataKeyBlob is provided on initial v2 key setup (0006+)
  if (params.wrappedDataKeyBlob) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO family_key_epochs (
           family_id, epoch, wrapped_epoch_key_blob, wrapped_prev_epoch_blob,
           rotated_by_blind_id, reason, created_at_ms
         ) VALUES (?, 1, ?, NULL, NULL, 'initial_setup', ?)`,
      )
      .bind(params.familyId, params.wrappedDataKeyBlob, params.nowMs)
      .run()
      .catch((err) => {
        if (!isMissingSchemaError(err)) throw err;
      });
  }
}

export async function rotateFamilyV2Keys(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    memberAuthProofHex: string;
    ownerAuthProofHex: string;
    adminPublicKeySpkiB64: string;
    wrappedAdminPrivateKeyBlob: string;
    wrappedFamilyKeyForOwnerBlob: string;
    ownerEcdhPublicJwk?: string;
    previousKeyVersion: number;
    wrappedDataKeyBlob: string;
    keyVersion?: number;
    nowMs: number;
  },
): Promise<{ keyVersion: number; revokedSessions: number; policyRevision: number }> {
  const nextVersion = params.previousKeyVersion + 1;
  const [memberHash, ownerHash] = await Promise.all([
    computeV2KeyAuthHashHex(pepper, "member", params.memberAuthProofHex),
    computeV2KeyAuthHashHex(pepper, "owner", params.ownerAuthProofHex),
  ]);
  // Insert the unique version first: a concurrent/stale attempt aborts the entire batch.
  let result: D1Result<unknown>[];
  try {
    result = await db.batch([
      db.prepare(`INSERT INTO family_key_versions (family_id, key_version, family_key_verifier, owner_key_verifier, owner_ecdh_public_jwk, created_at_ms)
        VALUES (?, ?, ?, ?, ?, ?)`).bind(params.familyId, nextVersion, memberHash, ownerHash, params.ownerEcdhPublicJwk ?? params.adminPublicKeySpkiB64, params.nowMs),
      db.prepare(`UPDATE family_v2_keys SET member_auth_hash = ?, owner_auth_hash = ?, wrapped_admin_private_key_blob = ?,
          wrapped_family_key_for_owner_blob = ?, wrapped_data_key_blob = ?, key_version = ?, updated_at_ms = ?
        WHERE family_id = ? AND key_version = ? AND admin_public_key_spki_b64 = ?`)
        .bind(memberHash, ownerHash, params.wrappedAdminPrivateKeyBlob, params.wrappedFamilyKeyForOwnerBlob, params.wrappedDataKeyBlob, nextVersion, params.nowMs, params.familyId, params.previousKeyVersion, params.adminPublicKeySpkiB64),
      db.prepare("DELETE FROM web_member_sessions WHERE family_id = ?").bind(params.familyId),
      db.prepare("DELETE FROM web_handoff_tokens WHERE family_id = ? AND consumed_at_ms IS NULL").bind(params.familyId),
      db.prepare("UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?").bind(params.familyId),
    ]);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    result = await db.batch([
      db.prepare(`INSERT INTO family_key_versions (family_id, key_version, family_key_verifier, owner_key_verifier, owner_ecdh_public_jwk, created_at_ms)
        VALUES (?, ?, ?, ?, ?, ?)`).bind(params.familyId, nextVersion, memberHash, ownerHash, params.ownerEcdhPublicJwk ?? params.adminPublicKeySpkiB64, params.nowMs),
      db.prepare(`UPDATE family_v2_keys SET member_auth_hash = ?, owner_auth_hash = ?, wrapped_admin_private_key_blob = ?,
          wrapped_family_key_for_owner_blob = ?, key_version = ?, updated_at_ms = ?
        WHERE family_id = ? AND key_version = ? AND admin_public_key_spki_b64 = ?`)
        .bind(memberHash, ownerHash, params.wrappedAdminPrivateKeyBlob, params.wrappedFamilyKeyForOwnerBlob, nextVersion, params.nowMs, params.familyId, params.previousKeyVersion, params.adminPublicKeySpkiB64),
      db.prepare("DELETE FROM web_member_sessions WHERE family_id = ?").bind(params.familyId),
      db.prepare("DELETE FROM web_handoff_tokens WHERE family_id = ? AND consumed_at_ms IS NULL").bind(params.familyId),
      db.prepare("UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?").bind(params.familyId),
    ]);
  }
  const revokedSessions = (result[2]?.meta.changes ?? 0) + (result[3]?.meta.changes ?? 0);
  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(params.familyId)
    .first<{ policy_revision: number }>();

  return {
    keyVersion: nextVersion,
    revokedSessions,
    policyRevision: revRow?.policy_revision ?? 1,
  };
}

export interface FamilyKeyEpochView {
  epoch: number;
  wrappedEpochKeyBlob: string;
  wrappedPrevEpochKeyBlob: string | null;
  reason: string;
  createdAtMs: number;
}

export async function listFamilyKeyEpochs(
  db: D1Database,
  familyId: string,
): Promise<FamilyKeyEpochView[]> {
  try {
    const res = await db
      .prepare(
        `SELECT epoch, wrapped_epoch_key_blob, wrapped_prev_epoch_blob, reason, created_at_ms
         FROM family_key_epochs
         WHERE family_id = ?
         ORDER BY epoch ASC
         LIMIT 64`,
      )
      .bind(familyId)
      .all<{
        epoch: number;
        wrapped_epoch_key_blob: string;
        wrapped_prev_epoch_blob: string | null;
        reason: string;
        created_at_ms: number;
      }>();
    return (res.results ?? []).map((r) => ({
      epoch: r.epoch,
      wrappedEpochKeyBlob: r.wrapped_epoch_key_blob,
      wrappedPrevEpochKeyBlob: r.wrapped_prev_epoch_blob,
      reason: r.reason,
      createdAtMs: r.created_at_ms,
    }));
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }
}

/**
 * Forward-secret Key Epoch rotation (`P1-3`): mints a new cryptographic epoch `familyKey_vN`
 * that wraps `familyKey_v(N-1)` for history continuity among current members while evicting
 * any revoked member who cached a prior epoch's `familyKey`.
 */
export async function rotateFamilyKeyEpoch(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    rotatedByBlindId: string | null;
    memberAuthProofHex: string;
    ownerAuthProofHex: string;
    adminPublicKeySpkiB64: string;
    wrappedAdminPrivateKeyBlob: string;
    wrappedFamilyKeyForOwnerBlob: string;
    ownerEcdhPublicJwk?: string;
    previousKeyVersion: number;
    wrappedEpochKeyBlob: string;
    wrappedPrevEpochKeyBlob?: string | null;
    reason?: string;
    nowMs: number;
  },
): Promise<{
  ok: true;
  keyVersion: number;
  epoch: number;
  revokedSessions: number;
  policyRevision: number;
} | { ok: false; status: 400 | 409; errorCode: string }> {
  let maxEpoch = 0;
  try {
    const epRow = await db
      .prepare(`SELECT MAX(epoch) AS max_ep FROM family_key_epochs WHERE family_id = ?`)
      .bind(params.familyId)
      .first<{ max_ep: number | null }>();
    maxEpoch = Number(epRow?.max_ep ?? 0);
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ok: false, status: 400, errorCode: "migration_0006_required" };
    }
    throw err;
  }

  const nextEpoch = maxEpoch + 1;
  const nextVersion = params.previousKeyVersion + 1;
  const [memberHash, ownerHash] = await Promise.all([
    computeV2KeyAuthHashHex(pepper, "member", params.memberAuthProofHex),
    computeV2KeyAuthHashHex(pepper, "owner", params.ownerAuthProofHex),
  ]);

  let result: D1Result<unknown>[];
  try {
    result = await db.batch([
      db
        .prepare(
          `INSERT INTO family_key_versions (
             family_id, key_version, family_key_verifier, owner_key_verifier,
             owner_ecdh_public_jwk, created_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          params.familyId,
          nextVersion,
          memberHash,
          ownerHash,
          params.ownerEcdhPublicJwk ?? params.adminPublicKeySpkiB64,
          params.nowMs,
        ),
      db
        .prepare(
          `INSERT INTO family_key_epochs (
             family_id, epoch, wrapped_epoch_key_blob, wrapped_prev_epoch_blob,
             rotated_by_blind_id, reason, created_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          params.familyId,
          nextEpoch,
          params.wrappedEpochKeyBlob,
          params.wrappedPrevEpochKeyBlob ?? null,
          params.rotatedByBlindId,
          (params.reason ?? "member_revocation").trim().slice(0, 64),
          params.nowMs,
        ),
      db
        .prepare(
          `UPDATE family_v2_keys
           SET member_auth_hash = ?, owner_auth_hash = ?, wrapped_admin_private_key_blob = ?,
               wrapped_family_key_for_owner_blob = ?, wrapped_data_key_blob = ?,
               key_version = ?, updated_at_ms = ?
           WHERE family_id = ? AND key_version = ? AND admin_public_key_spki_b64 = ?`,
        )
        .bind(
          memberHash,
          ownerHash,
          params.wrappedAdminPrivateKeyBlob,
          params.wrappedFamilyKeyForOwnerBlob,
          params.wrappedEpochKeyBlob,
          nextVersion,
          params.nowMs,
          params.familyId,
          params.previousKeyVersion,
          params.adminPublicKeySpkiB64,
        ),
      db
        .prepare(`DELETE FROM web_member_sessions WHERE family_id = ?`)
        .bind(params.familyId),
      db
        .prepare(
          `DELETE FROM web_handoff_tokens WHERE family_id = ? AND consumed_at_ms IS NULL`,
        )
        .bind(params.familyId),
      db
        .prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        )
        .bind(params.familyId),
    ]);
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ok: false, status: 400, errorCode: "migration_0006_required" };
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE|constraint/i.test(msg)) {
      return { ok: false, status: 409, errorCode: "key_version_conflict" };
    }
    throw err;
  }

  if ((result[2]?.meta.changes ?? 0) === 0) {
    return { ok: false, status: 409, errorCode: "key_version_conflict" };
  }
  const revokedSessions =
    (result[3]?.meta.changes ?? 0) + (result[4]?.meta.changes ?? 0);
  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(params.familyId)
    .first<{ policy_revision: number }>();

  return {
    ok: true,
    keyVersion: nextVersion,
    epoch: nextEpoch,
    revokedSessions,
    policyRevision: revRow?.policy_revision ?? 1,
  };
}

export async function listFamilyKeyVersions(
  db: D1Database,
  familyId: string,
): Promise<
  Array<{
    keyVersion: number;
    ownerEcdhPublicJwk: string;
    createdAtMs: number;
  }>
> {
  try {
    const res = await db
      .prepare(
        `SELECT key_version, owner_ecdh_public_jwk, created_at_ms
         FROM family_key_versions
         WHERE family_id = ?
         ORDER BY key_version DESC
         LIMIT 20`,
      )
      .bind(familyId)
      .all<{
        key_version: number;
        owner_ecdh_public_jwk: string;
        created_at_ms: number;
      }>();
    return (res.results ?? []).map((r) => ({
      keyVersion: r.key_version,
      ownerEcdhPublicJwk: r.owner_ecdh_public_jwk,
      createdAtMs: r.created_at_ms,
    }));
  } catch {
    return [];
  }
}

export async function getFamilyV2Keys(
  db: D1Database,
  familyId: string,
): Promise<FamilyV2KeysRow | null> {
  try {
    return await db
      .prepare(
        `SELECT family_id, member_auth_hash, owner_auth_hash, admin_public_key_spki_b64,
                wrapped_data_key_blob, wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
                key_version, updated_at_ms
         FROM family_v2_keys
         WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<FamilyV2KeysRow>();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    try {
      const legacy = await db
        .prepare(
          `SELECT family_id, member_auth_hash, owner_auth_hash, admin_public_key_spki_b64,
                  wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
                  key_version, updated_at_ms
           FROM family_v2_keys
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .first<Omit<FamilyV2KeysRow, "wrapped_data_key_blob">>();
      return legacy ? { ...legacy, wrapped_data_key_blob: null } : null;
    } catch (legacyErr) {
      if (isMissingSchemaError(legacyErr)) return null;
      throw legacyErr;
    }
  }
}

export async function markMemberPluginInstalled(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    deviceId: string;
    nowMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO family_member_identities (
           family_id, account_blind_id, pin_hash, plugin_installed,
           last_device_id, last_seen_window_ms, active_status, updated_at_ms
         ) VALUES (?, ?, NULL, 1, ?, ?, 'installed_active', ?)
         ON CONFLICT(family_id, account_blind_id) DO UPDATE SET
           plugin_installed = 1,
           last_device_id = excluded.last_device_id,
           last_seen_window_ms = excluded.last_seen_window_ms,
           active_status = 'installed_active',
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        params.deviceId,
        params.nowMs,
        params.nowMs,
      )
      .run();
  } catch {
    // Gracefully skip if 0002 migration has not been applied yet
  }
}

export async function setMemberEcdhPublicKey(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    memberEcdhPublicJwk: string | null;
    previousPublicKey?: string | null;
    nowMs: number;
  },
): Promise<boolean> {
    const result = await db
      .prepare(
        `INSERT INTO family_member_identities (
           family_id, account_blind_id, pin_hash, plugin_installed,
           last_device_id, last_seen_window_ms, active_status, member_ecdh_public_jwk, updated_at_ms
         ) VALUES (?, ?, NULL, 0, NULL, NULL, 'not_installed', ?, ?)
         ON CONFLICT(family_id, account_blind_id) DO UPDATE SET
           member_ecdh_public_jwk = excluded.member_ecdh_public_jwk
         WHERE family_member_identities.member_ecdh_public_jwk IS NULL
            OR family_member_identities.member_ecdh_public_jwk = excluded.member_ecdh_public_jwk
            OR family_member_identities.member_ecdh_public_jwk = ?`,
      )
      .bind(
        params.familyId,
        params.accountBlindId,
        params.memberEcdhPublicJwk,
        params.nowMs, params.previousPublicKey ?? null,
      )
      .run();
  return Boolean(result.meta.changes);
}

export async function setMemberPinHash(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    accountBlindId: string;
    memberPin: string;
    nowMs: number;
  },
): Promise<void> {
  // v0.4.0: hash new PINs with PBKDF2-SHA256 (100k iterations, salted) (`B-04`)
  const pinHash = await hashMemberPinPbkdf2(
    pepper,
    params.familyId,
    params.accountBlindId,
    params.memberPin,
  );
  await db
    .prepare(
      `INSERT INTO family_member_identities (
         family_id, account_blind_id, pin_hash, plugin_installed,
         last_device_id, last_seen_window_ms, active_status, updated_at_ms
       ) VALUES (?, ?, ?, 0, NULL, NULL, 'not_installed', ?)
       ON CONFLICT(family_id, account_blind_id) DO UPDATE SET
         pin_hash = excluded.pin_hash`,
    )
    .bind(params.familyId, params.accountBlindId, pinHash, params.nowMs)
    .run();

  // Clear any prior lockout when admin explicitly resets the PIN
  await db
    .prepare(
      `DELETE FROM pin_lockouts WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.accountBlindId)
    .run()
    .catch(() => {});
}

export async function claimWebMemberSessionWithPin(
  db: D1Database,
  pepperOrEnv: string | Pick<Env, "SERVER_ACCESS_PEPPER" | "LEGACY_SERVER_ACCESS_PEPPERS">,
  params: {
    familyId: string;
    accountBlindId: string;
    memberPin: string;
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      sessionToken: string;
      expiresAtMs: number;
      accountBlindId: string;
      accessPolicy: "authorized" | "restricted";
    }
  | {
      ok: false;
      status: 401 | 403 | 404 | 429;
      errorCode: string;
      retryAfterSec?: number;
    }
> {
  const allPeppers =
    typeof pepperOrEnv === "string"
      ? [pepperOrEnv]
      : getAllServerAccessPeppers(pepperOrEnv);
  const pepper =
    typeof pepperOrEnv === "string"
      ? pepperOrEnv
      : pepperOrEnv.SERVER_ACCESS_PEPPER.trim();
  // Check PIN brute-force lockout first (`B-04`)
  let lockoutRow: {
    failed_attempts: number;
    locked_until_ms: number | null;
  } | null = null;
  let hasLockoutTable = true;
  try {
    lockoutRow = await db
      .prepare(
        `SELECT failed_attempts, locked_until_ms
         FROM pin_lockouts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .first();
  } catch {
    hasLockoutTable = false;
  }

  if (lockoutRow?.locked_until_ms && lockoutRow.locked_until_ms > params.nowMs) {
    return {
      ok: false,
      status: 429,
      errorCode: "pin_locked",
      retryAfterSec: Math.max(
        1,
        Math.ceil((lockoutRow.locked_until_ms - params.nowMs) / 1000),
      ),
    };
  }

  const fetchAccount = async () => {
    try {
      return await db
        .prepare(
          `SELECT account_blind_id, access_policy, status, expires_at_ms
           FROM family_accounts
           WHERE family_id = ? AND account_blind_id = ?`,
        )
        .bind(params.familyId, params.accountBlindId)
        .first<{
          account_blind_id: string;
          access_policy: "authorized" | "restricted";
          status?: MemberStatus;
          expires_at_ms?: number | null;
        }>();
    } catch {
      return await db
        .prepare(
          `SELECT account_blind_id, access_policy
           FROM family_accounts
           WHERE family_id = ? AND account_blind_id = ?`,
        )
        .bind(params.familyId, params.accountBlindId)
        .first<{
          account_blind_id: string;
          access_policy: "authorized" | "restricted";
          status?: MemberStatus;
          expires_at_ms?: number | null;
        }>();
    }
  };

  const [accountRow, identRow] = await Promise.all([
    fetchAccount(),
    db
      .prepare(
        `SELECT pin_hash
         FROM family_member_identities
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .first<{ pin_hash: string | null }>(),
  ]);

  if (!accountRow) {
    return { ok: false, status: 404, errorCode: "member_not_found" };
  }
  const isActive =
    (accountRow.status ?? "active") === "active" &&
    (accountRow.expires_at_ms == null || accountRow.expires_at_ms > params.nowMs);
  if (!isActive) {
    return { ok: false, status: 403, errorCode: "member_inactive" };
  }
  if (!identRow?.pin_hash) {
    return { ok: false, status: 401, errorCode: "member_pin_not_configured" };
  }

  const verify = await verifyMemberPinHash(
    allPeppers.length > 0 ? allPeppers : pepper,
    params.familyId,
    params.accountBlindId,
    params.memberPin,
    identRow.pin_hash,
  );

  if (!verify.valid) {
    if (hasLockoutTable) {
      // P1-8: Atomic SQL increment & threshold lockout (eliminates concurrent TOCTOU race!)
      const updatedLockout = await db
        .prepare(
          `INSERT INTO pin_lockouts (
             family_id, account_blind_id, failed_attempts, locked_until_ms, updated_at_ms
           ) VALUES (
             ?, ?, 1,
             CASE WHEN 1 >= ? THEN ? + ? ELSE NULL END,
             ?
           )
           ON CONFLICT(family_id, account_blind_id) DO UPDATE SET
             failed_attempts = CASE
               WHEN pin_lockouts.locked_until_ms IS NOT NULL
                 AND pin_lockouts.locked_until_ms <= excluded.updated_at_ms
               THEN 1
               ELSE pin_lockouts.failed_attempts + 1
             END,
             locked_until_ms = CASE
               WHEN (
                 CASE
                   WHEN pin_lockouts.locked_until_ms IS NOT NULL
                     AND pin_lockouts.locked_until_ms <= excluded.updated_at_ms
                   THEN 1
                   ELSE pin_lockouts.failed_attempts + 1
                 END
               ) >= ?
               THEN excluded.updated_at_ms + ?
               ELSE NULL
             END,
             updated_at_ms = excluded.updated_at_ms
           RETURNING failed_attempts, locked_until_ms`,
        )
        .bind(
          params.familyId,
          params.accountBlindId,
          PIN_MAX_FAILED_ATTEMPTS,
          params.nowMs,
          PIN_LOCKOUT_MS,
          params.nowMs,
          PIN_MAX_FAILED_ATTEMPTS,
          PIN_LOCKOUT_MS,
        )
        .first<{ failed_attempts: number; locked_until_ms: number | null }>();

      const lockedUntilMs = updatedLockout?.locked_until_ms ?? null;
      if (lockedUntilMs !== null && lockedUntilMs > params.nowMs) {
        await recordAdminAuditEvent(db, {
          familyId: params.familyId,
          actorBlindId: params.accountBlindId,
          actionEnum: "pin_locked",
          targetId: params.accountBlindId,
          occurredAtMs: params.nowMs,
        });
        return {
          ok: false,
          status: 429,
          errorCode: "pin_locked",
          retryAfterSec: Math.max(
            1,
            Math.ceil((lockedUntilMs - params.nowMs) / 1000),
          ),
        };
      }
    }
    return { ok: false, status: 401, errorCode: "invalid_member_pin" };
  }

  // Successful login: clear lockout and auto-upgrade legacy HMAC PIN hash to PBKDF2
  if (hasLockoutTable && lockoutRow) {
    await db
      .prepare(
        `DELETE FROM pin_lockouts WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});
  }
  if (verify.needsUpgrade) {
    const upgradedHash = await hashMemberPinPbkdf2(
      pepper,
      params.familyId,
      params.accountBlindId,
      params.memberPin,
    );
    await db
      .prepare(
        `UPDATE family_member_identities
         SET pin_hash = ?
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(upgradedHash, params.familyId, params.accountBlindId)
      .run()
      .catch(() => {});
  }

  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const sessionToken = `agy-msess-v1-${bytesToBase64Url(rawBytes)}`;
  const sessionHash = await computeWebSessionHashHex(pepper, sessionToken);
  const expiresAtMs = params.nowMs + WEB_MEMBER_SESSION_TTL_MS;

  await db
    .prepare(
      `INSERT INTO web_member_sessions (
         session_hash, family_id, account_blind_id, expires_at_ms, created_at_ms
       ) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(
      sessionHash,
      params.familyId,
      params.accountBlindId,
      expiresAtMs,
      params.nowMs,
    )
    .run();

  return {
    ok: true,
    sessionToken,
    expiresAtMs,
    accountBlindId: params.accountBlindId,
    accessPolicy: accountRow.access_policy,
  };
}

export async function issueWebHandoffToken(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    accountBlindId: string;
    nowMs: number;
  },
): Promise<{ handoffToken: string; expiresAtMs: number }> {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const handoffToken = `agy-handoff-v1-${bytesToBase64Url(rawBytes)}`;
  const tokenHash = await computeWebHandoffHashHex(pepper, handoffToken);
  const expiresAtMs = params.nowMs + WEB_HANDOFF_TTL_MS;

  await db
    .prepare(
      `INSERT INTO web_handoff_tokens (
         token_hash, family_id, account_blind_id, expires_at_ms, consumed_at_ms, created_at_ms
       ) VALUES (?, ?, ?, ?, NULL, ?)`,
    )
    .bind(
      tokenHash,
      params.familyId,
      params.accountBlindId,
      expiresAtMs,
      params.nowMs,
    )
    .run();

  return { handoffToken, expiresAtMs };
}

export async function redeemWebHandoffToken(
  db: D1Database,
  pepper: string,
  params: {
    familyId: string;
    handoffToken: string;
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      sessionToken: string;
      expiresAtMs: number;
      accountBlindId: string;
      accessPolicy: "authorized" | "restricted";
    }
  | { ok: false; status: 401 | 403 | 409; errorCode: string }
> {
  const tokenHash = await computeWebHandoffHashHex(pepper, params.handoffToken);
  const row = await db
    .prepare(
      `SELECT token_hash, family_id, account_blind_id, expires_at_ms, consumed_at_ms
       FROM web_handoff_tokens
       WHERE token_hash = ? AND family_id = ?`,
    )
    .bind(tokenHash, params.familyId)
    .first<{
      token_hash: string;
      family_id: string;
      account_blind_id: string;
      expires_at_ms: number;
      consumed_at_ms: number | null;
    }>();

  if (!row) {
    return { ok: false, status: 401, errorCode: "invalid_handoff_token" };
  }
  if (row.consumed_at_ms !== null) {
    return { ok: false, status: 409, errorCode: "handoff_token_consumed" };
  }
  if (row.expires_at_ms <= params.nowMs) {
    return { ok: false, status: 401, errorCode: "handoff_token_expired" };
  }

  let acct: {
    role?: "admin" | "member";
    access_policy: "authorized" | "restricted";
    status?: MemberStatus;
    expires_at_ms?: number | null;
  } | null = null;
  try {
    acct = await db
      .prepare(
        `SELECT role, access_policy, status, expires_at_ms
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, row.account_blind_id)
      .first();
  } catch {
    acct = await db
      .prepare(
        `SELECT role, access_policy
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, row.account_blind_id)
      .first();
  }

  const isActive =
    Boolean(acct) &&
    (acct!.status ?? "active") === "active" &&
    (acct!.expires_at_ms == null || acct!.expires_at_ms > params.nowMs);
  if (!isActive) {
    return { ok: false, status: 403, errorCode: "member_inactive" };
  }
  if (acct!.role !== "admin" && acct!.access_policy !== "authorized") {
    return { ok: false, status: 403, errorCode: "member_restricted" };
  }

  const claimRes = await db
    .prepare(
      `UPDATE web_handoff_tokens
       SET consumed_at_ms = ?
       WHERE token_hash = ? AND consumed_at_ms IS NULL AND expires_at_ms > ?`,
    )
    .bind(params.nowMs, tokenHash, params.nowMs)
    .run();
  if ((claimRes.meta?.changes ?? 0) !== 1) {
    return { ok: false, status: 409, errorCode: "handoff_token_consumed" };
  }

  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const sessionToken = `agy-msess-v1-${bytesToBase64Url(rawBytes)}`;
  const sessionHash = await computeWebSessionHashHex(pepper, sessionToken);
  const expiresAtMs = params.nowMs + WEB_MEMBER_SESSION_TTL_MS;

  await db
    .prepare(
      `INSERT INTO web_member_sessions (
         session_hash, family_id, account_blind_id, expires_at_ms, created_at_ms
       ) VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(
      sessionHash,
      params.familyId,
      row.account_blind_id,
      expiresAtMs,
      params.nowMs,
    )
    .run();

  return {
    ok: true,
    sessionToken,
    expiresAtMs,
    accountBlindId: row.account_blind_id,
    accessPolicy: acct?.access_policy ?? "restricted",
  };
}

// ============================================================================
// Multi-Device Owner Sealed-Box Model Usage (`B-27` v2 table + legacy compat)
// ============================================================================

function computeSealedV2WindowKey(item: OwnerSealedModelItem): number {
  if (item.scopeType === "window") {
    const parsed = Number(item.scopeKey);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  }
  const parsedDate = Date.parse(`${item.scopeKey}T00:00:00.000Z`);
  // Negative epoch distinguishes daily scope from window scope in PK `(..., window_reset_at_ms)`
  return Number.isFinite(parsedDate) ? -Math.max(1, parsedDate) : -1;
}

export async function upsertOwnerSealedModelBlobs(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    deviceId?: string;
    items: OwnerSealedModelItem[];
    nowMs: number;
  },
): Promise<void> {
  if (params.items.length === 0) return;
  const devId = (params.deviceId ?? "legacy-device").toLowerCase();

  // Write to multi-device `owner_sealed_model_usage_v2` (0003)
  let wroteV2 = false;
  try {
    const v2Stmts = params.items.map((item) =>
      db
        .prepare(
          `INSERT INTO owner_sealed_model_usage_v2 (
             family_id, account_blind_id, device_id, bucket_id,
             window_reset_at_ms, sealed_blob, scope_type, scope_key, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, account_blind_id, device_id, bucket_id, window_reset_at_ms) DO UPDATE SET
             sealed_blob = excluded.sealed_blob,
             scope_type = excluded.scope_type,
             scope_key = excluded.scope_key,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.accountBlindId,
          devId,
          item.bucketId,
          computeSealedV2WindowKey(item),
          item.sealedModelBlob,
          item.scopeType,
          item.scopeKey,
          params.nowMs,
        ),
    );
    await db.batch(v2Stmts);
    wroteV2 = true;
  } catch {
    wroteV2 = false;
  }

  // Fallback to legacy `owner_sealed_model_usage` on pre-0003 DBs
  if (!wroteV2) {
    try {
      const stmts = params.items.map((item) =>
        db
          .prepare(
            `INSERT INTO owner_sealed_model_usage (
               family_id, scope_type, scope_key, account_blind_id, bucket_id,
               sealed_model_blob, updated_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(family_id, scope_type, scope_key, account_blind_id, bucket_id) DO UPDATE SET
               sealed_model_blob = excluded.sealed_model_blob,
               updated_at_ms = excluded.updated_at_ms`,
          )
          .bind(
            params.familyId,
            item.scopeType,
            item.scopeKey,
            params.accountBlindId,
            item.bucketId,
            item.sealedModelBlob,
            params.nowMs,
          ),
      );
      await db.batch(stmts);
    } catch {
      // Gracefully skip if 0002 migration has not been applied yet
    }
  }
}

export async function queryOwnerSealedModels(
  db: D1Database,
  familyId: string,
  scopeType?: "window" | "daily",
) {
  const [keysRow, v2RowsRes, legacyRowsRes] = await Promise.all([
    getFamilyV2Keys(db, familyId),
    (scopeType
      ? db
          .prepare(
            `SELECT account_blind_id, device_id, bucket_id, window_reset_at_ms,
                    sealed_blob, scope_type, scope_key, updated_at_ms
             FROM owner_sealed_model_usage_v2
             WHERE family_id = ? AND scope_type = ?
             ORDER BY updated_at_ms DESC
             LIMIT 160`,
          )
          .bind(familyId, scopeType)
      : db
          .prepare(
            `SELECT account_blind_id, device_id, bucket_id, window_reset_at_ms,
                    sealed_blob, scope_type, scope_key, updated_at_ms
             FROM owner_sealed_model_usage_v2
             WHERE family_id = ?
             ORDER BY updated_at_ms DESC
             LIMIT 160`,
          )
          .bind(familyId)
    )
      .all<{
        account_blind_id: string;
        device_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        sealed_blob: string;
        scope_type: "window" | "daily";
        scope_key: string;
        updated_at_ms: number;
      }>()
      .catch(() => ({ results: [] })),
    (scopeType
      ? db
          .prepare(
            `SELECT scope_type, scope_key, account_blind_id, bucket_id, sealed_model_blob, updated_at_ms
             FROM owner_sealed_model_usage
             WHERE family_id = ? AND scope_type = ?
             ORDER BY updated_at_ms DESC
             LIMIT 120`,
          )
          .bind(familyId, scopeType)
      : db
          .prepare(
            `SELECT scope_type, scope_key, account_blind_id, bucket_id, sealed_model_blob, updated_at_ms
             FROM owner_sealed_model_usage
             WHERE family_id = ?
             ORDER BY updated_at_ms DESC
             LIMIT 120`,
          )
          .bind(familyId)
    )
      .all<{
        scope_type: "window" | "daily";
        scope_key: string;
        account_blind_id: string;
        bucket_id: string;
        sealed_model_blob: string;
        updated_at_ms: number;
      }>()
      .catch(() => ({ results: [] })),
  ]);

  const v2Items = (v2RowsRes.results ?? []).map((r) => ({
    scopeType: r.scope_type,
    scopeKey:
      r.scope_key ||
      (r.scope_type === "window"
        ? String(r.window_reset_at_ms)
        : utcDayKeyFromMs(Math.abs(r.window_reset_at_ms))),
    accountBlindId: r.account_blind_id,
    deviceId: r.device_id,
    bucketId: r.bucket_id,
    sealedModelBlob: r.sealed_blob,
    updatedAtMs: r.updated_at_ms,
  }));

  const v2Covered = new Set(
    v2Items.map(
      (i) => `${i.scopeType}|${i.scopeKey}|${i.accountBlindId}|${i.bucketId}`,
    ),
  );

  const legacyItems = (legacyRowsRes.results ?? [])
    .filter(
      (r) =>
        !v2Covered.has(
          `${r.scope_type}|${r.scope_key}|${r.account_blind_id}|${r.bucket_id}`,
        ),
    )
    .map((r) => ({
      scopeType: r.scope_type,
      scopeKey: r.scope_key,
      accountBlindId: r.account_blind_id,
      deviceId: null as string | null,
      bucketId: r.bucket_id,
      sealedModelBlob: r.sealed_model_blob,
      updatedAtMs: r.updated_at_ms,
    }));

  const items = [...v2Items, ...legacyItems].sort(
    (a, b) => b.updatedAtMs - a.updatedAtMs,
  );

  return {
    v2KeysConfigured: Boolean(keysRow),
    keyVersion: keysRow?.key_version ?? 0,
    adminPublicKeySpkiB64: keysRow?.admin_public_key_spki_b64 ?? null,
    wrappedAdminPrivateKeyBlob: keysRow?.wrapped_admin_private_key_blob ?? null,
    wrappedFamilyKeyForOwnerBlob:
      keysRow?.wrapped_family_key_for_owner_blob ?? null,
    items,
  };
}

// ============================================================================
// Democratic Majority Voting Engine (`B-23`)
// ============================================================================

export async function getFamilyVotingSettings(
  db: D1Database,
  familyId: string,
): Promise<{ votingQuorumMode: VotingQuorumMode; votingTtlMinutes: number }> {
  try {
    const row = await db
      .prepare(
        `SELECT voting_quorum_mode, voting_ttl_minutes
         FROM families WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<{
        voting_quorum_mode: VotingQuorumMode | null;
        voting_ttl_minutes: number | null;
      }>();
    return {
      votingQuorumMode: row?.voting_quorum_mode ?? "all",
      votingTtlMinutes: Math.min(
        1440,
        Math.max(5, Number(row?.voting_ttl_minutes ?? 30)),
      ),
    };
  } catch {
    return { votingQuorumMode: "all", votingTtlMinutes: 30 };
  }
}

export async function updateFamilyVotingSettings(
  db: D1Database,
  familyId: string,
  settings: {
    votingQuorumMode?: VotingQuorumMode;
    votingTtlMinutes?: number;
  },
): Promise<{
  votingQuorumMode: VotingQuorumMode;
  votingTtlMinutes: number;
  policyRevision: number;
}> {
  const current = await getFamilyVotingSettings(db, familyId);
  const nextMode = settings.votingQuorumMode ?? current.votingQuorumMode;
  const nextTtl = settings.votingTtlMinutes ?? current.votingTtlMinutes;

  try {
    await db
      .prepare(
        `UPDATE families
         SET voting_quorum_mode = ?, voting_ttl_minutes = ?,
             policy_revision = policy_revision + 1
         WHERE family_id = ?`,
      )
      .bind(nextMode, nextTtl, familyId)
      .run();
  } catch {
    await db
      .prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      )
      .bind(familyId)
      .run();
  }

  const revRow = await db
    .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
    .bind(familyId)
    .first<{ policy_revision: number }>();

  return {
    votingQuorumMode: nextMode,
    votingTtlMinutes: nextTtl,
    policyRevision: revRow?.policy_revision ?? 1,
  };
}

export async function createMajorityGrant(
  db: D1Database,
  params: {
    grantId: string;
    familyId: string;
    accountBlindId: string;
    bucketId: string;
    windowResetAtMs: number;
    extraPpm: number;
    e2eeReasonBlob: string | null;
    nowMs: number;
    onlineAccountBlindIds?: string[];
  },
): Promise<
  | {
      ok: true;
      grant: PendingGrantSummary;
      autoApproved: boolean;
      policyRevision: number | null;
    }
  | { ok: false; status: 409; errorCode: string }
> {
  const normalizedResetMs = normalizeWindowResetAtMs(params.windowResetAtMs);
  // The write below checks pending proposals in the same transaction as its first vote.
  if (normalizedResetMs <= params.nowMs) return {ok:false, status:409, errorCode:"grant_expired"};
  const votingCfg = await getFamilyVotingSettings(db, params.familyId);
  const ttlMs = votingCfg.votingTtlMinutes * 60_000;

  // Compute eligible voter count according to configured quorum mode
  let activeAuthorizedIds: string[] = [];
  try {
    const res = await db
      .prepare(
        `SELECT account_blind_id
         FROM family_accounts
         WHERE family_id = ?
           AND access_policy = 'authorized'
           AND status = 'active'
           AND (expires_at_ms IS NULL OR expires_at_ms > ?)`,
      )
      .bind(params.familyId, params.nowMs)
      .all<{ account_blind_id: string }>();
    activeAuthorizedIds = (res.results ?? []).map((r) => r.account_blind_id);
  } catch {
    const res = await db
      .prepare(
        `SELECT account_blind_id
         FROM family_accounts
         WHERE family_id = ? AND access_policy = 'authorized'`,
      )
      .bind(params.familyId)
      .all<{ account_blind_id: string }>();
    activeAuthorizedIds = (res.results ?? []).map((r) => r.account_blind_id);
  }

  const authorizedSet = new Set(activeAuthorizedIds);
  let eligibleVoterCount = Math.max(1, authorizedSet.size);

  if (votingCfg.votingQuorumMode === "active_24h") {
    try {
      const seenRes = await db
        .prepare(
          `SELECT account_blind_id
           FROM family_member_identities
           WHERE family_id = ? AND last_seen_window_ms >= ?`,
        )
        .bind(params.familyId, params.nowMs - 86_400_000)
        .all<{ account_blind_id: string }>();
      const active24hSet = new Set<string>([params.accountBlindId]);
      for (const r of seenRes.results ?? []) {
        if (authorizedSet.has(r.account_blind_id)) {
          active24hSet.add(r.account_blind_id);
        }
      }
      eligibleVoterCount = Math.max(1, active24hSet.size);
    } catch {
      eligibleVoterCount = Math.max(1, authorizedSet.size);
    }
  } else if (votingCfg.votingQuorumMode === "online") {
    const onlineSet = new Set<string>([params.accountBlindId]);
    for (const id of params.onlineAccountBlindIds ?? []) {
      if (authorizedSet.has(id)) {
        onlineSet.add(id);
      }
    }
    eligibleVoterCount = Math.max(1, onlineSet.size);
  }

  const weekly = /-(weekly|7d)$/i.test(params.bucketId);
  // The requester is counted as one vote. A weekly increase always needs an independent vote.
  if (weekly) eligibleVoterCount = Math.max(2, eligibleVoterCount);
  const requiredApprovals = Math.floor(eligibleVoterCount / 2) + 1;
  const timeoutCap = params.nowMs + ttlMs;
  const expiresAtMs =
    normalizedResetMs > params.nowMs
      ? Math.min(normalizedResetMs, timeoutCap)
      : timeoutCap;

  // B-23: 1-eligible-voter family immediately creates an `approved` grant!
  const autoApproved = eligibleVoterCount <= 1;
  const initialStatus: "pending" | "approved" = autoApproved
    ? "approved"
    : "pending";
  const initialDecidedAt = autoApproved ? params.nowMs : null;

  const hasVotes = await db.prepare("SELECT 1 FROM quota_grant_meta LIMIT 1").first()
    .then(() => true, err => { if (!isMissingSchemaError(err)) throw err; return false; });
  const insertStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO quota_override_grants (
           grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
           extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
         ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
           SELECT 1 FROM quota_override_grants g ${hasVotes ? "LEFT JOIN quota_grant_meta m ON m.grant_id=g.grant_id" : ""}
           WHERE g.family_id=? AND g.account_blind_id=? AND g.bucket_id=? AND g.status='pending'
             AND ABS(g.window_reset_at_ms-?)<=? AND COALESCE(${hasVotes ? "m.expires_at_ms" : "NULL"},g.created_at_ms+?)>?
         )`,
      )
      .bind(
        params.grantId,
        params.familyId,
        params.accountBlindId,
        params.bucketId,
        normalizedResetMs,
        params.extraPpm,
        initialStatus,
        params.e2eeReasonBlob,
        params.nowMs,
        initialDecidedAt,
        params.familyId, params.accountBlindId, params.bucketId, normalizedResetMs,
        quotaWindowHysteresisMs(params.bucketId), GRANT_VOTE_TIMEOUT_MS, params.nowMs,
      ),
  ];

  if (autoApproved) {
    insertStmts.push(
      db
        .prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        )
        .bind(params.familyId),
    );
  }

  if (hasVotes) insertStmts.push(
    db.prepare(`INSERT INTO quota_grant_meta (grant_id,family_id,eligible_voter_count,required_approvals,
      expires_at_ms,approve_count,reject_count,quorum_mode,updated_at_ms)
      SELECT grant_id,family_id,?,?,?,1,0,?,? FROM quota_override_grants WHERE family_id=? AND grant_id=?`)
      .bind(eligibleVoterCount,requiredApprovals,expiresAtMs,votingCfg.votingQuorumMode,params.nowMs,params.familyId,params.grantId),
    db.prepare(`INSERT INTO quota_grant_votes (grant_id,family_id,voter_account_blind_id,vote,voted_at_ms)
      SELECT grant_id,family_id,account_blind_id,'approve',? FROM quota_override_grants WHERE family_id=? AND grant_id=?`)
      .bind(params.nowMs,params.familyId,params.grantId),
  );
  const [inserted] = await db.batch(insertStmts);
  if (!inserted.meta.changes) return {ok:false,status:409,errorCode:"pending_grant_already_exists"};

  let policyRevision: number | null = null;
  if (autoApproved) {
    const revRow = await db
      .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
      .bind(params.familyId)
      .first<{ policy_revision: number }>();
    policyRevision = revRow?.policy_revision ?? 1;
  }

  return {
    ok: true,
    autoApproved,
    policyRevision,
    grant: {
      grantId: params.grantId,
      accountBlindId: params.accountBlindId,
      requesterAccountBlindId: params.accountBlindId,
      bucketId: params.bucketId,
      windowResetAtMs: normalizedResetMs,
      extraPpm: params.extraPpm,
      status: initialStatus,
      e2eeReasonBlob: params.e2eeReasonBlob,
      approveCount: 1,
      rejectCount: 0,
      requiredApprovals,
      eligibleVoterCount,
      myVote: "approve",
      expiresAtMs,
      quorumMode: votingCfg.votingQuorumMode,
      createdAtMs: params.nowMs,
    },
  };
}

export async function listGrantsWithVotes(
  db: D1Database,
  params: {
    familyId: string;
    viewerAccountBlindId?: string | null;
    pendingOnly?: boolean;
    nowMs: number;
  },
): Promise<PendingGrantSummary[]> {
  const fetchGrants = async () => {
    try {
      return await (params.pendingOnly
        ? db
            .prepare(
              `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
                      extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms, withdrawn_at_ms
               FROM quota_override_grants
               WHERE family_id = ? AND status = 'pending'
               ORDER BY created_at_ms DESC
               LIMIT 30`,
            )
            .bind(params.familyId)
        : db
            .prepare(
              `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
                      extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms, withdrawn_at_ms
               FROM quota_override_grants
               WHERE family_id = ?
               ORDER BY created_at_ms DESC
               LIMIT 50`,
            )
            .bind(params.familyId)
      ).all<QuotaOverrideGrantRow>();
    } catch {
      return await (params.pendingOnly
        ? db
            .prepare(
              `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
                      extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
               FROM quota_override_grants
               WHERE family_id = ? AND status = 'pending'
               ORDER BY created_at_ms DESC
               LIMIT 30`,
            )
            .bind(params.familyId)
        : db
            .prepare(
              `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
                      extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
               FROM quota_override_grants
               WHERE family_id = ?
               ORDER BY created_at_ms DESC
               LIMIT 50`,
            )
            .bind(params.familyId)
      ).all<QuotaOverrideGrantRow>();
    }
  };

  const grantsRes = await fetchGrants();
  const grants = grantsRes.results ?? [];
  if (grants.length === 0) return [];

  const pendingFilter = params.pendingOnly
    ? " AND grant_id IN (SELECT grant_id FROM quota_override_grants WHERE family_id=quota_grant_meta.family_id AND status='pending')" : "";
  const fetchMeta = async () => {
    try {
      return await db
        .prepare(
          `SELECT grant_id, eligible_voter_count, required_approvals, expires_at_ms,
                  approve_count, reject_count, quorum_mode
           FROM quota_grant_meta
           WHERE family_id = ?${pendingFilter}`,
        )
        .bind(params.familyId)
        .all<{
          grant_id: string;
          eligible_voter_count: number;
          required_approvals: number;
          expires_at_ms: number;
          approve_count: number;
          reject_count: number;
          quorum_mode?: VotingQuorumMode;
        }>();
    } catch {
      return await db
        .prepare(
          `SELECT grant_id, eligible_voter_count, required_approvals, expires_at_ms,
                  approve_count, reject_count
           FROM quota_grant_meta
           WHERE family_id = ?${pendingFilter}`,
        )
        .bind(params.familyId)
        .all<{
          grant_id: string;
          eligible_voter_count: number;
          required_approvals: number;
          expires_at_ms: number;
          approve_count: number;
          reject_count: number;
          quorum_mode?: VotingQuorumMode;
        }>()
        .catch(() => ({ results: [] }));
    }
  };

  const [metaRes, myVotesRes] = await Promise.all([
    fetchMeta(),
    params.viewerAccountBlindId
      ? db
          .prepare(
            `SELECT grant_id, vote
             FROM quota_grant_votes
             WHERE family_id = ? AND voter_account_blind_id = ?${pendingFilter.replace("quota_grant_meta.","quota_grant_votes.")}`,
          )
          .bind(params.familyId, params.viewerAccountBlindId)
          .all<{ grant_id: string; vote: "approve" | "reject" }>()
          .catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
  ]);

  const metaMap = new Map(
    (metaRes.results ?? []).map((m) => [m.grant_id, m]),
  );
  const myVoteMap = new Map(
    (myVotesRes.results ?? []).map((v) => [v.grant_id, v.vote]),
  );

  const out: PendingGrantSummary[] = [];
  for (const g of grants) {
    const meta = metaMap.get(g.grant_id);
    const expiresAtMs =
      meta?.expires_at_ms ?? g.created_at_ms + GRANT_VOTE_TIMEOUT_MS;
    const expired = g.status === "pending" && params.nowMs >= expiresAtMs;
    if (params.pendingOnly && expired) continue;
    const effectiveStatus: PendingGrantSummary["status"] =
      g.withdrawn_at_ms != null
        ? "withdrawn"
        : expired
          ? "expired"
          : g.status;
    out.push({
      grantId: g.grant_id,
      accountBlindId: g.account_blind_id,
      requesterAccountBlindId: g.account_blind_id,
      bucketId: g.bucket_id,
      windowResetAtMs: g.window_reset_at_ms,
      extraPpm: g.extra_ppm,
      status: effectiveStatus,
      e2eeReasonBlob: g.e2ee_reason_blob,
      approveCount: meta?.approve_count ?? (g.status === "approved" ? 1 : 0),
      rejectCount: meta?.reject_count ?? (g.status === "rejected" ? 1 : 0),
      requiredApprovals: meta?.required_approvals ?? 1,
      eligibleVoterCount: meta?.eligible_voter_count ?? 1,
      myVote: myVoteMap.get(g.grant_id) ?? null,
      expiresAtMs,
      quorumMode: meta?.quorum_mode ?? "all",
      createdAtMs: g.created_at_ms,
    });
  }
  return out;
}

export async function castMajorityGrantVote(
  db: D1Database,
  params: {
    familyId: string;
    grantId: string;
    voterAccountBlindId: string;
    vote: "approve" | "reject";
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      grant: PendingGrantSummary;
      newlyDecided: "approved" | "rejected" | null;
      policyRevision: number | null;
    }
  | { ok: false; status: 403 | 404 | 409; errorCode: string }
> {
  let voterRow: {
    access_policy: "authorized" | "restricted";
    status?: MemberStatus;
    expires_at_ms?: number | null;
  } | null = null;
  try {
    voterRow = await db
      .prepare(
        `SELECT access_policy, status, expires_at_ms
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.voterAccountBlindId)
      .first();
  } catch {
    voterRow = await db
      .prepare(
        `SELECT access_policy
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.voterAccountBlindId)
      .first();
  }

  const isActive =
    Boolean(voterRow) &&
    (voterRow!.status ?? "active") === "active" &&
    (voterRow!.expires_at_ms == null || voterRow!.expires_at_ms > params.nowMs);
  if (!voterRow || voterRow.access_policy !== "authorized" || !isActive) {
    return { ok: false, status: 403, errorCode: "account_not_authorized" };
  }

  const grantRow = await db
    .prepare(
      `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
              extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
       FROM quota_override_grants
       WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, params.grantId)
    .first<QuotaOverrideGrantRow>();

  if (!grantRow) {
    return { ok: false, status: 404, errorCode: "grant_not_found" };
  }
  if (grantRow.status !== "pending") {
    return { ok: false, status: 409, errorCode: "grant_already_decided" };
  }

  let metaRow: {
    eligible_voter_count: number;
    required_approvals: number;
    expires_at_ms: number;
    quorum_mode?: VotingQuorumMode;
  } | null = null;
  try {
    metaRow = await db
      .prepare(
        `SELECT eligible_voter_count, required_approvals, expires_at_ms, quorum_mode
         FROM quota_grant_meta
         WHERE family_id = ? AND grant_id = ?`,
      )
      .bind(params.familyId, params.grantId)
      .first();
  } catch {
    metaRow = await db
      .prepare(
        `SELECT eligible_voter_count, required_approvals, expires_at_ms
         FROM quota_grant_meta
         WHERE family_id = ? AND grant_id = ?`,
      )
      .bind(params.familyId, params.grantId)
      .first();
  }

  if (!metaRow) {
    const cntRow = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM family_accounts WHERE family_id = ? AND access_policy = 'authorized'`,
      )
      .bind(params.familyId)
      .first<{ cnt: number }>();
    const eligible = Math.max(1, Number(cntRow?.cnt ?? 1));
    metaRow = {
      eligible_voter_count: eligible,
      required_approvals: Math.floor(eligible / 2) + 1,
      expires_at_ms: grantRow.created_at_ms + GRANT_VOTE_TIMEOUT_MS,
      quorum_mode: "all",
    };
    await db
      .prepare(
        `INSERT OR IGNORE INTO quota_grant_meta (
           grant_id, family_id, eligible_voter_count, required_approvals,
           expires_at_ms, approve_count, reject_count, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, 0, 0, ?)`,
      )
      .bind(
        params.grantId,
        params.familyId,
        metaRow.eligible_voter_count,
        metaRow.required_approvals,
        metaRow.expires_at_ms,
        params.nowMs,
      )
      .run();
  }

  if (params.nowMs >= metaRow.expires_at_ms) {
    await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = 'rejected', decided_at_ms = ?
         WHERE family_id = ? AND grant_id = ? AND status = 'pending'`,
      )
      .bind(params.nowMs, params.familyId, params.grantId)
      .run();
    return { ok: false, status: 409, errorCode: "grant_expired" };
  }

  // Strict 1-person-1-vote enforced by PRIMARY KEY (grant_id, voter_account_blind_id)
  await db
    .prepare(
      `INSERT INTO quota_grant_votes (
         grant_id, family_id, voter_account_blind_id, vote, voted_at_ms
       ) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(grant_id, voter_account_blind_id) DO UPDATE SET
         vote = excluded.vote,
         voted_at_ms = excluded.voted_at_ms`,
    )
    .bind(
      params.grantId,
      params.familyId,
      params.voterAccountBlindId,
      params.vote,
      params.nowMs,
    )
    .run();

  const votesRes = await db
    .prepare(
      `SELECT voter_account_blind_id, vote
       FROM quota_grant_votes
       WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, params.grantId)
    .all<{ voter_account_blind_id: string; vote: "approve" | "reject" }>();

  let approveCount = 0;
  let rejectCount = 0;
  let nonRequesterApproved = false;
  for (const v of votesRes.results ?? []) {
    if (v.vote === "approve") {
      approveCount += 1;
      if (v.voter_account_blind_id !== grantRow.account_blind_id) {
        nonRequesterApproved = true;
      }
    } else {
      rejectCount += 1;
    }
  }

  const eligibleVoterCount = metaRow.eligible_voter_count;
  const requiredApprovals = metaRow.required_approvals;
  const majorityReached =
    approveCount >= requiredApprovals &&
    ((!/-(weekly|7d)$/i.test(grantRow.bucket_id) && eligibleVoterCount <= 1) || nonRequesterApproved);
  const majorityImpossible =
    rejectCount > eligibleVoterCount - requiredApprovals;

  let nextStatus: "pending" | "approved" | "rejected" = "pending";
  let newlyDecided: "approved" | "rejected" | null = null;
  let policyRevision: number | null = null;

  if (majorityReached) {
    nextStatus = "approved";
    newlyDecided = "approved";
  } else if (majorityImpossible) {
    nextStatus = "rejected";
    newlyDecided = "rejected";
  }

  // Optimistic lock (`WHERE status = 'pending'` + `meta.changes === 1`) (`B-23`)
  if (newlyDecided !== null) {
    const lockRes = await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = ?, decided_at_ms = ?
         WHERE family_id = ? AND grant_id = ? AND status = 'pending'`,
      )
      .bind(newlyDecided, params.nowMs, params.familyId, params.grantId)
      .run();

    if ((lockRes.meta?.changes ?? 0) !== 1) {
      return { ok: false, status: 409, errorCode: "grant_already_decided" };
    }

    const followUp: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE quota_grant_meta
           SET approve_count = ?, reject_count = ?, updated_at_ms = ?
           WHERE family_id = ? AND grant_id = ?`,
        )
        .bind(
          approveCount,
          rejectCount,
          params.nowMs,
          params.familyId,
          params.grantId,
        ),
    ];
    if (newlyDecided === "approved") {
      followUp.push(
        db
          .prepare(
            `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
          )
          .bind(params.familyId),
      );
    }
    await db.batch(followUp);

    if (newlyDecided === "approved") {
      const revRow = await db
        .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
        .bind(params.familyId)
        .first<{ policy_revision: number }>();
      policyRevision = revRow?.policy_revision ?? 1;
    }
  } else {
    await db
      .prepare(
        `UPDATE quota_grant_meta
         SET approve_count = ?, reject_count = ?, updated_at_ms = ?
         WHERE family_id = ? AND grant_id = ?`,
      )
      .bind(
        approveCount,
        rejectCount,
        params.nowMs,
        params.familyId,
        params.grantId,
      )
      .run();
  }

  return {
    ok: true,
    newlyDecided,
    policyRevision,
    grant: {
      grantId: grantRow.grant_id,
      accountBlindId: grantRow.account_blind_id,
      requesterAccountBlindId: grantRow.account_blind_id,
      bucketId: grantRow.bucket_id,
      windowResetAtMs: grantRow.window_reset_at_ms,
      extraPpm: grantRow.extra_ppm,
      status: nextStatus,
      e2eeReasonBlob: grantRow.e2ee_reason_blob,
      approveCount,
      rejectCount,
      requiredApprovals,
      eligibleVoterCount,
      myVote: params.vote,
      expiresAtMs: metaRow.expires_at_ms,
      quorumMode: metaRow.quorum_mode ?? "all",
      createdAtMs: grantRow.created_at_ms,
    },
  };
}

export async function withdrawMajorityGrant(
  db: D1Database,
  params: {
    familyId: string;
    grantId: string;
    allowedAccountBlindIds: string[];
    isAdmin: boolean;
    nowMs: number;
  },
): Promise<
  | { ok: true; grant: PendingGrantSummary }
  | { ok: false; status: 403 | 404 | 409; errorCode: string }
> {
  const grantId = params.grantId.trim().toLowerCase();
  const grantRow = await db
    .prepare(
      `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
              extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
       FROM quota_override_grants
       WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, grantId)
    .first<QuotaOverrideGrantRow>();

  if (!grantRow) {
    return { ok: false, status: 404, errorCode: "grant_not_found" };
  }
  if (
    !params.isAdmin &&
    !params.allowedAccountBlindIds.includes(grantRow.account_blind_id)
  ) {
    return { ok: false, status: 403, errorCode: "grant_withdraw_forbidden" };
  }
  if (grantRow.status !== "pending") {
    return { ok: false, status: 409, errorCode: "grant_already_decided" };
  }

  const deadline = await db.prepare(`SELECT expires_at_ms FROM quota_grant_meta WHERE family_id=? AND grant_id=?`)
    .bind(params.familyId,grantRow.grant_id).first<{expires_at_ms:number}>()
    .catch(err => { if (!isMissingSchemaError(err)) throw err; return null; });
  if (params.nowMs >= (deadline?.expires_at_ms ?? grantRow.created_at_ms + GRANT_VOTE_TIMEOUT_MS)) {
    return {ok:false,status:409,errorCode:"grant_expired"};
  }
  let changes = 0;
  try {
    const res = await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = 'rejected', decided_at_ms = ?, withdrawn_at_ms = ?
         WHERE family_id = ? AND grant_id = ? AND status = 'pending'`,
      )
      .bind(params.nowMs, params.nowMs, params.familyId, grantId)
      .run();
    changes = res.meta?.changes ?? 0;
  } catch {
    const res = await db
      .prepare(
        `UPDATE quota_override_grants
         SET status = 'rejected', decided_at_ms = ?
         WHERE family_id = ? AND grant_id = ? AND status = 'pending'`,
      )
      .bind(params.nowMs, params.familyId, grantId)
      .run();
    changes = res.meta?.changes ?? 0;
  }

  if (changes !== 1) {
    return { ok: false, status: 409, errorCode: "grant_already_decided" };
  }

  const meta = await db
    .prepare(
      `SELECT eligible_voter_count, required_approvals, expires_at_ms, approve_count, reject_count
       FROM quota_grant_meta WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, grantId)
    .first<{
      eligible_voter_count: number;
      required_approvals: number;
      expires_at_ms: number;
      approve_count: number;
      reject_count: number;
    }>()
    .catch(() => null);

  return {
    ok: true,
    grant: {
      grantId: grantRow.grant_id,
      accountBlindId: grantRow.account_blind_id,
      requesterAccountBlindId: grantRow.account_blind_id,
      bucketId: grantRow.bucket_id,
      windowResetAtMs: grantRow.window_reset_at_ms,
      extraPpm: grantRow.extra_ppm,
      status: "withdrawn",
      e2eeReasonBlob: grantRow.e2ee_reason_blob,
      approveCount: meta?.approve_count ?? 1,
      rejectCount: meta?.reject_count ?? 0,
      requiredApprovals: meta?.required_approvals ?? 1,
      eligibleVoterCount: meta?.eligible_voter_count ?? 1,
      expiresAtMs: meta?.expires_at_ms ?? grantRow.created_at_ms + GRANT_VOTE_TIMEOUT_MS,
      createdAtMs: grantRow.created_at_ms,
    },
  };
}

export async function adminDecideGrant(
  db: D1Database,
  params: {
    familyId: string;
    grantId: string;
    decision: "approved" | "rejected";
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      grant: PendingGrantSummary;
      policyRevision: number;
    }
  | { ok: false; status: 404 | 409; errorCode: string }
> {
  const grantId = params.grantId.trim().toLowerCase();
  const grantRow = await db
    .prepare(
      `SELECT grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
              extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
       FROM quota_override_grants
       WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, grantId)
    .first<QuotaOverrideGrantRow>();

  if (!grantRow) {
    return { ok: false, status: 404, errorCode: "grant_not_found" };
  }
  if (grantRow.status !== "pending") {
    return { ok: false, status: 409, errorCode: "grant_already_decided" };
  }

  const deadline = await db.prepare(`SELECT expires_at_ms FROM quota_grant_meta WHERE family_id=? AND grant_id=?`)
    .bind(params.familyId,grantRow.grant_id).first<{expires_at_ms:number}>()
    .catch(err => { if (!isMissingSchemaError(err)) throw err; return null; });
  if (params.nowMs >= (deadline?.expires_at_ms ?? grantRow.created_at_ms + GRANT_VOTE_TIMEOUT_MS)) {
    return {ok:false,status:409,errorCode:"grant_expired"};
  }
  if (params.decision === "approved" && /-(weekly|7d)$/i.test(grantRow.bucket_id)) {
    return {ok:false, status:409, errorCode:"weekly_vote_required"};
  }

  // Optimistic terminal-state guard (`WHERE status = 'pending'`) (`B-23`)
  const updateRes = await db
    .prepare(
      `UPDATE quota_override_grants
       SET status = ?, decided_at_ms = ?
       WHERE family_id = ? AND grant_id = ? AND status = 'pending'`,
    )
    .bind(params.decision, params.nowMs, params.familyId, grantId)
    .run();

  if ((updateRes.meta?.changes ?? 0) !== 1) {
    return { ok: false, status: 409, errorCode: "grant_already_decided" };
  }

  await db
    .prepare(
      `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
    )
    .bind(params.familyId)
    .run();

  await db
    .prepare(
      `UPDATE quota_grant_meta SET updated_at_ms = ? WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.nowMs, params.familyId, grantId)
    .run()
    .catch(() => {});

  const [revRow, meta] = await Promise.all([
    db
      .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
      .bind(params.familyId)
      .first<{ policy_revision: number }>(),
    db
      .prepare(
        `SELECT eligible_voter_count, required_approvals, expires_at_ms, approve_count, reject_count
         FROM quota_grant_meta WHERE family_id = ? AND grant_id = ?`,
      )
      .bind(params.familyId, grantId)
      .first<{
        eligible_voter_count: number;
        required_approvals: number;
        expires_at_ms: number;
        approve_count: number;
        reject_count: number;
      }>()
      .catch(() => null),
  ]);

  return {
    ok: true,
    policyRevision: revRow?.policy_revision ?? 1,
    grant: {
      grantId: grantRow.grant_id,
      accountBlindId: grantRow.account_blind_id,
      requesterAccountBlindId: grantRow.account_blind_id,
      bucketId: grantRow.bucket_id,
      windowResetAtMs: grantRow.window_reset_at_ms,
      extraPpm: grantRow.extra_ppm,
      status: params.decision,
      e2eeReasonBlob: grantRow.e2ee_reason_blob,
      approveCount: meta?.approve_count ?? (params.decision === "approved" ? 1 : 0),
      rejectCount: meta?.reject_count ?? (params.decision === "rejected" ? 1 : 0),
      requiredApprovals: meta?.required_approvals ?? 1,
      eligibleVoterCount: meta?.eligible_voter_count ?? 1,
      expiresAtMs: meta?.expires_at_ms ?? grantRow.created_at_ms + GRANT_VOTE_TIMEOUT_MS,
      createdAtMs: grantRow.created_at_ms,
    },
  };
}

// ============================================================================
// Standalone <=6-Member E2EE Group Chat with Authorization & Key Wraps (`B-02`, `B-03`)
// ============================================================================

export async function listChatRoomMemberIds(
  db: D1Database,
  familyId: string,
  roomId: string,
): Promise<string[]> {
  try {
    const res = await db
      .prepare(
        `SELECT account_blind_id
         FROM chat_room_members
         WHERE family_id = ? AND room_id = ?`,
      )
      .bind(familyId, roomId)
      .all<{ account_blind_id: string }>();
    return (res.results ?? []).map((r) => r.account_blind_id);
  } catch {
    return [];
  }
}

export async function listChatRoomsForAccount(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string | null;
    isAdmin: boolean;
  },
) {
  const [roomsRes, membershipsRes, familyMembersRes, wrapsRes, ecdhRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT room_id, e2ee_room_name_blob, creator_account_blind_id,
                  key_version, is_default_family_room, created_at_ms
           FROM chat_rooms
           WHERE family_id = ?
           ORDER BY is_default_family_room DESC, created_at_ms DESC
           LIMIT 32`,
        )
        .bind(params.familyId)
        .all<{
          room_id: string;
          e2ee_room_name_blob: string;
          creator_account_blind_id: string;
          key_version: number;
          is_default_family_room: number;
          created_at_ms: number;
        }>()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT room_id, account_blind_id
           FROM chat_room_members
           WHERE family_id = ?`,
        )
        .bind(params.familyId)
        .all<{ room_id: string; account_blind_id: string }>()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT account_blind_id, access_policy, e2ee_profile_blob
           FROM family_accounts
           WHERE family_id = ?
           ORDER BY role ASC, account_blind_id ASC`,
        )
        .bind(params.familyId)
        .all<{
          account_blind_id: string;
          access_policy: "authorized" | "restricted";
          e2ee_profile_blob: string | null;
        }>(),
      db
        .prepare(
          `SELECT room_id, key_version, account_blind_id, wrapped_key_blob
           FROM chat_room_key_wraps
           WHERE family_id = ?`,
        )
        .bind(params.familyId)
        .all<{
          room_id: string;
          key_version: number;
          account_blind_id: string;
          wrapped_key_blob: string;
        }>()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT account_blind_id, member_ecdh_public_jwk
           FROM family_member_identities
           WHERE family_id = ? AND member_ecdh_public_jwk IS NOT NULL`,
        )
        .bind(params.familyId)
        .all<{ account_blind_id: string; member_ecdh_public_jwk: string }>()
        .catch(() => ({ results: [] })),
    ]);

  const membersByRoom = new Map<string, string[]>();
  for (const m of membershipsRes.results ?? []) {
    const list = membersByRoom.get(m.room_id) ?? [];
    list.push(m.account_blind_id);
    membersByRoom.set(m.room_id, list);
  }

  const wrapsByRoom = new Map<
    string,
    Array<{
      keyVersion: number;
      accountBlindId: string;
      wrappedKeyBlob: string;
    }>
  >();
  const wrapCountsByRoomVersion = new Map<string, Set<string>>();
  for (const w of wrapsRes.results ?? []) {
    const rvKey = `${w.room_id}|${w.key_version}`;
    const covered = wrapCountsByRoomVersion.get(rvKey) ?? new Set<string>();
    covered.add(w.account_blind_id);
    wrapCountsByRoomVersion.set(rvKey, covered);

    if (w.account_blind_id !== params.accountBlindId) {
      continue;
    }
    const list = wrapsByRoom.get(w.room_id) ?? [];
    list.push({
      keyVersion: w.key_version,
      accountBlindId: w.account_blind_id,
      wrappedKeyBlob: w.wrapped_key_blob,
    });
    wrapsByRoom.set(w.room_id, list);
  }

  const ecdhByMember = new Map(
    (ecdhRes.results ?? []).map((e) => [
      e.account_blind_id,
      e.member_ecdh_public_jwk,
    ]),
  );

  const rooms = (roomsRes.results ?? [])
    .map((r) => {
      const memberIds = membersByRoom.get(r.room_id) ?? [];
      const isDefault = r.is_default_family_room === 1;
      const coveredAtCurrent =
        wrapCountsByRoomVersion.get(`${r.room_id}|${r.key_version}`) ?? new Set<string>();
      const needsRekey =
        !isDefault &&
        memberIds.length > 0 &&
        memberIds.some((id) => !coveredAtCurrent.has(id));
      return {
        roomId: r.room_id,
        e2eeRoomNameBlob: r.e2ee_room_name_blob,
        creatorAccountBlindId: r.creator_account_blind_id,
        keyVersion: r.key_version,
        isDefaultFamilyRoom: isDefault,
        needsRekey,
        memberAccountBlindIds: memberIds,
        roomKeyWraps: wrapsByRoom.get(r.room_id) ?? [],
        createdAtMs: r.created_at_ms,
      };
    })
    .filter((r) => {
      if (params.isAdmin && r.isDefaultFamilyRoom) return true;
      if (!params.accountBlindId) return false;
      return r.memberAccountBlindIds.includes(params.accountBlindId);
    });

  return {
    rooms,
    familyMembers: (familyMembersRes.results ?? []).map((m) => ({
      accountBlindId: m.account_blind_id,
      accessPolicy: m.access_policy,
      e2eeProfileBlob: m.e2ee_profile_blob,
      memberEcdhPublicJwk: ecdhByMember.get(m.account_blind_id) ?? null,
    })),
  };
}

function hasCompleteWraps(members: string[], wraps: ChatRoomKeyWrapItem[] = []): boolean {
  return members.length === wraps.length && members.every(id => wraps.some(w => w.accountBlindId === id && w.wrappedKeyBlob.startsWith("s1.")));
}

export async function createChatRoomInD1(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    creatorAccountBlindId: string;
    e2eeRoomNameBlob: string;
    memberAccountBlindIds: string[];
    isDefaultFamilyRoom?: boolean;
    roomKeyWraps?: ChatRoomKeyWrapItem[];
    nowMs: number;
  },
): Promise<
  | { ok: true; roomId: string; keyVersion: number; memberAccountBlindIds: string[] }
  | { ok: false; status: 400 | 403; errorCode: string }
> {
  const uniqueMembers = Array.from(
    new Set([params.creatorAccountBlindId, ...params.memberAccountBlindIds]),
  );
  if (
    uniqueMembers.length === 0 ||
    uniqueMembers.length > MAX_CHAT_ROOM_MEMBERS
  ) {
    return { ok: false, status: 400, errorCode: "room_member_limit_exceeded" };
  }

  const famRes = await db
    .prepare(`SELECT account_blind_id FROM family_accounts WHERE family_id = ?`)
    .bind(params.familyId)
    .all<{ account_blind_id: string }>();
  const validSet = new Set(
    (famRes.results ?? []).map((r) => r.account_blind_id),
  );
  for (const m of uniqueMembers) {
    if (!validSet.has(m)) {
      return { ok: false, status: 403, errorCode: "member_not_in_family" };
    }
  }

  if (params.isDefaultFamilyRoom && uniqueMembers.length !== validSet.size) {
    return { ok: false, status: 400, errorCode: "family_room_requires_all_members" };
  }
  if (!params.isDefaultFamilyRoom && !hasCompleteWraps(uniqueMembers, params.roomKeyWraps)) {
    return { ok: false, status: 400, errorCode: "room_keys_required" };
  }
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO chat_rooms (
           room_id, family_id, e2ee_room_name_blob, creator_account_blind_id,
           key_version, is_default_family_room, created_at_ms
         ) VALUES (?, ?, ?, ?, 1, ?, ?)`,
      )
      .bind(
        params.roomId,
        params.familyId,
        params.e2eeRoomNameBlob,
        params.creatorAccountBlindId,
        params.isDefaultFamilyRoom ? 1 : 0,
        params.nowMs,
      ),
  ];
  for (const memberId of uniqueMembers) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO chat_room_members (
             room_id, family_id, account_blind_id, joined_at_ms
           ) VALUES (?, ?, ?, ?)`,
        )
        .bind(params.roomId, params.familyId, memberId, params.nowMs),
    );
  }

  if (params.roomKeyWraps && params.roomKeyWraps.length > 0) {
    const wrapStmts = params.roomKeyWraps
      .filter((w) => uniqueMembers.includes(w.accountBlindId))
      .map((w) =>
        db
          .prepare(
            `INSERT OR REPLACE INTO chat_room_key_wraps (
               room_id, family_id, key_version, account_blind_id, wrapped_key_blob, created_at_ms
             ) VALUES (?, ?, 1, ?, ?, ?)`,
          )
          .bind(
            params.roomId,
            params.familyId,
            w.accountBlindId,
            w.wrappedKeyBlob,
            params.nowMs,
          ),
      );
    stmts.push(...wrapStmts);
  }
  await db.batch(stmts);

  return {
    ok: true,
    roomId: params.roomId,
    keyVersion: 1,
    memberAccountBlindIds: uniqueMembers,
  };
}

/**
 * Re-keys a private chat room (`P1-2`): allows remaining room members (or admin) to upload
 * freshly wrapped ECDH keys at `keyVersion = expectedKeyVersion + 1` so private rooms
 * recover cleanly after `removeFamilyMember()` bumps `key_version`.
 */
export async function rekeyChatRoomInD1(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    actorAccountBlindId: string;
    actorIsAdmin: boolean;
    expectedKeyVersion?: number;
    roomKeyWraps?: ChatRoomKeyWrapItem[];
    nowMs: number;
  },
): Promise<
  | { ok: true; keyVersion: number; memberAccountBlindIds: string[] }
  | { ok: false; status: 400 | 403 | 404 | 409; errorCode: string }
> {
  const roomRow = await db
    .prepare(
      `SELECT room_id, creator_account_blind_id, is_default_family_room, key_version
       FROM chat_rooms
       WHERE family_id = ? AND room_id = ?`,
    )
    .bind(params.familyId, params.roomId)
    .first<{
      room_id: string;
      is_default_family_room: number;
      creator_account_blind_id: string;
      key_version: number;
    }>();
  if (!roomRow) {
    return { ok: false, status: 404, errorCode: "room_not_found" };
  }
  if (roomRow.is_default_family_room) {
    return { ok: false, status: 400, errorCode: "family_room_members_fixed" };
  }
  const current = await listChatRoomMemberIds(db, params.familyId, params.roomId);
  if (!params.actorIsAdmin && !current.includes(params.actorAccountBlindId)) {
    return { ok: false, status: 403, errorCode: "not_room_member" };
  }
  if (params.expectedKeyVersion !== roomRow.key_version) {
    return { ok: false, status: 409, errorCode: "room_version_changed" };
  }
  if (current.length === 0) {
    return { ok: false, status: 400, errorCode: "room_has_no_members" };
  }
  if (!hasCompleteWraps(current, params.roomKeyWraps)) {
    return { ok: false, status: 400, errorCode: "room_keys_required" };
  }

  const revision = roomRow.key_version + 1;
  const change = crypto.randomUUID();
  const scope = [params.familyId, params.roomId, change];
  const guard =
    "EXISTS (SELECT 1 FROM chat_rooms WHERE family_id = ? AND room_id = ? AND membership_change_id = ?)";

  try {
    const writes: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE chat_rooms
           SET key_version = ?, membership_change_id = ?
           WHERE family_id = ? AND room_id = ? AND key_version = ?`,
        )
        .bind(revision, change, params.familyId, params.roomId, roomRow.key_version),
    ];
    for (const wrap of params.roomKeyWraps ?? []) {
      writes.push(
        db
          .prepare(
            `INSERT OR REPLACE INTO chat_room_key_wraps (
               family_id, room_id, key_version, account_blind_id, wrapped_key_blob, created_at_ms
             ) SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
          )
          .bind(
            params.familyId,
            params.roomId,
            revision,
            wrap.accountBlindId,
            wrap.wrappedKeyBlob,
            params.nowMs,
            ...scope,
          ),
      );
    }
    const [commit] = await db.batch(writes);
    if (!commit?.meta.changes) {
      return { ok: false, status: 409, errorCode: "room_version_changed" };
    }
    return { ok: true, keyVersion: revision, memberAccountBlindIds: current };
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    // Pre-0005 fallback without `membership_change_id`
    const legacyGuard =
      "EXISTS (SELECT 1 FROM chat_rooms WHERE family_id = ? AND room_id = ? AND key_version = ?)";
    const writes: D1PreparedStatement[] = [
      db
        .prepare(
          `UPDATE chat_rooms
           SET key_version = ?
           WHERE family_id = ? AND room_id = ? AND key_version = ?`,
        )
        .bind(revision, params.familyId, params.roomId, roomRow.key_version),
    ];
    for (const wrap of params.roomKeyWraps ?? []) {
      writes.push(
        db
          .prepare(
            `INSERT OR REPLACE INTO chat_room_key_wraps (
               family_id, room_id, key_version, account_blind_id, wrapped_key_blob, created_at_ms
             ) SELECT ?, ?, ?, ?, ?, ? WHERE ${legacyGuard}`,
          )
          .bind(
            params.familyId,
            params.roomId,
            revision,
            wrap.accountBlindId,
            wrap.wrappedKeyBlob,
            params.nowMs,
            params.familyId,
            params.roomId,
            revision,
          ),
      );
    }
    const [commit] = await db.batch(writes);
    if (!commit?.meta.changes) {
      return { ok: false, status: 409, errorCode: "room_version_changed" };
    }
    return { ok: true, keyVersion: revision, memberAccountBlindIds: current };
  }
}

/**
 * Enforces `B-02` membership authorization (admin or room creator only;
 * ordinary members may ONLY remove themselves), `B-03` key_version rotation on kick,
 * and `P1-2` explicit `rekey` op!
 */
export async function updateChatRoomMemberInD1(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    op: "add" | "remove" | "rekey";
    accountBlindId?: string;
    actorAccountBlindId: string;
    actorIsAdmin: boolean;
    expectedKeyVersion?: number;
    roomKeyWraps?: ChatRoomKeyWrapItem[];
    nowMs: number;
  },
): Promise<
  | { ok: true; keyVersion: number }
  | { ok: false; status: 400 | 403 | 404 | 409; errorCode: string }
> {
  if (params.op === "rekey") {
    const res = await rekeyChatRoomInD1(db, {
      familyId: params.familyId,
      roomId: params.roomId,
      actorAccountBlindId: params.actorAccountBlindId,
      actorIsAdmin: params.actorIsAdmin,
      expectedKeyVersion: params.expectedKeyVersion,
      roomKeyWraps: params.roomKeyWraps,
      nowMs: params.nowMs,
    });
    if (!res.ok) return res;
    return { ok: true, keyVersion: res.keyVersion };
  }
  const targetAccountBlindId = params.accountBlindId;
  if (!targetAccountBlindId) {
    return { ok: false, status: 400, errorCode: "account_blind_id_required" };
  }
  const roomRow = await db
    .prepare(
      `SELECT room_id, creator_account_blind_id, is_default_family_room, key_version
       FROM chat_rooms
       WHERE family_id = ? AND room_id = ?`,
    )
    .bind(params.familyId, params.roomId)
    .first<{
      room_id: string;
      is_default_family_room: number;
      creator_account_blind_id: string;
      key_version: number;
    }>();
  if (!roomRow) {
    return { ok: false, status: 404, errorCode: "room_not_found" };
  }

  // B-02 Authorization check
  const isCreator =
    roomRow.creator_account_blind_id === params.actorAccountBlindId;
  const isSelfLeave =
    params.op === "remove" &&
    targetAccountBlindId === params.actorAccountBlindId;

  if (!params.actorIsAdmin && !isCreator && !isSelfLeave) {
    return {
      ok: false,
      status: 403,
      errorCode: "chat_room_admin_or_creator_required",
    };
  }

  if (roomRow.is_default_family_room) return { ok: false, status: 400, errorCode: "family_room_members_fixed" };
  if (params.expectedKeyVersion !== roomRow.key_version) return { ok: false, status: 409, errorCode: "room_version_changed" };
  const current = await listChatRoomMemberIds(db, params.familyId, params.roomId);
  if (params.op === "add") {
    const account = await db.prepare("SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?")
      .bind(params.familyId, targetAccountBlindId).first();
    if (!account) return { ok: false, status: 403, errorCode: "member_not_in_family" };
  } else if (!current.includes(targetAccountBlindId)) {
    return { ok: false, status: 404, errorCode: "not_room_member" };
  }
  const remaining = params.op === "add" ? [...new Set([...current, targetAccountBlindId])] : current.filter(id => id !== targetAccountBlindId);
  if (remaining.length > MAX_CHAT_ROOM_MEMBERS) return { ok: false, status: 400, errorCode: "room_member_limit_exceeded" };
  if (!hasCompleteWraps(remaining, params.roomKeyWraps)) return { ok: false, status: 400, errorCode: "room_keys_required" };
  const revision = roomRow.key_version + 1;
  const change = crypto.randomUUID();
  const scope = [params.familyId, params.roomId, change];
  const guard = "EXISTS (SELECT 1 FROM chat_rooms WHERE family_id = ? AND room_id = ? AND membership_change_id = ?)";
  try {
    const writes = [
      db.prepare("UPDATE chat_rooms SET key_version = ?, membership_change_id = ? WHERE family_id = ? AND room_id = ? AND key_version = ?")
        .bind(revision, change, params.familyId, params.roomId, roomRow.key_version),
    ];
    if (params.op === "add") {
      writes.push(db.prepare("INSERT OR IGNORE INTO chat_room_members (family_id, room_id, account_blind_id, joined_at_ms) SELECT ?, ?, ?, ? WHERE " + guard)
        .bind(params.familyId, params.roomId, targetAccountBlindId, params.nowMs, ...scope));
    } else {
      for (const table of ["chat_room_members", "chat_room_key_wraps"]) {
        writes.push(db.prepare("DELETE FROM " + table + " WHERE family_id = ? AND room_id = ? AND account_blind_id = ? AND " + guard)
          .bind(params.familyId, params.roomId, targetAccountBlindId, ...scope));
      }
    }
    for (const wrap of params.roomKeyWraps ?? []) {
      writes.push(db.prepare("INSERT INTO chat_room_key_wraps (family_id, room_id, key_version, account_blind_id, wrapped_key_blob, created_at_ms) SELECT ?, ?, ?, ?, ?, ? WHERE " + guard)
        .bind(params.familyId, params.roomId, revision, wrap.accountBlindId, wrap.wrappedKeyBlob, params.nowMs, ...scope));
    }
    const [commit] = await db.batch(writes);
    if (!commit?.meta.changes) return { ok: false, status: 409, errorCode: "room_version_changed" };
    return { ok: true, keyVersion: revision };
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    // Pre-0005 fallback without `membership_change_id`
    const legacyScope = [params.familyId, params.roomId, revision];
    const legacyGuard = "EXISTS (SELECT 1 FROM chat_rooms WHERE family_id = ? AND room_id = ? AND key_version = ?)";
    const writes = [
      db.prepare("UPDATE chat_rooms SET key_version = ? WHERE family_id = ? AND room_id = ? AND key_version = ?")
        .bind(revision, params.familyId, params.roomId, roomRow.key_version),
    ];
    if (params.op === "add") {
      writes.push(db.prepare("INSERT OR IGNORE INTO chat_room_members (family_id, room_id, account_blind_id, joined_at_ms) SELECT ?, ?, ?, ? WHERE " + legacyGuard)
        .bind(params.familyId, params.roomId, targetAccountBlindId, params.nowMs, ...legacyScope));
    } else {
      for (const table of ["chat_room_members", "chat_room_key_wraps"]) {
        writes.push(db.prepare("DELETE FROM " + table + " WHERE family_id = ? AND room_id = ? AND account_blind_id = ? AND " + legacyGuard)
          .bind(params.familyId, params.roomId, targetAccountBlindId, ...legacyScope));
      }
    }
    for (const wrap of params.roomKeyWraps ?? []) {
      writes.push(db.prepare("INSERT INTO chat_room_key_wraps (family_id, room_id, key_version, account_blind_id, wrapped_key_blob, created_at_ms) SELECT ?, ?, ?, ?, ?, ? WHERE " + legacyGuard)
        .bind(params.familyId, params.roomId, revision, wrap.accountBlindId, wrap.wrappedKeyBlob, params.nowMs, ...legacyScope));
    }
    const [commit] = await db.batch(writes);
    if (!commit?.meta.changes) return { ok: false, status: 409, errorCode: "room_version_changed" };
    return { ok: true, keyVersion: revision };
  }
}

export async function listChatMessagesInD1(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    viewerAccountBlindId: string | null;
    isAdmin: boolean;
    limit?: number;
  },
): Promise<
  | {
      ok: true;
      keyVersion: number;
      messages: Array<{
        keyVersion: number | null;
        msgId: string;
        roomId: string;
        senderAccountBlindId: string;
        msgKind: "text" | "quota_card" | "grant_ref";
        e2eeBodyBlob: string;
        sentAtMs: number;
      }>;
    }
  | { ok: false; status: 403 | 404; errorCode: string }
> {
  const room = await db
    .prepare(
      `SELECT room_id, is_default_family_room, key_version
       FROM chat_rooms WHERE family_id = ? AND room_id = ?`,
    )
    .bind(params.familyId, params.roomId)
    .first<{
      room_id: string;
      is_default_family_room: number;
      key_version: number;
    }>();
  if (!room) {
    return { ok: false, status: 404, errorCode: "room_not_found" };
  }

  if (!params.isAdmin || !room.is_default_family_room) {
    if (!params.viewerAccountBlindId) {
      return { ok: false, status: 403, errorCode: "seat_claim_required" };
    }
    const mem = await db
      .prepare(
        `SELECT account_blind_id FROM chat_room_members WHERE family_id = ? AND room_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.roomId, params.viewerAccountBlindId)
      .first<{ account_blind_id: string }>();
    if (!mem) {
      return { ok: false, status: 403, errorCode: "not_room_member" };
    }
  }

  const lim = Math.min(100, Math.max(1, Math.floor(params.limit ?? 50)));
  let rawRows: Array<{
    key_version: number | null;
    msg_id: string;
    room_id: string;
    sender_account_blind_id: string;
    msg_kind: "text" | "quota_card" | "grant_ref";
    e2ee_body_blob: string;
    sent_at_ms: number;
  }> = [];
  try {
    const res = await db
      .prepare(
        `SELECT msg_id, room_id, sender_account_blind_id, msg_kind, e2ee_body_blob, sent_at_ms, key_version
         FROM chat_messages
         WHERE family_id = ? AND room_id = ?
         ORDER BY sent_at_ms DESC
         LIMIT ?`,
      )
      .bind(params.familyId, params.roomId, lim)
      .all<{
        key_version: number | null;
        msg_id: string;
        room_id: string;
        sender_account_blind_id: string;
        msg_kind: "text" | "quota_card" | "grant_ref";
        e2ee_body_blob: string;
        sent_at_ms: number;
      }>();
    rawRows = res.results ?? [];
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    const legacy = await db
      .prepare(
        `SELECT msg_id, room_id, sender_account_blind_id, msg_kind, e2ee_body_blob, sent_at_ms
         FROM chat_messages
         WHERE family_id = ? AND room_id = ?
         ORDER BY sent_at_ms DESC
         LIMIT ?`,
      )
      .bind(params.familyId, params.roomId, lim)
      .all<{
        msg_id: string;
        room_id: string;
        sender_account_blind_id: string;
        msg_kind: "text" | "quota_card" | "grant_ref";
        e2ee_body_blob: string;
        sent_at_ms: number;
      }>();
    rawRows = (legacy.results ?? []).map((r) => ({ ...r, key_version: null }));
  }

  const messages = rawRows
    .map((m) => ({
      keyVersion: m.key_version,
      msgId: m.msg_id,
      roomId: m.room_id,
      senderAccountBlindId: m.sender_account_blind_id,
      msgKind: m.msg_kind,
      e2eeBodyBlob: m.e2ee_body_blob,
      sentAtMs: m.sent_at_ms,
    }))
    .reverse();

  return { ok: true, keyVersion: room.key_version, messages };
}

export async function insertChatMessageAndPrune(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    keyVersion?: number;
    msgId: string;
    senderAccountBlindId: string;
    msgKind: "text" | "quota_card" | "grant_ref";
    e2eeBodyBlob: string;
    sentAtMs: number;
    nowMs: number;
  },
): Promise<
  | { ok: true; msgId: string; memberAccountBlindIds: string[] }
  | { ok: false; status: 403 | 404 | 409; errorCode: string }
> {
  const members = await listChatRoomMemberIds(
    db,
    params.familyId,
    params.roomId,
  );
  if (!members.includes(params.senderAccountBlindId)) {
    return { ok: false, status: 403, errorCode: "not_room_member" };
  }

  const cutoffMs = params.nowMs - CHAT_RETENTION_MS;
  const pruneStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `DELETE FROM chat_messages
         WHERE family_id = ? AND room_id = ? AND sent_at_ms < ?`,
      )
      .bind(params.familyId, params.roomId, cutoffMs),
    db
      .prepare(
        `DELETE FROM chat_messages
         WHERE family_id = ? AND room_id = ? AND msg_id NOT IN (
           SELECT msg_id FROM chat_messages
           WHERE family_id = ? AND room_id = ?
           ORDER BY sent_at_ms DESC
           LIMIT ?
         )`,
      )
      .bind(
        params.familyId,
        params.roomId,
        params.familyId,
        params.roomId,
        MAX_CHAT_MESSAGES_PER_ROOM,
      ),
  ];

  let insert: D1Result<unknown> | undefined;
  try {
    [insert] = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO chat_messages (
             msg_id, room_id, family_id, sender_account_blind_id,
             msg_kind, e2ee_body_blob, sent_at_ms, key_version
           ) SELECT ?, ?, ?, ?, ?, ?, ?, r.key_version FROM chat_rooms r
             WHERE r.family_id = ? AND r.room_id = ? AND (r.key_version = ? OR (r.is_default_family_room = 1 AND ? IS NULL))
               AND EXISTS (SELECT 1 FROM chat_room_members WHERE room_id = r.room_id AND account_blind_id = ?)
               AND (r.is_default_family_room = 1 OR EXISTS (SELECT 1 FROM chat_room_key_wraps WHERE room_id = r.room_id AND key_version = r.key_version AND account_blind_id = ?))`,
        )
        .bind(
          params.msgId,
          params.roomId,
          params.familyId,
          params.senderAccountBlindId,
          params.msgKind,
          params.e2eeBodyBlob,
          params.sentAtMs,
          params.familyId,
          params.roomId,
          params.keyVersion ?? null,
          params.keyVersion ?? null,
          params.senderAccountBlindId,
          params.senderAccountBlindId,
        ),
      ...pruneStmts,
    ]);
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
    // Pre-0005 fallback without `chat_messages.key_version`
    [insert] = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO chat_messages (
             msg_id, room_id, family_id, sender_account_blind_id,
             msg_kind, e2ee_body_blob, sent_at_ms
           ) SELECT ?, ?, ?, ?, ?, ?, ? FROM chat_rooms r
             WHERE r.family_id = ? AND r.room_id = ? AND (r.key_version = ? OR (r.is_default_family_room = 1 AND ? IS NULL))
               AND EXISTS (SELECT 1 FROM chat_room_members WHERE room_id = r.room_id AND account_blind_id = ?)
               AND (r.is_default_family_room = 1 OR EXISTS (SELECT 1 FROM chat_room_key_wraps WHERE room_id = r.room_id AND key_version = r.key_version AND account_blind_id = ?))`,
        )
        .bind(
          params.msgId,
          params.roomId,
          params.familyId,
          params.senderAccountBlindId,
          params.msgKind,
          params.e2eeBodyBlob,
          params.sentAtMs,
          params.familyId,
          params.roomId,
          params.keyVersion ?? null,
          params.keyVersion ?? null,
          params.senderAccountBlindId,
          params.senderAccountBlindId,
        ),
      ...pruneStmts,
    ]);
  }

  if (!insert?.meta.changes) return { ok: false, status: 409, errorCode: "room_version_changed" };
  return { ok: true, msgId: params.msgId, memberAccountBlindIds: members };
}

// ============================================================================
// E2EE Family Lifecycle Ledger & Covenant (Opaque v1.* Ciphertexts ONLY)
// ============================================================================

export async function getFamilyLedgerBlobs(
  db: D1Database,
  familyId: string,
): Promise<{
  e2eeLedgerBlob: string | null;
  e2eeCovenantBlob: string | null;
  e2eeFamilyNameBlob: string | null;
}> {
  try {
    const row = await db
      .prepare(
        `SELECT e2ee_ledger_blob, e2ee_covenant_blob, e2ee_family_name_blob
         FROM families
         WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<{
        e2ee_ledger_blob: string | null;
        e2ee_covenant_blob: string | null;
        e2ee_family_name_blob: string | null;
      }>();
    return {
      e2eeLedgerBlob: row?.e2ee_ledger_blob ?? null,
      e2eeCovenantBlob: row?.e2ee_covenant_blob ?? null,
      e2eeFamilyNameBlob: row?.e2ee_family_name_blob ?? null,
    };
  } catch {
    return {
      e2eeLedgerBlob: null,
      e2eeCovenantBlob: null,
      e2eeFamilyNameBlob: null,
    };
  }
}

export async function updateFamilyLedgerBlobs(
  db: D1Database,
  familyId: string,
  blobs: {
    e2eeLedgerBlob?: string | null;
    e2eeCovenantBlob?: string | null;
    e2eeFamilyNameBlob?: string | null;
  },
): Promise<{ ok: true } | { ok: false; errorCode: string }> {
  const existing = await getFamilyLedgerBlobs(db, familyId);
  const nextLedger =
    blobs.e2eeLedgerBlob !== undefined
      ? blobs.e2eeLedgerBlob
      : existing.e2eeLedgerBlob;
  const nextCovenant =
    blobs.e2eeCovenantBlob !== undefined
      ? blobs.e2eeCovenantBlob
      : existing.e2eeCovenantBlob;
  const nextName =
    blobs.e2eeFamilyNameBlob !== undefined
      ? blobs.e2eeFamilyNameBlob
      : existing.e2eeFamilyNameBlob;

  try {
    await db
      .prepare(
        `UPDATE families
         SET e2ee_ledger_blob = ?, e2ee_covenant_blob = ?, e2ee_family_name_blob = ?
         WHERE family_id = ?`,
      )
      .bind(nextLedger, nextCovenant, nextName, familyId)
      .run();
    return { ok: true };
  } catch {
    return { ok: false, errorCode: "migration_0003_required" };
  }
}

// ============================================================================
// Dynamic Versioned Price Catalog (`B-44`) & Pool Calibration Persistence (`B-12`)
// ============================================================================

export async function getPriceCatalogForFamily(
  db: D1Database,
  familyId: string,
): Promise<{
  priceCatalogVersion: number;
  entries: Array<
    PriceCatalogWireItem & {
      bucketGroup: "gemini" | "3p" | "argon";
      isFlagshipFallback: boolean;
      inMicroPer1M: number;
      outMicroPer1M: number;
      cacheReadMicroPer1M: number;
      cacheWriteMicroPer1M: number;
    }
  >;
  wireCatalog: PriceCatalogWireItem[];
}> {
  let version = 1;
  try {
    const fRow = await db
      .prepare(`SELECT price_catalog_version FROM families WHERE family_id = ?`)
      .bind(familyId)
      .first<{ price_catalog_version: number }>();
    version = Number(fRow?.price_catalog_version ?? 1);
  } catch {
    version = 1;
  }

  const rowsRes = await db
    .prepare(
      `SELECT model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
              in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
       FROM price_catalog
       ORDER BY bucket_group ASC, model_pattern ASC, effective_from_ms DESC`,
    )
    .all<PriceCatalogDbRow>();

  const rows = rowsRes.results ?? [];
  const entries = rows.map((r) => ({
    modelPattern: r.model_pattern,
    familyBucket: r.bucket_group,
    bucketGroup: r.bucket_group,
    isFlagshipFallback: r.is_flagship_fallback === 1,
    inputPerM: r.in_micro_per_1m / 1_000_000,
    outputPerM: r.out_micro_per_1m / 1_000_000,
    cacheReadPerM: r.cache_read_micro_per_1m / 1_000_000,
    cacheWritePerM: r.cache_write_micro_per_1m / 1_000_000,
    inMicroPer1M: r.in_micro_per_1m,
    outMicroPer1M: r.out_micro_per_1m,
    cacheReadMicroPer1M: r.cache_read_micro_per_1m,
    cacheWriteMicroPer1M: r.cache_write_micro_per_1m,
    effectiveFromMs: r.effective_from_ms,
  }));

  const wireCatalog: PriceCatalogWireItem[] = entries.map((e) => ({
    modelPattern: e.modelPattern,
    familyBucket: e.familyBucket,
    inputPerM: e.inputPerM,
    outputPerM: e.outputPerM,
    cacheReadPerM: e.cacheReadPerM,
    cacheWritePerM: e.cacheWritePerM,
    effectiveFromMs: e.effectiveFromMs,
  }));

  return { priceCatalogVersion: version, entries, wireCatalog };
}

export async function upsertPriceCatalogEntries(
  db: D1Database,
  familyId: string,
  entries: Array<{
    modelPattern: string;
    effectiveFromMs: number;
    bucketGroup?: "gemini" | "3p" | "argon";
    familyBucket?: "gemini" | "3p" | "argon";
    isFlagshipFallback: boolean;
    inMicroPer1M?: number;
    outMicroPer1M?: number;
    cacheReadMicroPer1M?: number;
    cacheWriteMicroPer1M?: number;
    inputPerM?: number;
    outputPerM?: number;
    cacheReadPerM?: number;
    cacheWritePerM?: number;
  }>,
): Promise<{ priceCatalogVersion: number; policyRevision: number }> {
  const stmts: D1PreparedStatement[] = entries.map((e) => {
    const group = e.bucketGroup ?? e.familyBucket ?? "3p";
    const inMicro =
      e.inMicroPer1M ?? Math.round((e.inputPerM ?? 0) * 1_000_000);
    const outMicro =
      e.outMicroPer1M ?? Math.round((e.outputPerM ?? 0) * 1_000_000);
    const crMicro =
      e.cacheReadMicroPer1M ?? Math.round((e.cacheReadPerM ?? 0) * 1_000_000);
    const cwMicro =
      e.cacheWriteMicroPer1M ?? Math.round((e.cacheWritePerM ?? 0) * 1_000_000);

    return db
      .prepare(
        `INSERT OR REPLACE INTO price_catalog (
           model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
           in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        e.modelPattern.trim().toLowerCase(),
        e.effectiveFromMs,
        group,
        e.isFlagshipFallback ? 1 : 0,
        inMicro,
        outMicro,
        crMicro,
        cwMicro,
      );
  });

  await db.batch(stmts);
  await recordManualPriceOverridePatterns(
    db,
    entries.map((e) => e.modelPattern),
  );

  try {
    // Global `price_catalog` changed: bump ALL hosted families so no DO serves stale calibration buffers.
    await db
      .prepare(
        `UPDATE families
         SET price_catalog_version = price_catalog_version + 1,
             policy_revision = policy_revision + 1`,
      )
      .run();
  } catch {
    await db
      .prepare(`UPDATE families SET policy_revision = policy_revision + 1`)
      .run();
  }

  let priceCatalogVersion = 1;
  let policyRevision = 1;
  try {
    const row = await db
      .prepare(
        `SELECT price_catalog_version, policy_revision FROM families WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<{ price_catalog_version: number; policy_revision: number }>();
    priceCatalogVersion = row?.price_catalog_version ?? 1;
    policyRevision = row?.policy_revision ?? 1;
  } catch {
    const row = await db
      .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
      .bind(familyId)
      .first<{ policy_revision: number }>();
    policyRevision = row?.policy_revision ?? 1;
  }

  return { priceCatalogVersion, policyRevision };
}

export async function upsertPoolCalibration(
  db: D1Database,
  params: {
    familyId: string;
    bucketId: string;
    medianFullPoolMicroUsd: number;
    sampleCount: number;
    unattributedDriftStreak?: number;
    manualOverride?: boolean;
    calibrationMode?: CalibrationMode;
    priorCycleUsdPerPct?: number | null;
    lastVerifiedThroughAtMs?: number;
    priceCatalogVersion?: number;
    nowMs: number;
  },
): Promise<void> {
  const isManual = params.manualOverride === true ? 1 : 0;
  const calMode: CalibrationMode =
    params.calibrationMode ??
    (isManual === 1
      ? "manual_override"
      : params.sampleCount >= 4
        ? "solo_verified"
        : "provisional_default");
  try {
    if (isManual === 1) {
      await db
        .prepare(
          `INSERT INTO pool_calibrations (
             family_id, bucket_id, median_full_pool_micro_usd, sample_count,
             unattributed_drift_streak, manual_override, prior_cycle_usd_per_pct,
             calibration_mode, last_verified_through_at_ms, price_catalog_version,
             updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, bucket_id) DO UPDATE SET
             median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
             sample_count = excluded.sample_count,
             unattributed_drift_streak = COALESCE(?, pool_calibrations.unattributed_drift_streak),
             manual_override = 1,
             prior_cycle_usd_per_pct = COALESCE(excluded.prior_cycle_usd_per_pct, pool_calibrations.prior_cycle_usd_per_pct),
             calibration_mode = 'manual_override',
             last_verified_through_at_ms = MAX(pool_calibrations.last_verified_through_at_ms, excluded.last_verified_through_at_ms),
             price_catalog_version = CASE WHEN excluded.price_catalog_version > 0 THEN excluded.price_catalog_version ELSE pool_calibrations.price_catalog_version END,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.bucketId,
          params.medianFullPoolMicroUsd,
          params.sampleCount,
          params.unattributedDriftStreak ?? 0,
          params.priorCycleUsdPerPct ?? null,
          calMode,
          params.lastVerifiedThroughAtMs ?? 0,
          params.priceCatalogVersion ?? 0,
          params.nowMs,
          params.unattributedDriftStreak ?? null,
        )
        .run();
      return;
    } else {
      await db
        .prepare(
          `INSERT INTO pool_calibrations (
             family_id, bucket_id, median_full_pool_micro_usd, sample_count,
             unattributed_drift_streak, manual_override, prior_cycle_usd_per_pct,
             calibration_mode, last_verified_through_at_ms, price_catalog_version,
             updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, bucket_id) DO UPDATE SET
             median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
             sample_count = excluded.sample_count,
             unattributed_drift_streak = COALESCE(?, pool_calibrations.unattributed_drift_streak),
             prior_cycle_usd_per_pct = COALESCE(excluded.prior_cycle_usd_per_pct, pool_calibrations.prior_cycle_usd_per_pct),
             calibration_mode = excluded.calibration_mode,
             last_verified_through_at_ms = MAX(pool_calibrations.last_verified_through_at_ms, excluded.last_verified_through_at_ms),
             price_catalog_version = CASE WHEN excluded.price_catalog_version > 0 THEN excluded.price_catalog_version ELSE pool_calibrations.price_catalog_version END,
             updated_at_ms = excluded.updated_at_ms
           WHERE COALESCE(pool_calibrations.manual_override, 0) = 0`,
        )
        .bind(
          params.familyId,
          params.bucketId,
          params.medianFullPoolMicroUsd,
          params.sampleCount,
          params.unattributedDriftStreak ?? 0,
          params.priorCycleUsdPerPct ?? null,
          calMode,
          params.lastVerifiedThroughAtMs ?? 0,
          params.priceCatalogVersion ?? 0,
          params.nowMs,
          params.unattributedDriftStreak ?? null,
        )
        .run();
      return;
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) return;
  }
  try {
    if (isManual === 1) {
      await db
        .prepare(
          `INSERT INTO pool_calibrations (
             family_id, bucket_id, median_full_pool_micro_usd, sample_count,
             unattributed_drift_streak, manual_override, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(family_id, bucket_id) DO UPDATE SET
             median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
             sample_count = excluded.sample_count,
             unattributed_drift_streak = COALESCE(?, pool_calibrations.unattributed_drift_streak),
             manual_override = 1,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.bucketId,
          params.medianFullPoolMicroUsd,
          params.sampleCount,
          params.unattributedDriftStreak ?? 0,
          params.nowMs,
          params.unattributedDriftStreak ?? null,
        )
        .run();
    } else {
      await db
        .prepare(
          `INSERT INTO pool_calibrations (
             family_id, bucket_id, median_full_pool_micro_usd, sample_count,
             unattributed_drift_streak, manual_override, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, 0, ?)
           ON CONFLICT(family_id, bucket_id) DO UPDATE SET
             median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
             sample_count = excluded.sample_count,
             unattributed_drift_streak = COALESCE(?, pool_calibrations.unattributed_drift_streak),
             updated_at_ms = excluded.updated_at_ms
           WHERE COALESCE(pool_calibrations.manual_override, 0) = 0`,
        )
        .bind(
          params.familyId,
          params.bucketId,
          params.medianFullPoolMicroUsd,
          params.sampleCount,
          params.unattributedDriftStreak ?? 0,
          params.nowMs,
          params.unattributedDriftStreak ?? null,
        )
        .run();
    }
  } catch (err) {
    if (!isMissingSchemaError(err)) return;
    await db
      .prepare(
        `INSERT INTO pool_calibrations (
           family_id, bucket_id, median_full_pool_micro_usd, sample_count,
           unattributed_drift_streak, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(family_id, bucket_id) DO UPDATE SET
           median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
           sample_count = excluded.sample_count,
           unattributed_drift_streak = COALESCE(?, pool_calibrations.unattributed_drift_streak),
           updated_at_ms = excluded.updated_at_ms`,
      )
      .bind(
        params.familyId,
        params.bucketId,
        params.medianFullPoolMicroUsd,
        params.sampleCount,
        params.unattributedDriftStreak ?? 0,
        params.nowMs,
        params.unattributedDriftStreak ?? null,
      )
      .run()
      .catch(() => {});
  }
}

export async function clearPoolCalibrationOverride(
  db: D1Database,
  params: {
    familyId: string;
    bucketId: string;
    autoMedianFullPoolMicroUsd?: number | null;
    autoSampleCount?: number;
    nowMs: number;
  },
): Promise<void> {
  if (
    typeof params.autoMedianFullPoolMicroUsd === "number" &&
    params.autoMedianFullPoolMicroUsd > 0 &&
    (params.autoSampleCount ?? 0) >= 4
  ) {
    try {
      await db
        .prepare(
          `INSERT INTO pool_calibrations (
             family_id, bucket_id, median_full_pool_micro_usd, sample_count,
             unattributed_drift_streak, manual_override, updated_at_ms
           ) VALUES (?, ?, ?, ?, 0, 0, ?)
           ON CONFLICT(family_id, bucket_id) DO UPDATE SET
             median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
             sample_count = excluded.sample_count,
             manual_override = 0,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .bind(
          params.familyId,
          params.bucketId,
          params.autoMedianFullPoolMicroUsd,
          params.autoSampleCount ?? 0,
          params.nowMs,
        )
        .run();
      return;
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
    await upsertPoolCalibration(db, {
      familyId: params.familyId,
      bucketId: params.bucketId,
      medianFullPoolMicroUsd: params.autoMedianFullPoolMicroUsd,
      sampleCount: params.autoSampleCount ?? 0,
      nowMs: params.nowMs,
    });
    return;
  }

  await db
    .prepare(
      `DELETE FROM pool_calibrations WHERE family_id = ? AND bucket_id = ?`,
    )
    .bind(params.familyId, params.bucketId)
    .run()
    .catch(() => {});
}

// ============================================================================
// Zero-PII Notification Webhooks CRUD & Hardened Multi-Platform Dispatch
// (`generic`, `telegram`, `feishu`, `dingtalk`, `wecom`, `discord`)
// ============================================================================

function parseEventsJson(raw: string): WebhookEventType[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as WebhookEventType[]) : [];
  } catch {
    return [];
  }
}

function shouldEncryptWebhookUrl(channelType: WebhookChannelType, url: string): boolean {
  if (channelType !== "generic") return true;
  return /\/bot[^/]+\/|[?&](?:access_token|key|token)=/i.test(url);
}

function webhookUrlAad(familyId: string, webhookId: string): string {
  return `wh-url:${familyId}:${webhookId}`;
}

function webhookSecretAad(familyId: string, webhookId: string): string {
  return `wh-sec:${familyId}:${webhookId}`;
}

export async function listFamilyWebhooks(
  db: D1Database,
  familyId: string,
  env?: Partial<Env>,
) {
  try {
    const res = await db
      .prepare(
        `SELECT webhook_id, channel_type, label, target_url,
                CASE WHEN secret_token IS NOT NULL AND secret_token != '' THEN 1 ELSE 0 END AS has_secret,
                events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
         FROM family_notification_webhooks
         WHERE family_id = ?
         ORDER BY created_at_ms DESC`,
      )
      .bind(familyId)
      .all<{
        webhook_id: string;
        channel_type: WebhookChannelType;
        label: string;
        target_url: string;
        has_secret: number;
        events_json: string;
        enabled: number;
        cooldown_sec: number;
        last_sent_at_ms: number | null;
        created_at_ms: number;
        updated_at_ms: number;
      }>();

    const rows = res.results ?? [];
    const out = [];
    for (const r of rows) {
      const decryptedUrl =
        (await decryptServerSecret(
          env,
          r.target_url,
          webhookUrlAad(familyId, r.webhook_id),
        )) ?? r.target_url;
      out.push({
        webhookId: r.webhook_id,
        channelType: r.channel_type,
        label: r.label,
        targetUrl: maskWebhookTargetUrl(r.channel_type, decryptedUrl),
        hasSecret: r.has_secret === 1,
        events: parseEventsJson(r.events_json),
        enabled: r.enabled === 1,
        cooldownSec: r.cooldown_sec,
        lastSentAtMs: r.last_sent_at_ms,
        createdAtMs: r.created_at_ms,
        updatedAtMs: r.updated_at_ms,
      });
    }
    return out;
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }
}

export async function createFamilyWebhook(
  db: D1Database,
  params: {
    familyId: string;
    webhookId: string;
    channelType: WebhookChannelType;
    label: string;
    targetUrl: string;
    secretToken?: string | null;
    events: WebhookEventType[];
    enabled: boolean;
    cooldownSec: number;
    nowMs: number;
  },
  env?: Partial<Env>,
): Promise<
  | { ok: true; webhookId: string; targetUrl: string }
  | { ok: false; status: 400; errorCode: string }
> {
  const urlCheck = validateWebhookTargetUrl(params.targetUrl, {
    blockedHosts: [env?.DASHBOARD_HOST, env?.AGENT_API_HOST],
  });
  if (!urlCheck.ok) {
    return { ok: false, status: 400, errorCode: urlCheck.error };
  }

  const cntRow = await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM family_notification_webhooks WHERE family_id = ?`,
    )
    .bind(params.familyId)
    .first<{ cnt: number }>();
  if (Number(cntRow?.cnt ?? 0) >= MAX_WEBHOOKS_PER_FAMILY) {
    return { ok: false, status: 400, errorCode: "webhook_limit_exceeded" };
  }

  const storedUrl = shouldEncryptWebhookUrl(
    params.channelType,
    urlCheck.normalizedUrl,
  )
    ? ((await encryptServerSecret(
        env,
        urlCheck.normalizedUrl,
        webhookUrlAad(params.familyId, params.webhookId),
      )) ?? urlCheck.normalizedUrl)
    : urlCheck.normalizedUrl;
  const storedSecret = await encryptServerSecret(
    env,
    params.secretToken ?? null,
    webhookSecretAad(params.familyId, params.webhookId),
  );

  const uniqueEvents = Array.from(new Set(params.events));
  try {
    await db
      .prepare(
        `INSERT INTO family_notification_webhooks (
           webhook_id, family_id, channel_type, label, target_url, secret_token,
           events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      )
      .bind(
        params.webhookId,
        params.familyId,
        params.channelType,
        params.label.trim(),
        storedUrl,
        storedSecret,
        JSON.stringify(uniqueEvents),
        params.enabled ? 1 : 0,
        params.cooldownSec,
        params.nowMs,
        params.nowMs,
      )
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/CHECK constraint/i.test(msg)) {
      return { ok: false, status: 400, errorCode: "migration_0006_required" };
    }
    throw err;
  }

  return {
    ok: true,
    webhookId: params.webhookId,
    targetUrl: maskWebhookTargetUrl(params.channelType, urlCheck.normalizedUrl),
  };
}

export async function updateFamilyWebhook(
  db: D1Database,
  params: {
    familyId: string;
    webhookId: string;
    patch: {
      channelType?: WebhookChannelType;
      label?: string;
      targetUrl?: string;
      secretToken?: string | null;
      events?: WebhookEventType[];
      enabled?: boolean;
      cooldownSec?: number;
    };
    nowMs: number;
  },
  env?: Partial<Env>,
): Promise<{ ok: true } | { ok: false; status: 400 | 404; errorCode: string }> {
  const existing = await db
    .prepare(
      `SELECT webhook_id, channel_type, label, target_url, secret_token,
              events_json, enabled, cooldown_sec
       FROM family_notification_webhooks
       WHERE family_id = ? AND webhook_id = ?`,
    )
    .bind(params.familyId, params.webhookId)
    .first<FamilyWebhookRow>();
  if (!existing) {
    return { ok: false, status: 404, errorCode: "webhook_not_found" };
  }

  const nextChannel = params.patch.channelType ?? existing.channel_type;
  let nextUrl = existing.target_url;
  if (params.patch.targetUrl !== undefined) {
    const check = validateWebhookTargetUrl(params.patch.targetUrl, {
      blockedHosts: [env?.DASHBOARD_HOST, env?.AGENT_API_HOST],
    });
    if (!check.ok) {
      return { ok: false, status: 400, errorCode: check.error };
    }
    nextUrl = shouldEncryptWebhookUrl(nextChannel, check.normalizedUrl)
      ? ((await encryptServerSecret(
          env,
          check.normalizedUrl,
          webhookUrlAad(params.familyId, params.webhookId),
        )) ?? check.normalizedUrl)
      : check.normalizedUrl;
  }

  const nextLabel = params.patch.label?.trim() ?? existing.label;
  const nextSecret =
    params.patch.secretToken !== undefined
      ? await encryptServerSecret(
          env,
          params.patch.secretToken,
          webhookSecretAad(params.familyId, params.webhookId),
        )
      : existing.secret_token;
  const nextEventsJson =
    params.patch.events !== undefined
      ? JSON.stringify(Array.from(new Set(params.patch.events)))
      : existing.events_json;
  const nextEnabled =
    params.patch.enabled !== undefined
      ? params.patch.enabled
        ? 1
        : 0
      : existing.enabled;
  const nextCooldown = params.patch.cooldownSec ?? existing.cooldown_sec;

  try {
    await db
      .prepare(
        `UPDATE family_notification_webhooks
         SET channel_type = ?, label = ?, target_url = ?, secret_token = ?,
             events_json = ?, enabled = ?, cooldown_sec = ?, updated_at_ms = ?
         WHERE family_id = ? AND webhook_id = ?`,
      )
      .bind(
        nextChannel,
        nextLabel,
        nextUrl,
        nextSecret,
        nextEventsJson,
        nextEnabled,
        nextCooldown,
        params.nowMs,
        params.familyId,
        params.webhookId,
      )
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/CHECK constraint/i.test(msg)) {
      return { ok: false, status: 400, errorCode: "migration_0006_required" };
    }
    throw err;
  }

  return { ok: true };
}

export async function deleteFamilyWebhook(
  db: D1Database,
  familyId: string,
  webhookId: string,
): Promise<boolean> {
  try {
    const res = await db
      .prepare(
        `DELETE FROM family_notification_webhooks WHERE family_id = ? AND webhook_id = ?`,
      )
      .bind(familyId, webhookId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  } catch (err) {
    if (isMissingSchemaError(err)) return false;
    throw err;
  }
}

export async function dispatchZeroPiiWebhooks(
  env: Env,
  event: ZeroPiiWebhookEvent,
  opts?: { webhookId?: string; bypassCooldown?: boolean },
): Promise<
  Array<{
    webhookId: string;
    delivered: boolean;
    statusCode: number;
    errorDetail?: string;
  }>
> {
  let rows: FamilyWebhookRow[] = [];
  try {
    const res = opts?.webhookId
      ? await env.DB.prepare(
          `SELECT webhook_id, family_id, channel_type, label, target_url, secret_token,
                  events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
           FROM family_notification_webhooks
           WHERE family_id = ? AND webhook_id = ?`,
        )
          .bind(event.familyId, opts.webhookId)
          .all<FamilyWebhookRow>()
      : await env.DB.prepare(
          `SELECT webhook_id, family_id, channel_type, label, target_url, secret_token,
                  events_json, enabled, cooldown_sec, last_sent_at_ms, created_at_ms, updated_at_ms
           FROM family_notification_webhooks
           WHERE family_id = ? AND enabled = 1`,
        )
          .bind(event.familyId)
          .all<FamilyWebhookRow>();
    rows = res.results ?? [];
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    throw err;
  }

  const results: Array<{
    webhookId: string;
    delivered: boolean;
    statusCode: number;
    errorDetail?: string;
  }> = [];

  for (const wh of rows) {
    // Subscribed event filter (except test_ping)
    if (event.eventType !== "test_ping") {
      const subscribed = parseEventsJson(wh.events_json);
      if (!subscribed.includes(event.eventType)) {
        continue;
      }
    }

    // Per-webhook cooldown dedupe
    if (
      !opts?.bypassCooldown &&
      wh.last_sent_at_ms !== null &&
      event.occurredAtMs - wh.last_sent_at_ms < wh.cooldown_sec * 1000
    ) {
      continue;
    }

    const plainTargetUrl =
      (await decryptServerSecret(
        env,
        wh.target_url,
        webhookUrlAad(event.familyId, wh.webhook_id),
      )) ?? "";
    const plainSecretToken = await decryptServerSecret(
      env,
      wh.secret_token,
      webhookSecretAad(event.familyId, wh.webhook_id),
    );

    // Defense-in-depth SSRF re-validation before outbound fetch
    const urlCheck = validateWebhookTargetUrl(plainTargetUrl, {
      blockedHosts: [env.DASHBOARD_HOST, env.AGENT_API_HOST],
    });
    if (!urlCheck.ok) {
      results.push({
        webhookId: wh.webhook_id,
        delivered: false,
        statusCode: 0,
        errorDetail: urlCheck.error,
      });
      continue;
    }

    const formatted = await formatZeroPiiWebhookPayload(wh.channel_type, event, {
      secretToken: plainSecretToken,
      dashboardHost: env.DASHBOARD_HOST || "agy.example.com",
    });

    let delivered = false;
    let statusCode = 0;
    let errorDetail: string | undefined;
    try {
      const init: RequestInit = {
        method: "POST",
        headers: formatted.headers,
        body: formatted.body,
        redirect: "error",
        signal: AbortSignal.timeout(WEBHOOK_FETCH_TIMEOUT_MS),
      };
      const resp = env.__TEST_WEBHOOK_FETCHER
        ? await env.__TEST_WEBHOOK_FETCHER(urlCheck.normalizedUrl, init)
        : await fetch(urlCheck.normalizedUrl, init);
      const verified = await verifyWebhookResponseSuccess(wh.channel_type, resp);
      statusCode = verified.statusCode;
      delivered = verified.delivered;
      errorDetail = verified.errorDetail;
    } catch (err) {
      delivered = false;
      statusCode = 0;
      errorDetail =
        err instanceof Error ? err.name || "fetch_error" : "fetch_error";
    }

    if (delivered && !opts?.bypassCooldown) {
      await env.DB.prepare(
        `UPDATE family_notification_webhooks
         SET last_sent_at_ms = ?
         WHERE family_id = ? AND webhook_id = ?`,
      )
        .bind(event.occurredAtMs, event.familyId, wh.webhook_id)
        .run()
        .catch(() => {});
    }

    results.push({
      webhookId: wh.webhook_id,
      delivered,
      statusCode,
      ...(errorDetail ? { errorDetail } : {}),
    });
  }

  return results;
}

// ============================================================================
// Member Detail Drill-Down Query (Zero-PII: hourly24h, daily7d, devices, blobs)
// ============================================================================

export async function queryMemberDetailFromD1(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    nowMs: number;
    includeOwnerSealed: boolean;
  },
): Promise<{
  memberExists: boolean;
  accessPolicy: "authorized" | "restricted" | null;
  policies: Array<{
    bucketId: string;
    allocatedPpm: number;
    burstMaxPpm: number;
    elasticFreezeFloorPpm: number;
    tailBurstMaxPpm: number;
    tailPoolFloorPpm: number;
    tailWindowMinutes: number;
    hardBlockEnabled: boolean;
  }>;
  hourly24h: Array<{
    hourMs: number;
    bucketId: string;
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
  }>;
  daily7d: Array<{
    dayKey: string;
    bucketId: string;
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
  }>;
  devices: Array<{
    deviceId: string;
    status: "active" | "revoked";
    e2eeDeviceLabel: string | null;
    integrityStatus: IntegrityStatus;
    clientVersion: string | null;
    lastManifestHash: string | null;
    lastHookSeq: number;
    lastIntegrityAtMs: number | null;
    lastFlushedAtMs: number;
  }>;
  violations: PolicyViolationAlert[];
  e2eeDetailBlobs: Array<{
    eventId: string;
    bucketId: string;
    occurredMinuteMs: number;
    totalTokens: number;
    costMicroUsd: number;
    e2eeDetailBlob: string | null;
  }>;
  ownerSealedModelBlobs: Array<{
    deviceId: string;
    bucketId: string;
    scopeType: string;
    scopeKey: string;
    sealedBlob: string;
    updatedAtMs: number;
  }>;
}> {
  const acctRow = await db
    .prepare(
      `SELECT account_blind_id, access_policy
       FROM family_accounts
       WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.accountBlindId)
    .first<{ account_blind_id: string; access_policy: "authorized" | "restricted" }>();

  if (!acctRow) {
    return {
      memberExists: false,
      accessPolicy: null,
      policies: [],
      hourly24h: [],
      daily7d: [],
      devices: [],
      violations: [],
      e2eeDetailBlobs: [],
      ownerSealedModelBlobs: [],
    };
  }

  const cutoff24h = Math.floor((params.nowMs - 24 * 3_600_000) / 3_600_000) * 3_600_000;
  const start7dKey = utcDayKeyFromMs(params.nowMs - 6 * 86_400_000);

  const [polRes, dailyRes, evRes, violRes] = await Promise.all([
    (async () => {
      try {
        return await db
          .prepare(
            `SELECT bucket_id, allocated_ppm, burst_max_ppm, elastic_freeze_floor_ppm,
                    tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes, hard_block_enabled
             FROM member_quota_policies
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(params.familyId, params.accountBlindId)
          .all<{
            bucket_id: string;
            allocated_ppm: number;
            burst_max_ppm: number;
            elastic_freeze_floor_ppm: number;
            tail_burst_max_ppm?: number | null;
            tail_pool_floor_ppm?: number | null;
            tail_window_minutes?: number | null;
            hard_block_enabled: number;
          }>();
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        return await db
          .prepare(
            `SELECT bucket_id, allocated_ppm, burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled
             FROM member_quota_policies
             WHERE family_id = ? AND account_blind_id = ?`,
          )
          .bind(params.familyId, params.accountBlindId)
          .all<{
            bucket_id: string;
            allocated_ppm: number;
            burst_max_ppm: number;
            elastic_freeze_floor_ppm: number;
            tail_burst_max_ppm?: number | null;
            tail_pool_floor_ppm?: number | null;
            tail_window_minutes?: number | null;
            hard_block_enabled: number;
          }>();
      }
    })(),
    db
      .prepare(
        `SELECT day_key, bucket_id, steps_count, total_tokens, cost_micro_usd
         FROM usage_rollups_daily
         WHERE family_id = ? AND account_blind_id = ? AND day_key >= ?
         ORDER BY day_key ASC, bucket_id ASC`,
      )
      .bind(params.familyId, params.accountBlindId, start7dKey)
      .all<{
        day_key: string;
        bucket_id: string;
        steps_count: number;
        total_tokens: number;
        cost_micro_usd: number;
      }>(),
    db
      .prepare(
        `SELECT event_id, bucket_id, occurred_minute_ms, total_tokens, cost_micro_usd, e2ee_detail_blob
         FROM usage_events
         WHERE family_id = ? AND account_blind_id = ?
         ORDER BY occurred_minute_ms DESC
         LIMIT 50`,
      )
      .bind(params.familyId, params.accountBlindId)
      .all<{
        event_id: string;
        bucket_id: string;
        occurred_minute_ms: number;
        total_tokens: number;
        cost_micro_usd: number;
        e2ee_detail_blob: string | null;
      }>(),
    db
      .prepare(
        `SELECT alert_id, account_blind_id, actor_role, violation_kind, bucket_id, detail_code, occurred_at_ms
         FROM policy_violation_alerts
         WHERE family_id = ? AND account_blind_id = ?
         ORDER BY occurred_at_ms DESC
         LIMIT 30`,
      )
      .bind(params.familyId, params.accountBlindId)
      .all<{
        alert_id: string;
        account_blind_id: string;
        actor_role: "admin" | "member";
        violation_kind: ViolationKind;
        bucket_id: string | null;
        detail_code: string | null;
        occurred_at_ms: number;
      }>()
      .catch((err) => {
        if (isMissingSchemaError(err)) return { results: [] };
        throw err;
      }),
  ]);

  // 24h hourly rollups: prefer pre-aggregated `usage_rollups_hourly` (0006+), else derive from `usage_events`
  let hourly24h: Array<{
    hourMs: number;
    bucketId: string;
    stepsCount: number;
    totalTokens: number;
    costMicroUsd: number;
  }> = [];
  try {
    const hrRes = await db
      .prepare(
        `SELECT hour_ms, bucket_id, steps_count, total_tokens, cost_micro_usd
         FROM usage_rollups_hourly
         WHERE family_id = ? AND account_blind_id = ? AND hour_ms >= ?
         ORDER BY hour_ms ASC, bucket_id ASC`,
      )
      .bind(params.familyId, params.accountBlindId, cutoff24h)
      .all<{
        hour_ms: number;
        bucket_id: string;
        steps_count: number;
        total_tokens: number;
        cost_micro_usd: number;
      }>();
    hourly24h = (hrRes.results ?? []).map((r) => ({
      hourMs: r.hour_ms,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
    }));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  if (hourly24h.length === 0) {
    const byHourBucket = new Map<
      string,
      { hourMs: number; bucketId: string; stepsCount: number; totalTokens: number; costMicroUsd: number }
    >();
    for (const ev of evRes.results ?? []) {
      if (ev.occurred_minute_ms < cutoff24h) continue;
      const hourMs = Math.floor(ev.occurred_minute_ms / 3_600_000) * 3_600_000;
      const k = `${hourMs}|${ev.bucket_id}`;
      const cur = byHourBucket.get(k) ?? {
        hourMs,
        bucketId: ev.bucket_id,
        stepsCount: 0,
        totalTokens: 0,
        costMicroUsd: 0,
      };
      cur.stepsCount += 1;
      cur.totalTokens += ev.total_tokens;
      cur.costMicroUsd += ev.cost_micro_usd;
      byHourBucket.set(k, cur);
    }
    hourly24h = Array.from(byHourBucket.values()).sort(
      (a, b) => a.hourMs - b.hourMs || a.bucketId.localeCompare(b.bucketId),
    );
  }

  // Bound devices for this member (via `devices.bound_account_blind_id` OR `device_bound_accounts`)
  let devices: Array<{
    deviceId: string;
    status: "active" | "revoked";
    e2eeDeviceLabel: string | null;
    integrityStatus: IntegrityStatus;
    clientVersion: string | null;
    lastManifestHash: string | null;
    lastHookSeq: number;
    lastIntegrityAtMs: number | null;
    lastFlushedAtMs: number;
  }> = [];
  try {
    const devRes = await db
      .prepare(
        `SELECT DISTINCT d.device_id, d.status, d.e2ee_device_label,
                d.integrity_status, d.client_version, d.last_manifest_hash,
                d.last_hook_seq, d.last_integrity_at_ms, d.last_flushed_at_ms
         FROM devices d
         LEFT JOIN device_bound_accounts dba
           ON dba.device_id = d.device_id AND dba.family_id = d.family_id
         WHERE d.family_id = ?
           AND (d.bound_account_blind_id = ? OR dba.account_blind_id = ?)
         ORDER BY d.last_flushed_at_ms DESC`,
      )
      .bind(params.familyId, params.accountBlindId, params.accountBlindId)
      .all<{
        device_id: string;
        status: "active" | "revoked";
        e2ee_device_label: string | null;
        integrity_status: IntegrityStatus;
        client_version: string | null;
        last_manifest_hash: string | null;
        last_hook_seq: number;
        last_integrity_at_ms: number | null;
        last_flushed_at_ms: number;
      }>();
    devices = (devRes.results ?? []).map((d) => ({
      deviceId: d.device_id,
      status: d.status,
      e2eeDeviceLabel: d.e2ee_device_label,
      integrityStatus: d.integrity_status ?? "unknown",
      clientVersion: d.client_version ?? null,
      lastManifestHash: d.last_manifest_hash ?? null,
      lastHookSeq: Number(d.last_hook_seq ?? 0),
      lastIntegrityAtMs: d.last_integrity_at_ms ?? null,
      lastFlushedAtMs: d.last_flushed_at_ms,
    }));
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }

  // Owner-only sealed model blobs (strictly omitted for non-admins!)
  let ownerSealedModelBlobs: Array<{
    deviceId: string;
    bucketId: string;
    scopeType: string;
    scopeKey: string;
    sealedBlob: string;
    updatedAtMs: number;
  }> = [];
  if (params.includeOwnerSealed) {
    try {
      const sealedRes = await db
        .prepare(
          `SELECT device_id, bucket_id, scope_type, scope_key, sealed_blob, updated_at_ms
           FROM owner_sealed_model_usage_v2
           WHERE family_id = ? AND account_blind_id = ?
           ORDER BY updated_at_ms DESC
           LIMIT 32`,
        )
        .bind(params.familyId, params.accountBlindId)
        .all<{
          device_id: string;
          bucket_id: string;
          scope_type: string;
          scope_key: string;
          sealed_blob: string;
          updated_at_ms: number;
        }>();
      ownerSealedModelBlobs = (sealedRes.results ?? []).map((r) => ({
        deviceId: r.device_id,
        bucketId: r.bucket_id,
        scopeType: r.scope_type,
        scopeKey: r.scope_key,
        sealedBlob: r.sealed_blob,
        updatedAtMs: r.updated_at_ms,
      }));
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
  }

  return {
    memberExists: true,
    accessPolicy: acctRow.access_policy,
    policies: (polRes.results ?? []).map((p) => ({
      bucketId: p.bucket_id,
      allocatedPpm: p.allocated_ppm,
      burstMaxPpm: p.burst_max_ppm,
      elasticFreezeFloorPpm: p.elastic_freeze_floor_ppm,
      ...resolvePolicyTailFields(p),
      hardBlockEnabled: p.hard_block_enabled === 1,
    })),
    hourly24h,
    daily7d: (dailyRes.results ?? []).map((d) => ({
      dayKey: d.day_key,
      bucketId: d.bucket_id,
      stepsCount: d.steps_count,
      totalTokens: d.total_tokens,
      costMicroUsd: d.cost_micro_usd,
    })),
    devices,
    violations: (violRes.results ?? []).map((v) => ({
      alertId: v.alert_id,
      accountBlindId: v.account_blind_id,
      actorRole: v.actor_role,
      violationKind: v.violation_kind,
      bucketId: v.bucket_id,
      detailCode: v.detail_code,
      occurredAtMs: v.occurred_at_ms,
    })),
    e2eeDetailBlobs: (evRes.results ?? []).map((e) => ({
      eventId: e.event_id,
      bucketId: e.bucket_id,
      occurredMinuteMs: e.occurred_minute_ms,
      totalTokens: e.total_tokens,
      costMicroUsd: e.cost_micro_usd,
      e2eeDetailBlob: e.e2ee_detail_blob,
    })),
    ownerSealedModelBlobs,
  };
}

// ============================================================================
// v0.8.2 Device Sync Coverage Watermark, Policy Rollout Receipts, Manual Retire,
// Durable Cross-Transport Refresh Jobs & Idempotent Historical Adjustments
// ============================================================================

export async function updateDeviceCoverageAndPolicyReceipt(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    usageThroughAtMs?: number;
    syncedPolicyRevision?: number;
  },
): Promise<void> {
  const hasUsage =
    typeof params.usageThroughAtMs === "number" &&
    Number.isFinite(params.usageThroughAtMs) &&
    params.usageThroughAtMs > 0;
  const hasRev =
    typeof params.syncedPolicyRevision === "number" &&
    Number.isFinite(params.syncedPolicyRevision) &&
    params.syncedPolicyRevision > 0;
  if (!hasUsage && !hasRev) return;

  try {
    await db
      .prepare(
        `UPDATE devices
         SET usage_through_at_ms = CASE
               WHEN ? > 0 THEN MAX(usage_through_at_ms, ?)
               ELSE usage_through_at_ms
             END,
             synced_policy_revision = CASE
               WHEN ? > 0 THEN MAX(synced_policy_revision, ?)
               ELSE synced_policy_revision
             END
         WHERE family_id = ? AND device_id = ?`,
      )
      .bind(
        hasUsage ? Math.floor(params.usageThroughAtMs!) : 0,
        hasUsage ? Math.floor(params.usageThroughAtMs!) : 0,
        hasRev ? Math.floor(params.syncedPolicyRevision!) : 0,
        hasRev ? Math.floor(params.syncedPolicyRevision!) : 0,
        params.familyId,
        params.deviceId,
      )
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

export async function retireDeviceInD1(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    nowMs: number;
  },
): Promise<boolean> {
  try {
    const res = await db
      .prepare(
        `UPDATE devices
         SET retired_at_ms = ?
         WHERE family_id = ? AND device_id = ? AND status = 'active'`,
      )
      .bind(params.nowMs, params.familyId, params.deviceId)
      .run();
    return Number(res.meta?.changes ?? 0) > 0;
  } catch (err) {
    if (isMissingSchemaError(err)) return false;
    throw err;
  }
}

export async function queryPolicySyncReceipt(
  db: D1Database,
  familyId: string,
  policyRevision: number,
): Promise<
  PolicySyncReceiptSummary & {
    syncedMembers: number;
    totalActiveMembers: number;
  }
> {
  try {
    const [devsRes, bindsRes] = await Promise.all([
      db
        .prepare(
          `SELECT device_id, bound_account_blind_id, synced_policy_revision, retired_at_ms
           FROM devices
           WHERE family_id = ? AND status = 'active'`,
        )
        .bind(familyId)
        .all<{
          device_id: string;
          bound_account_blind_id: string | null;
          synced_policy_revision: number;
          retired_at_ms: number | null;
        }>(),
      db
        .prepare(
          `SELECT device_id, account_blind_id
           FROM device_bound_accounts
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<{ device_id: string; account_blind_id: string }>()
        .catch(() => ({ results: [] })),
    ]);

    const activeDevices = (devsRes.results ?? []).filter(
      (d) => !(d.retired_at_ms != null && d.retired_at_ms > 0),
    );
    const bindsByDev = new Map<string, Set<string>>();
    for (const b of bindsRes.results ?? []) {
      const s = bindsByDev.get(b.device_id) ?? new Set<string>();
      s.add(b.account_blind_id);
      bindsByDev.set(b.device_id, s);
    }

    let syncedDevices = 0;
    const pendingDeviceIds: string[] = [];
    const memberSynced = new Map<string, boolean>();

    for (const d of activeDevices) {
      const isSynced = Number(d.synced_policy_revision ?? 0) >= policyRevision;
      if (isSynced) {
        syncedDevices += 1;
      } else {
        pendingDeviceIds.push(d.device_id);
      }
      const accts = new Set<string>(bindsByDev.get(d.device_id) ?? []);
      if (d.bound_account_blind_id) accts.add(d.bound_account_blind_id);
      for (const acctId of accts) {
        const prev = memberSynced.get(acctId);
        memberSynced.set(acctId, prev === undefined ? isSynced : prev && isSynced);
      }
    }

    let syncedMembers = 0;
    for (const ok of memberSynced.values()) {
      if (ok) syncedMembers += 1;
    }

    return {
      policyRevision,
      syncedDevices,
      totalActiveDevices: activeDevices.length,
      syncedMembers,
      totalActiveMembers: memberSynced.size,
      pendingDeviceIds,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return {
        policyRevision,
        syncedDevices: 0,
        totalActiveDevices: 0,
        syncedMembers: 0,
        totalActiveMembers: 0,
        pendingDeviceIds: [],
      };
    }
    throw err;
  }
}

interface RefreshJobRow {
  job_id: string;
  family_id: string;
  device_id: string;
  requested_by_blind_id: string | null;
  target_bucket_id: string | null;
  status: DeviceRefreshJobStatus;
  claim_id: string | null;
  requested_at_ms: number;
  claimed_at_ms: number | null;
  lease_expires_at_ms: number | null;
  expires_at_ms: number;
  completed_at_ms: number | null;
  sample_observed_at_ms: number | null;
  failure_reason: DeviceRefreshFailureReason | null;
  updated_at_ms: number;
}

function mapRefreshJobRow(r: RefreshJobRow): DeviceRefreshJob {
  return {
    jobId: r.job_id,
    familyId: r.family_id,
    deviceId: r.device_id,
    requestedByBlindId: r.requested_by_blind_id,
    targetBucketId: r.target_bucket_id,
    status: r.status,
    claimId: r.claim_id,
    requestedAtMs: r.requested_at_ms,
    claimedAtMs: r.claimed_at_ms,
    leaseExpiresAtMs: r.lease_expires_at_ms,
    expiresAtMs: r.expires_at_ms,
    completedAtMs: r.completed_at_ms,
    sampleObservedAtMs: r.sample_observed_at_ms,
    failureReason: r.failure_reason,
    updatedAtMs: r.updated_at_ms,
  };
}

async function expireStaleRefreshJobs(
  db: D1Database,
  familyId: string,
  deviceId: string,
  nowMs: number,
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE device_refresh_jobs
         SET status = 'expired',
             failure_reason = COALESCE(failure_reason, 'lease_expired'),
             updated_at_ms = ?
         WHERE family_id = ? AND device_id = ?
           AND status IN ('queued', 'running')
           AND (expires_at_ms <= ? OR (status = 'running' AND lease_expires_at_ms IS NOT NULL AND lease_expires_at_ms <= ?))`,
      )
      .bind(nowMs, familyId, deviceId, nowMs, nowMs)
      .run();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
}

export async function enqueueDeviceRefreshJob(
  db: D1Database,
  params: {
    jobId: string;
    familyId: string;
    deviceId: string;
    requestedByBlindId?: string | null;
    targetBucketId?: string | null;
    nowMs: number;
    ttlMs?: number;
    cooldownMs?: number;
  },
): Promise<
  | { ok: true; job: DeviceRefreshJob }
  | { ok: false; reason: "cooldown" | "already_queued" | "schema_unavailable"; existingJob?: DeviceRefreshJob }
> {
  const ttlMs = params.ttlMs ?? DEVICE_REFRESH_JOB_TTL_MS;
  const cooldownMs = params.cooldownMs ?? 30_000;
  try {
    await expireStaleRefreshJobs(db, params.familyId, params.deviceId, params.nowMs);
    const recent = await db
      .prepare(
        `SELECT * FROM device_refresh_jobs
         WHERE family_id = ? AND device_id = ?
         ORDER BY requested_at_ms DESC
         LIMIT 1`,
      )
      .bind(params.familyId, params.deviceId)
      .first<RefreshJobRow>();

    if (recent) {
      if (recent.status === "queued" || recent.status === "running") {
        return {
          ok: false,
          reason: "already_queued",
          existingJob: mapRefreshJobRow(recent),
        };
      }
      if (params.nowMs - recent.requested_at_ms < cooldownMs) {
        return {
          ok: false,
          reason: "cooldown",
          existingJob: mapRefreshJobRow(recent),
        };
      }
    }

    const expiresAtMs = params.nowMs + ttlMs;
    await db
      .prepare(
        `INSERT INTO device_refresh_jobs (
           job_id, family_id, device_id, requested_by_blind_id, target_bucket_id,
           status, claim_id, requested_at_ms, claimed_at_ms, lease_expires_at_ms,
           expires_at_ms, completed_at_ms, sample_observed_at_ms, failure_reason, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, 'queued', NULL, ?, NULL, NULL, ?, NULL, NULL, NULL, ?)`,
      )
      .bind(
        params.jobId,
        params.familyId,
        params.deviceId,
        params.requestedByBlindId ?? null,
        params.targetBucketId ?? null,
        params.nowMs,
        expiresAtMs,
        params.nowMs,
      )
      .run();

    return {
      ok: true,
      job: {
        jobId: params.jobId,
        familyId: params.familyId,
        deviceId: params.deviceId,
        requestedByBlindId: params.requestedByBlindId ?? null,
        targetBucketId: params.targetBucketId ?? null,
        status: "queued",
        claimId: null,
        requestedAtMs: params.nowMs,
        claimedAtMs: null,
        leaseExpiresAtMs: null,
        expiresAtMs,
        completedAtMs: null,
        sampleObservedAtMs: null,
        failureReason: null,
        updatedAtMs: params.nowMs,
      },
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ok: false, reason: "schema_unavailable" };
    }
    throw err;
  }
}

export async function getDeviceRefreshJob(
  db: D1Database,
  params: {
    familyId: string;
    jobId: string;
    deviceId?: string;
    nowMs: number;
  },
): Promise<DeviceRefreshJob | null> {
  try {
    const row = await db
      .prepare(
        `SELECT * FROM device_refresh_jobs
         WHERE family_id = ? AND job_id = ?`,
      )
      .bind(params.familyId, params.jobId)
      .first<RefreshJobRow>();
    if (!row) return null;
    if (params.deviceId && row.device_id !== params.deviceId) return null;
    if (
      (row.status === "queued" || row.status === "running") &&
      (row.expires_at_ms <= params.nowMs ||
        (row.status === "running" &&
          row.lease_expires_at_ms !== null &&
          row.lease_expires_at_ms <= params.nowMs))
    ) {
      await db
        .prepare(
          `UPDATE device_refresh_jobs
           SET status = 'expired',
               failure_reason = COALESCE(failure_reason, 'lease_expired'),
               updated_at_ms = ?
           WHERE job_id = ? AND status IN ('queued', 'running')`,
        )
        .bind(params.nowMs, row.job_id)
        .run();
      return mapRefreshJobRow({
        ...row,
        status: "expired",
        failure_reason: row.failure_reason ?? "lease_expired",
        updated_at_ms: params.nowMs,
      });
    }
    return mapRefreshJobRow(row);
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export async function getPendingRefreshJobForDevice(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    nowMs: number;
  },
): Promise<PendingRefreshJobHint | null> {
  try {
    await expireStaleRefreshJobs(db, params.familyId, params.deviceId, params.nowMs);
    const row = await db
      .prepare(
        `SELECT job_id, requested_at_ms, expires_at_ms, target_bucket_id
         FROM device_refresh_jobs
         WHERE family_id = ? AND device_id = ? AND status = 'queued' AND expires_at_ms > ?
         ORDER BY requested_at_ms ASC
         LIMIT 1`,
      )
      .bind(params.familyId, params.deviceId, params.nowMs)
      .first<{
        job_id: string;
        requested_at_ms: number;
        expires_at_ms: number;
        target_bucket_id: string | null;
      }>();
    if (!row) return null;
    return {
      jobId: row.job_id,
      requestedAtMs: row.requested_at_ms,
      expiresAtMs: row.expires_at_ms,
      targetBucketId: row.target_bucket_id,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export async function claimDeviceRefreshJob(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    jobId?: string;
    nowMs: number;
  },
): Promise<DeviceRefreshJob | null> {
  try {
    await expireStaleRefreshJobs(db, params.familyId, params.deviceId, params.nowMs);
    const candidate = params.jobId
      ? await db
          .prepare(
            `SELECT * FROM device_refresh_jobs
             WHERE family_id = ? AND device_id = ? AND job_id = ?
               AND status = 'queued' AND expires_at_ms > ?`,
          )
          .bind(params.familyId, params.deviceId, params.jobId, params.nowMs)
          .first<RefreshJobRow>()
      : await db
          .prepare(
            `SELECT * FROM device_refresh_jobs
             WHERE family_id = ? AND device_id = ?
               AND status = 'queued' AND expires_at_ms > ?
             ORDER BY requested_at_ms ASC
             LIMIT 1`,
          )
          .bind(params.familyId, params.deviceId, params.nowMs)
          .first<RefreshJobRow>();

    if (!candidate) return null;

    const claimId = crypto.randomUUID();
    const leaseExpiresAtMs = Math.min(
      candidate.expires_at_ms,
      params.nowMs + DEVICE_REFRESH_CLAIM_LEASE_MS,
    );
    const upd = await db
      .prepare(
        `UPDATE device_refresh_jobs
         SET status = 'running',
             claim_id = ?,
             claimed_at_ms = ?,
             lease_expires_at_ms = ?,
             updated_at_ms = ?
         WHERE job_id = ? AND family_id = ? AND device_id = ? AND status = 'queued'`,
      )
      .bind(
        claimId,
        params.nowMs,
        leaseExpiresAtMs,
        params.nowMs,
        candidate.job_id,
        params.familyId,
        params.deviceId,
      )
      .run();
    if (Number(upd.meta?.changes ?? 0) === 0) {
      return null;
    }

    return mapRefreshJobRow({
      ...candidate,
      status: "running",
      claim_id: claimId,
      claimed_at_ms: params.nowMs,
      lease_expires_at_ms: leaseExpiresAtMs,
      updated_at_ms: params.nowMs,
    });
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export async function finishDeviceRefreshJob(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    jobId: string;
    claimId: string;
    outcome: "completed" | "failed";
    sampleObservedAtMs?: number | null;
    syncedAtMs?: number | null;
    failureReason?: DeviceRefreshFailureReason | null;
    nowMs: number;
  },
): Promise<{
  accepted: boolean;
  status: DeviceRefreshJobStatus;
  reason?: string;
}> {
  try {
    const existing = await getDeviceRefreshJob(db, {
      familyId: params.familyId,
      jobId: params.jobId,
      nowMs: params.nowMs,
    });
    if (!existing || existing.deviceId !== params.deviceId) {
      return { accepted: false, status: "expired", reason: "job_not_found" };
    }
    if (existing.status !== "running") {
      return {
        accepted: false,
        status: existing.status,
        reason: `job_not_running_${existing.status}`,
      };
    }
    if (!existing.claimId || existing.claimId !== params.claimId) {
      return {
        accepted: false,
        status: existing.status,
        reason: "claim_id_mismatch",
      };
    }

    if (params.outcome === "completed") {
      const sampleTs = params.sampleObservedAtMs ?? 0;
      const syncedTs = params.syncedAtMs ?? params.nowMs;
      if (
        !Number.isFinite(sampleTs) ||
        sampleTs < existing.requestedAtMs ||
        syncedTs < existing.requestedAtMs
      ) {
        return {
          accepted: false,
          status: existing.status,
          reason: "stale_sample",
        };
      }
      const res = await db
        .prepare(
          `UPDATE device_refresh_jobs
           SET status = 'completed',
               completed_at_ms = ?,
               sample_observed_at_ms = ?,
               failure_reason = NULL,
               updated_at_ms = ?
           WHERE job_id = ? AND claim_id = ? AND device_id = ? AND status = 'running'`,
        )
        .bind(
          params.nowMs,
          Math.floor(sampleTs),
          params.nowMs,
          params.jobId,
          params.claimId,
          params.deviceId,
        )
        .run();
      if (Number(res.meta?.changes ?? 0) === 0) {
        return { accepted: false, status: existing.status, reason: "race_lost" };
      }
      return { accepted: true, status: "completed" };
    }

    const reason: DeviceRefreshFailureReason = params.failureReason ?? "unknown";
    const res = await db
      .prepare(
        `UPDATE device_refresh_jobs
         SET status = 'failed',
             failure_reason = ?,
             completed_at_ms = ?,
             updated_at_ms = ?
         WHERE job_id = ? AND claim_id = ? AND device_id = ? AND status = 'running'`,
      )
      .bind(
        reason,
        params.nowMs,
        params.nowMs,
        params.jobId,
        params.claimId,
        params.deviceId,
      )
      .run();
    if (Number(res.meta?.changes ?? 0) === 0) {
      return { accepted: false, status: existing.status, reason: "race_lost" };
    }
    return { accepted: true, status: "failed", reason };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { accepted: false, status: "failed", reason: "schema_unavailable" };
    }
    throw err;
  }
}

export async function failOpenRefreshJobsForDevice(
  db: D1Database,
  params: {
    familyId: string;
    deviceId: string;
    failureReason: DeviceRefreshFailureReason;
    nowMs: number;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `UPDATE device_refresh_jobs
         SET status = 'failed',
             failure_reason = ?,
             completed_at_ms = ?,
             updated_at_ms = ?
         WHERE family_id = ? AND device_id = ? AND status IN ('queued', 'running')`,
      )
      .bind(
        params.failureReason,
        params.nowMs,
        params.nowMs,
        params.familyId,
        params.deviceId,
      )
      .run();
  } catch (err) {
    if (!isMissingSchemaError(err)) throw err;
  }
}

interface HistoricalAdjustmentCandidate {
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  eventIdsToZero: string[];
  provisionalEventIdsToRevalue: Array<{
    deviceId: string;
    eventId: string;
    oldCostMicroUsd: number;
    newCostMicroUsd: number;
    dayKey: string;
    hourMs: number;
  }>;
  beforeCostMicroUsd: number;
  afterCostMicroUsd: number;
  forkDedupDeltaMicroUsd: number;
  pricingRevaluationDeltaMicroUsd: number;
  affectedEventsCount: number;
}

async function computeHistoricalAdjustmentPlan(
  db: D1Database,
  params: {
    familyId: string;
    reasonKind: HistoricalAdjustmentReasonKind;
    bucketIds?: string[];
    fromMs?: number;
    toMs?: number;
  },
): Promise<{
  previewHash: string;
  affectedWindows: HistoricalAdjustmentWindowDelta[];
  candidates: HistoricalAdjustmentCandidate[];
  totalBeforeCostMicroUsd: number;
  totalAfterCostMicroUsd: number;
  totalNetDeltaMicroUsd: number;
}> {
  const whereClauses = ["family_id = ?"];
  const binds: unknown[] = [params.familyId];
  if (params.bucketIds && params.bucketIds.length > 0) {
    whereClauses.push(
      `bucket_id IN (${params.bucketIds.map(() => "?").join(",")})`,
    );
    binds.push(...params.bucketIds);
  }
  if (typeof params.fromMs === "number") {
    whereClauses.push("occurred_minute_ms >= ?");
    binds.push(params.fromMs);
  }
  if (typeof params.toMs === "number") {
    whereClauses.push("occurred_minute_ms <= ?");
    binds.push(params.toMs);
  }

  const [eventsRes, calsRes] = await Promise.all([
    db
      .prepare(
        `SELECT device_id, event_id, account_blind_id, bucket_id, occurred_minute_ms,
                window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status, payload_hash
         FROM usage_events
         WHERE ${whereClauses.join(" AND ")}
         ORDER BY occurred_minute_ms ASC, event_id ASC
         LIMIT 5000`,
      )
      .bind(...binds)
      .all<{
        device_id: string;
        event_id: string;
        account_blind_id: string;
        bucket_id: string;
        occurred_minute_ms: number;
        window_reset_at_ms: number;
        total_tokens: number;
        cost_micro_usd: number;
        pricing_status: string;
        payload_hash: string;
      }>(),
    db
      .prepare(
        `SELECT bucket_id, median_full_pool_micro_usd
         FROM pool_calibrations
         WHERE family_id = ?`,
      )
      .bind(params.familyId)
      .all<{ bucket_id: string; median_full_pool_micro_usd: number }>(),
  ]);

  const fullPoolByBucket = new Map<string, number>();
  for (const c of calsRes.results ?? []) {
    if (c.median_full_pool_micro_usd > 0) {
      fullPoolByBucket.set(c.bucket_id, c.median_full_pool_micro_usd);
    }
  }

  const includeForkDedup =
    params.reasonKind === "fork_dedup" ||
    params.reasonKind === "fork_dedup_and_pricing";
  const includePricing =
    params.reasonKind === "pricing_revaluation" ||
    params.reasonKind === "fork_dedup_and_pricing";

  const byWindow = new Map<string, HistoricalAdjustmentCandidate>();
  // Track seen (account, bucket, window, payload_hash) to detect cross-device/fork duplicate payloads
  const seenPayloadByWindow = new Set<string>();

  for (const ev of eventsRes.results ?? []) {
    const winKey = `${ev.account_blind_id}|${ev.bucket_id}|${ev.window_reset_at_ms}`;
    let cand = byWindow.get(winKey);
    if (!cand) {
      cand = {
        accountBlindId: ev.account_blind_id,
        bucketId: ev.bucket_id,
        windowResetAtMs: ev.window_reset_at_ms,
        eventIdsToZero: [],
        provisionalEventIdsToRevalue: [],
        beforeCostMicroUsd: 0,
        afterCostMicroUsd: 0,
        forkDedupDeltaMicroUsd: 0,
        pricingRevaluationDeltaMicroUsd: 0,
        affectedEventsCount: 0,
      };
      byWindow.set(winKey, cand);
    }
    cand.beforeCostMicroUsd += ev.cost_micro_usd;

    const dupKey = `${winKey}|${ev.payload_hash}`;
    if (includeForkDedup && ev.cost_micro_usd > 0 && seenPayloadByWindow.has(dupKey)) {
      cand.eventIdsToZero.push(`${ev.device_id}|${ev.event_id}|${ev.cost_micro_usd}|${utcDayKeyFromMs(ev.occurred_minute_ms)}|${Math.floor(ev.occurred_minute_ms / 3_600_000) * 3_600_000}`);
      cand.forkDedupDeltaMicroUsd -= ev.cost_micro_usd;
      cand.affectedEventsCount += 1;
      continue;
    }
    seenPayloadByWindow.add(dupKey);

    // Provisional Gemini fallback revaluation (`$2.50/$15` -> `$2.00/$12`, 0.8x conservative normalization)
    if (
      includePricing &&
      ev.pricing_status === "provisional_priced" &&
      ev.bucket_id.startsWith("gemini-") &&
      ev.cost_micro_usd > 0
    ) {
      const revalued = Math.round(ev.cost_micro_usd * 0.8);
      const delta = revalued - ev.cost_micro_usd;
      cand.afterCostMicroUsd += revalued;
      if (delta !== 0) {
        cand.pricingRevaluationDeltaMicroUsd += delta;
        cand.affectedEventsCount += 1;
        cand.provisionalEventIdsToRevalue.push({
          deviceId: ev.device_id,
          eventId: ev.event_id,
          oldCostMicroUsd: ev.cost_micro_usd,
          newCostMicroUsd: revalued,
          dayKey: utcDayKeyFromMs(ev.occurred_minute_ms),
          hourMs: Math.floor(ev.occurred_minute_ms / 3_600_000) * 3_600_000,
        });
      }
      continue;
    }

    cand.afterCostMicroUsd += ev.cost_micro_usd;
  }

  const affectedCandidates = Array.from(byWindow.values())
    .filter((c) => c.affectedEventsCount > 0)
    .sort((a, b) =>
      `${a.accountBlindId}|${a.bucketId}|${a.windowResetAtMs}`.localeCompare(
        `${b.accountBlindId}|${b.bucketId}|${b.windowResetAtMs}`,
      ),
    );

  let totalBeforeCostMicroUsd = 0;
  let totalAfterCostMicroUsd = 0;
  const affectedWindows: HistoricalAdjustmentWindowDelta[] = affectedCandidates.map((c) => {
    totalBeforeCostMicroUsd += c.beforeCostMicroUsd;
    totalAfterCostMicroUsd += c.afterCostMicroUsd;
    const fullMicro =
      fullPoolByBucket.get(c.bucketId) ?? defaultFullPoolMicroUsd(c.bucketId);
    const toPpm = (cost: number) =>
      cost <= 0
        ? 0
        : Math.min(1_000_000, Math.round((cost * 1_000_000) / fullMicro));
    return {
      accountBlindId: c.accountBlindId,
      bucketId: c.bucketId,
      windowResetAtMs: c.windowResetAtMs,
      beforeCostMicroUsd: c.beforeCostMicroUsd,
      afterCostMicroUsd: c.afterCostMicroUsd,
      beforeUsedPpm: toPpm(c.beforeCostMicroUsd),
      afterUsedPpm: toPpm(c.afterCostMicroUsd),
      forkDedupDeltaMicroUsd: c.forkDedupDeltaMicroUsd,
      pricingRevaluationDeltaMicroUsd: c.pricingRevaluationDeltaMicroUsd,
      affectedEventsCount: c.affectedEventsCount,
    };
  });

  const canonicalMaterial = JSON.stringify({
    familyId: params.familyId,
    reasonKind: params.reasonKind,
    windows: affectedWindows,
  });
  const previewHash = await sha256Hex(canonicalMaterial);

  return {
    previewHash,
    affectedWindows,
    candidates: affectedCandidates,
    totalBeforeCostMicroUsd,
    totalAfterCostMicroUsd,
    totalNetDeltaMicroUsd: totalAfterCostMicroUsd - totalBeforeCostMicroUsd,
  };
}

export async function previewHistoricalAdjustments(
  db: D1Database,
  params: {
    familyId: string;
    reasonKind: HistoricalAdjustmentReasonKind;
    bucketIds?: string[];
    fromMs?: number;
    toMs?: number;
  },
) {
  const plan = await computeHistoricalAdjustmentPlan(db, params);
  return {
    previewHash: plan.previewHash,
    reasonKind: params.reasonKind,
    affectedWindows: plan.affectedWindows,
    totalBeforeCostMicroUsd: plan.totalBeforeCostMicroUsd,
    totalAfterCostMicroUsd: plan.totalAfterCostMicroUsd,
    totalNetDeltaMicroUsd: plan.totalNetDeltaMicroUsd,
  };
}

export async function applyHistoricalAdjustments(
  db: D1Database,
  params: {
    familyId: string;
    actorBlindId: string | null;
    adjustmentBatchId: string;
    previewHash: string;
    reasonKind: HistoricalAdjustmentReasonKind;
    bucketIds?: string[];
    fromMs?: number;
    toMs?: number;
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      alreadyApplied: boolean;
      adjustmentBatchId: string;
      previewHash: string;
      affectedWindowsCount: number;
      totalNetDeltaMicroUsd: number;
      appliedAtMs: number;
    }
  | { ok: false; error: "preview_hash_mismatch" | "schema_unavailable"; status: number }
> {
  try {
    // Idempotency check FIRST: duplicate batch submission NEVER deducts twice!
    const existing = await db
      .prepare(
        `SELECT batch_id, preview_hash, affected_windows_count, post_summary_json, applied_at_ms
         FROM historical_adjustment_batches
         WHERE batch_id = ? AND family_id = ?`,
      )
      .bind(params.adjustmentBatchId, params.familyId)
      .first<{
        batch_id: string;
        preview_hash: string;
        affected_windows_count: number;
        post_summary_json: string;
        applied_at_ms: number;
      }>();
    if (existing) {
      let netDelta = 0;
      try {
        const parsed = JSON.parse(existing.post_summary_json) as {
          totalNetDeltaMicroUsd?: number;
        };
        netDelta = Number(parsed.totalNetDeltaMicroUsd ?? 0);
      } catch {
        netDelta = 0;
      }
      return {
        ok: true,
        alreadyApplied: true,
        adjustmentBatchId: existing.batch_id,
        previewHash: existing.preview_hash,
        affectedWindowsCount: existing.affected_windows_count,
        totalNetDeltaMicroUsd: netDelta,
        appliedAtMs: existing.applied_at_ms,
      };
    }

    const plan = await computeHistoricalAdjustmentPlan(db, {
      familyId: params.familyId,
      reasonKind: params.reasonKind,
      bucketIds: params.bucketIds,
      fromMs: params.fromMs,
      toMs: params.toMs,
    });
    if (plan.previewHash !== params.previewHash) {
      return { ok: false, error: "preview_hash_mismatch", status: 409 };
    }

    const preSnapshotJson = JSON.stringify({
      affectedWindows: plan.affectedWindows,
      totalBeforeCostMicroUsd: plan.totalBeforeCostMicroUsd,
    });
    const postSummaryJson = JSON.stringify({
      totalAfterCostMicroUsd: plan.totalAfterCostMicroUsd,
      totalNetDeltaMicroUsd: plan.totalNetDeltaMicroUsd,
    });

    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO historical_adjustment_batches (
             batch_id, family_id, actor_blind_id, preview_hash, reason_kind,
             affected_windows_count, pre_snapshot_json, post_summary_json, applied_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          params.adjustmentBatchId,
          params.familyId,
          params.actorBlindId,
          plan.previewHash,
          params.reasonKind,
          plan.affectedWindows.length,
          preSnapshotJson,
          postSummaryJson,
          params.nowMs,
        ),
    ];

    const dailyDeltaByKey = new Map<
      string,
      { dayKey: string; accountBlindId: string; bucketId: string; deltaCost: number; deltaProv: number }
    >();
    const hourlyDeltaByKey = new Map<
      string,
      { hourMs: number; accountBlindId: string; bucketId: string; deltaCost: number }
    >();

    for (const cand of plan.candidates) {
      for (const spec of cand.eventIdsToZero) {
        const [deviceId, eventId, oldCostStr, dayKey, hourMsStr] = spec.split("|");
        const oldCost = Number(oldCostStr ?? 0);
        const hourMs = Number(hourMsStr ?? 0);
        if (!deviceId || !eventId) continue;
        stmts.push(
          db
            .prepare(
              `UPDATE usage_events
               SET cost_micro_usd = 0, pricing_status = 'priced'
               WHERE family_id = ? AND device_id = ? AND event_id = ?`,
            )
            .bind(params.familyId, deviceId, eventId),
        );
        const dKey = `${dayKey}|${cand.accountBlindId}|${cand.bucketId}`;
        const curD = dailyDeltaByKey.get(dKey) ?? {
          dayKey: dayKey!,
          accountBlindId: cand.accountBlindId,
          bucketId: cand.bucketId,
          deltaCost: 0,
          deltaProv: 0,
        };
        curD.deltaCost -= oldCost;
        dailyDeltaByKey.set(dKey, curD);

        const hKey = `${hourMs}|${cand.accountBlindId}|${cand.bucketId}`;
        const curH = hourlyDeltaByKey.get(hKey) ?? {
          hourMs,
          accountBlindId: cand.accountBlindId,
          bucketId: cand.bucketId,
          deltaCost: 0,
        };
        curH.deltaCost -= oldCost;
        hourlyDeltaByKey.set(hKey, curH);
      }

      for (const rev of cand.provisionalEventIdsToRevalue) {
        const delta = rev.newCostMicroUsd - rev.oldCostMicroUsd;
        stmts.push(
          db
            .prepare(
              `UPDATE usage_events
               SET cost_micro_usd = ?, pricing_status = 'priced'
               WHERE family_id = ? AND device_id = ? AND event_id = ?`,
            )
            .bind(rev.newCostMicroUsd, params.familyId, rev.deviceId, rev.eventId),
        );
        const dKey = `${rev.dayKey}|${cand.accountBlindId}|${cand.bucketId}`;
        const curD = dailyDeltaByKey.get(dKey) ?? {
          dayKey: rev.dayKey,
          accountBlindId: cand.accountBlindId,
          bucketId: cand.bucketId,
          deltaCost: 0,
          deltaProv: 0,
        };
        curD.deltaCost += delta;
        curD.deltaProv -= 1;
        dailyDeltaByKey.set(dKey, curD);

        const hKey = `${rev.hourMs}|${cand.accountBlindId}|${cand.bucketId}`;
        const curH = hourlyDeltaByKey.get(hKey) ?? {
          hourMs: rev.hourMs,
          accountBlindId: cand.accountBlindId,
          bucketId: cand.bucketId,
          deltaCost: 0,
        };
        curH.deltaCost += delta;
        hourlyDeltaByKey.set(hKey, curH);
      }
    }

    for (const d of dailyDeltaByKey.values()) {
      stmts.push(
        db
          .prepare(
            `UPDATE usage_rollups_daily
             SET cost_micro_usd = MAX(0, cost_micro_usd + ?),
                 provisional_count = MAX(0, provisional_count + ?),
                 updated_at_ms = ?
             WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = ?`,
          )
          .bind(
            d.deltaCost,
            d.deltaProv,
            params.nowMs,
            params.familyId,
            d.dayKey,
            d.accountBlindId,
            d.bucketId,
          ),
      );
    }

    for (const h of hourlyDeltaByKey.values()) {
      stmts.push(
        db
          .prepare(
            `UPDATE usage_rollups_hourly
             SET cost_micro_usd = MAX(0, cost_micro_usd + ?),
                 updated_at_ms = ?
             WHERE family_id = ? AND hour_ms = ? AND account_blind_id = ? AND bucket_id = ?`,
          )
          .bind(
            h.deltaCost,
            params.nowMs,
            params.familyId,
            h.hourMs,
            h.accountBlindId,
            h.bucketId,
          ),
      );
    }

    await db.batch(stmts);
    return {
      ok: true,
      alreadyApplied: false,
      adjustmentBatchId: params.adjustmentBatchId,
      previewHash: plan.previewHash,
      affectedWindowsCount: plan.affectedWindows.length,
      totalNetDeltaMicroUsd: plan.totalNetDeltaMicroUsd,
      appliedAtMs: params.nowMs,
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { ok: false, error: "schema_unavailable", status: 503 };
    }
    throw err;
  }
}
