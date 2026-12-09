import type { EnrolledDeviceRecord } from "./auth-ed25519.ts";
import {
  type AgentEnrollRequest,
  ENROLL_CODE_TTL_MS,
  bytesToBase64Url,
  sha256Hex,
} from "./types.ts";

export interface FamilyRow {
  family_id: string;
  privacy_mode: "e2ee_strict" | "pseudonymous_standard";
  policy_revision: number;
  created_at_ms: number;
}

export interface FamilyAccountRow {
  account_blind_id: string;
  family_id: string;
  role: "admin" | "member";
  access_policy: "authorized" | "restricted";
  e2ee_profile_blob: string | null;
  updated_at_ms: number;
}

export interface MemberPolicyRow {
  family_id: string;
  account_blind_id: string;
  bucket_id: string;
  allocated_ppm: number;
  burst_max_ppm: number;
  elastic_freeze_floor_ppm: number;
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
}

export interface PoolCalibrationRow {
  family_id: string;
  bucket_id: string;
  median_full_pool_micro_usd: number;
  sample_count: number;
  unattributed_drift_streak: number;
  updated_at_ms: number;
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

export function utcDayKeyFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function utcDayKeyDaysAgo(nowMs: number, daysAgo: number): string {
  return utcDayKeyFromMs(nowMs - daysAgo * 86_400_000);
}

export async function lookupEnrolledDevice(
  db: D1Database,
  deviceId: string,
): Promise<EnrolledDeviceRecord | null> {
  return await db
    .prepare(
      `SELECT device_id, family_id, public_key_spki_b64, status, last_flushed_at_ms
       FROM devices
       WHERE device_id = ?`,
    )
    .bind(deviceId)
    .first<EnrolledDeviceRecord>();
}

/**
 * Atomically consumes a 15-minute one-time enrollment code via conditional UPDATE
 * (`meta.changes === 1`) and registers the device's Ed25519 SPKI public key.
 * Zero shared secrets are persisted on the server (docs/03 §4.2).
 */
export async function consumeEnrollmentCodeAndRegisterDevice(
  db: D1Database,
  req: AgentEnrollRequest,
  nowMs: number,
): Promise<
  | { ok: true; familyId: string }
  | { ok: false; status: 401 | 409; errorCode: string }
> {
  const codeSha256 = await sha256Hex(req.enrollmentCode.trim());

  const codeRow = await db
    .prepare(
      `SELECT code_sha256, family_id, expires_at_ms, consumed_at_ms
       FROM enrollment_codes
       WHERE code_sha256 = ?`,
    )
    .bind(codeSha256)
    .first<{
      code_sha256: string;
      family_id: string;
      expires_at_ms: number;
      consumed_at_ms: number | null;
    }>();

  if (!codeRow) {
    return { ok: false, status: 401, errorCode: "invalid_enrollment_code" };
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

  // Conditional preemption UPDATE checking affected row count === 1
  const claimRes = await db
    .prepare(
      `UPDATE enrollment_codes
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

  await db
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
         last_flushed_at_ms = excluded.last_flushed_at_ms`,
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

  return { ok: true, familyId: codeRow.family_id };
}

export async function issueOneTimeEnrollmentCode(
  db: D1Database,
  familyId: string,
  nowMs: number,
): Promise<{ enrollmentCode: string; expiresAtMs: number }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const enrollmentCode = `agy-enroll-v1-${bytesToBase64Url(randomBytes)}`;
  const codeSha256 = await sha256Hex(enrollmentCode);
  const expiresAtMs = nowMs + ENROLL_CODE_TTL_MS;

  await db
    .prepare(
      `INSERT INTO enrollment_codes (
         code_sha256, family_id, expires_at_ms, consumed_at_ms, consumed_by_device_id, created_at_ms
       ) VALUES (?, ?, ?, NULL, NULL, ?)`,
    )
    .bind(codeSha256, familyId, expiresAtMs, nowMs)
    .run();

  return { enrollmentCode, expiresAtMs };
}

/**
 * Atomic D1 erasure of a device, its historical events, enrollment record,
 * and net contribution to `usage_rollups_daily` via `db.batch()` (docs/03 §4.3).
 */
export async function eraseDeviceFromD1(
  db: D1Database,
  familyId: string,
  deviceId: string,
  nowMs: number,
): Promise<{ deletedEvents: number }> {
  // Compute device's flushed contributions per (day_key, account_blind_id, bucket_id)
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

  for (const sub of rollupSubtractions.values()) {
    batchStmts.push(
      db
        .prepare(
          `UPDATE usage_rollups_daily
           SET steps_count = MAX(0, steps_count - ?),
               total_tokens = MAX(0, total_tokens - ?),
               cost_micro_usd = MAX(0, cost_micro_usd - ?),
               provisional_count = MAX(0, provisional_count - ?),
               updated_at_ms = ?
           WHERE family_id = ? AND day_key = ? AND account_blind_id = ? AND bucket_id = ?`,
        )
        .bind(
          sub.steps,
          sub.tokens,
          sub.cost,
          sub.prov,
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

  await db.batch(batchStmts);
  return { deletedEvents: existingEvents.length };
}

// ============================================================================
// Dashboard Read Queries — 100% Pre-Aggregated Rollup Reads (<1,000 rows_read)
// ============================================================================

export async function queryDashboardSummary(
  db: D1Database,
  familyId: string,
  nowMs: number,
) {
  const todayKey = utcDayKeyFromMs(nowMs);

  const [family, todayRollupsRes, calibrationsRes, pendingGrantsRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT family_id, privacy_mode, policy_revision, created_at_ms
           FROM families
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .first<FamilyRow>(),
      db
        .prepare(
          `SELECT day_key, account_blind_id, bucket_id, steps_count, total_tokens,
                  cost_micro_usd, provisional_count, e2ee_model_breakdown, updated_at_ms
           FROM usage_rollups_daily
           WHERE family_id = ? AND day_key = ?`,
        )
        .bind(familyId, todayKey)
        .all<DailyRollupRow>(),
      db
        .prepare(
          `SELECT family_id, bucket_id, median_full_pool_micro_usd, sample_count,
                  unattributed_drift_streak, updated_at_ms
           FROM pool_calibrations
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<PoolCalibrationRow>(),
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
    todayTotalSteps += row.steps_count;
    todayTotalTokens += row.total_tokens;
    todayTotalCostMicroUsd += row.cost_micro_usd;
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

  const calibrations = (calibrationsRes.results ?? []).map((c) => ({
    bucketId: c.bucket_id,
    medianFullPoolMicroUsd: c.median_full_pool_micro_usd,
    sampleCount: c.sample_count,
    unattributedDriftStreak: c.unattributed_drift_streak,
    unattributedDriftAlert: c.unattributed_drift_streak >= 2,
    updatedAtMs: c.updated_at_ms,
  }));

  return {
    family: family
      ? {
          familyId: family.family_id,
          privacyMode: family.privacy_mode,
          policyRevision: family.policy_revision,
          createdAtMs: family.created_at_ms,
        }
      : null,
    todayKey,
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
      bucketId: g.bucket_id,
      windowResetAtMs: g.window_reset_at_ms,
      extraPpm: g.extra_ppm,
      status: g.status,
      e2eeReasonBlob: g.e2ee_reason_blob,
      createdAtMs: g.created_at_ms,
    })),
  };
}

/**
 * 30-day trends & member rankings — reads 100% from `usage_rollups_daily`
 * via compound PK prefix `(family_id, day_key >= sinceDayKey)`.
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
    dayEntry.stepsCount += r.steps_count;
    dayEntry.totalTokens += r.total_tokens;
    dayEntry.costMicroUsd += r.cost_micro_usd;
    dayEntry.provisionalCount += r.provisional_count;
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

    const mEntry = memberTotals.get(r.account_blind_id) ?? {
      accountBlindId: r.account_blind_id,
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
      provisionalCount: 0,
    };
    mEntry.stepsCount += r.steps_count;
    mEntry.totalTokens += r.total_tokens;
    mEntry.costMicroUsd += r.cost_micro_usd;
    mEntry.provisionalCount += r.provisional_count;
    memberTotals.set(r.account_blind_id, mEntry);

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
 * Reads ONLY compact metadata tables + today's PK-prefixed `usage_rollups_daily` slice.
 * NEVER touches `usage_events`!
 */
export async function queryDashboardMembers(
  db: D1Database,
  familyId: string,
  nowMs: number,
) {
  const todayKey = utcDayKeyFromMs(nowMs);

  const [accountsRes, devicesRes, policiesRes, todayRollupsRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT account_blind_id, role, access_policy,
                  CASE WHEN access_login_hash IS NOT NULL THEN 1 ELSE 0 END AS has_web_login,
                  e2ee_profile_blob, updated_at_ms
           FROM family_accounts
           WHERE family_id = ?
           ORDER BY role ASC, updated_at_ms ASC`,
        )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          role: "admin" | "member";
          access_policy: "authorized" | "restricted";
          has_web_login: number;
          e2ee_profile_blob: string | null;
          updated_at_ms: number;
        }>(),
      db
        .prepare(
          `SELECT device_id, e2ee_device_label, status, created_at_ms, last_flushed_at_ms
           FROM devices
           WHERE family_id = ?
           ORDER BY created_at_ms DESC`,
        )
        .bind(familyId)
        .all<{
          device_id: string;
          e2ee_device_label: string | null;
          status: "active" | "revoked";
          created_at_ms: number;
          last_flushed_at_ms: number;
        }>(),
      db
        .prepare(
          `SELECT family_id, account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                  elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
           FROM member_quota_policies
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<MemberPolicyRow>(),
      db
        .prepare(
          `SELECT day_key, account_blind_id, bucket_id, steps_count, total_tokens,
                  cost_micro_usd, provisional_count, e2ee_model_breakdown, updated_at_ms
           FROM usage_rollups_daily
           WHERE family_id = ? AND day_key = ?`,
        )
        .bind(familyId, todayKey)
        .all<DailyRollupRow>(),
    ]);

  const policiesByMember = new Map<
    string,
    Array<{
      bucketId: string;
      allocatedPpm: number;
      burstMaxPpm: number;
      elasticFreezeFloorPpm: number;
      hardBlockEnabled: boolean;
      updatedAtMs: number;
    }>
  >();

  for (const p of policiesRes.results ?? []) {
    const list = policiesByMember.get(p.account_blind_id) ?? [];
    list.push({
      bucketId: p.bucket_id,
      allocatedPpm: p.allocated_ppm,
      burstMaxPpm: p.burst_max_ppm,
      elasticFreezeFloorPpm: p.elastic_freeze_floor_ppm,
      hardBlockEnabled: p.hard_block_enabled === 1,
      updatedAtMs: p.updated_at_ms,
    });
    policiesByMember.set(p.account_blind_id, list);
  }

  const todayUsageByMember = new Map<
    string,
    { stepsCount: number; totalTokens: number; costMicroUsd: number }
  >();
  for (const r of todayRollupsRes.results ?? []) {
    const cur = todayUsageByMember.get(r.account_blind_id) ?? {
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
    };
    cur.stepsCount += r.steps_count;
    cur.totalTokens += r.total_tokens;
    cur.costMicroUsd += r.cost_micro_usd;
    todayUsageByMember.set(r.account_blind_id, cur);
  }

  const members = (accountsRes.results ?? []).map((a) => ({
    accountBlindId: a.account_blind_id,
    role: a.role,
    accessPolicy: a.access_policy,
    hasWebLogin: a.has_web_login === 1,
    e2eeProfileBlob: a.e2ee_profile_blob,
    updatedAtMs: a.updated_at_ms,
    policies: policiesByMember.get(a.account_blind_id) ?? [],
    todayUsage: todayUsageByMember.get(a.account_blind_id) ?? {
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
    },
  }));

  const devices = (devicesRes.results ?? []).map((d) => ({
    deviceId: d.device_id,
    e2eeDeviceLabel: d.e2ee_device_label,
    status: d.status,
    createdAtMs: d.created_at_ms,
    lastFlushedAtMs: d.last_flushed_at_ms,
  }));

  return {
    todayKey,
    members,
    devices,
  };
}

/**
 * Paginated `LIMIT 25` event reconciliation query using `idx_events_family_time`.
 */
export async function queryDashboardEventsPage(
  db: D1Database,
  familyId: string,
  beforeMinuteMs: number | null,
  limit = 25,
) {
  const safeLimit = Math.min(25, Math.max(1, Math.floor(limit)));
  const cursorMs =
    beforeMinuteMs !== null && Number.isSafeInteger(beforeMinuteMs)
      ? beforeMinuteMs
      : Number.MAX_SAFE_INTEGER;

  const eventsRes = await db
    .prepare(
      `SELECT device_id, event_id, account_blind_id, bucket_id, occurred_minute_ms,
              window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status, e2ee_detail_blob
       FROM usage_events
       WHERE family_id = ? AND occurred_minute_ms <= ?
       ORDER BY occurred_minute_ms DESC
       LIMIT ?`,
    )
    .bind(familyId, cursorMs, safeLimit)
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

  const nextBeforeMinuteMs =
    events.length === safeLimit
      ? events[events.length - 1]!.occurredMinuteMs - 1
      : null;

  return {
    events,
    nextBeforeMinuteMs,
  };
}
