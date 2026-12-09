import {
  computeMemberPinHashHex,
  computeV2KeyAuthHashHex,
  computeWebHandoffHashHex,
  computeWebSessionHashHex,
} from "./access-jwt.ts";
import type { EnrolledDeviceRecord } from "./auth-ed25519.ts";
import {
  type AgentEnrollRequest,
  CHAT_RETENTION_MS,
  ENROLL_CODE_TTL_MS,
  GRANT_VOTE_TIMEOUT_MS,
  MAX_CHAT_MESSAGES_PER_ROOM,
  MAX_CHAT_ROOM_MEMBERS,
  type OwnerSealedModelItem,
  type PendingGrantSummary,
  WEB_HANDOFF_TTL_MS,
  WEB_MEMBER_SESSION_TTL_MS,
  bytesToBase64Url,
  sha256Hex,
  timingSafeEqualStrings,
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

  const [accountsRes, devicesRes, policiesRes, todayRollupsRes, identitiesRes] =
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
      db
        .prepare(
          `SELECT account_blind_id,
                  CASE WHEN pin_hash IS NOT NULL THEN 1 ELSE 0 END AS has_pin,
                  plugin_installed, active_status, updated_at_ms
           FROM family_member_identities
           WHERE family_id = ?`,
        )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          has_pin: number;
          plugin_installed: number;
          active_status: "installed_active" | "installed_idle" | "not_installed";
          updated_at_ms: number;
        }>()
        .catch(() => ({ results: [] })),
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

  const identityByMember = new Map<
    string,
    {
      hasPin: boolean;
      pluginInstalled: boolean;
      activeStatus: "installed_active" | "installed_idle" | "not_installed";
    }
  >();
  for (const idRow of identitiesRes.results ?? []) {
    const installed = idRow.plugin_installed === 1;
    let activeStatus: "installed_active" | "installed_idle" | "not_installed" =
      "not_installed";
    if (installed) {
      activeStatus =
        nowMs - idRow.updated_at_ms <= 24 * 60 * 60_000
          ? "installed_active"
          : "installed_idle";
    }
    identityByMember.set(idRow.account_blind_id, {
      hasPin: idRow.has_pin === 1,
      pluginInstalled: installed,
      activeStatus,
    });
  }

  const members = (accountsRes.results ?? []).map((a) => {
    const ident = identityByMember.get(a.account_blind_id);
    return {
      accountBlindId: a.account_blind_id,
      role: a.role,
      accessPolicy: a.access_policy,
      hasWebLogin: a.has_web_login === 1,
      hasPin: ident?.hasPin ?? false,
      pluginInstalled: ident?.pluginInstalled ?? false,
      activeStatus: ident?.activeStatus ?? "not_installed",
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

// ============================================================================
// v2.0 Dual-Key Zero-Knowledge Auth, Owner Sealed Models, Majority Voting & Chat
// ============================================================================

export interface FamilyV2KeysRow {
  family_id: string;
  member_auth_hash: string;
  owner_auth_hash: string;
  admin_public_key_spki_b64: string;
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
    keyVersion: number;
    nowMs: number;
  },
): Promise<void> {
  const [memberAuthHash, ownerAuthHash] = await Promise.all([
    computeV2KeyAuthHashHex(pepper, "member", params.memberAuthProofHex),
    computeV2KeyAuthHashHex(pepper, "owner", params.ownerAuthProofHex),
  ]);

  await db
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
         updated_at_ms = excluded.updated_at_ms`,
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
    )
    .run();
}

export async function getFamilyV2Keys(
  db: D1Database,
  familyId: string,
): Promise<FamilyV2KeysRow | null> {
  try {
    return await db
      .prepare(
        `SELECT family_id, member_auth_hash, owner_auth_hash, admin_public_key_spki_b64,
                wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
                key_version, updated_at_ms
         FROM family_v2_keys
         WHERE family_id = ?`,
      )
      .bind(familyId)
      .first<FamilyV2KeysRow>();
  } catch {
    return null;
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
  const pinHash = await computeMemberPinHashHex(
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
         pin_hash = excluded.pin_hash,
         updated_at_ms = excluded.updated_at_ms`,
    )
    .bind(params.familyId, params.accountBlindId, pinHash, params.nowMs)
    .run();
}

export async function claimWebMemberSessionWithPin(
  db: D1Database,
  pepper: string,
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
  | { ok: false; status: 401 | 403 | 404; errorCode: string }
> {
  const [accountRow, identRow] = await Promise.all([
    db
      .prepare(
        `SELECT account_blind_id, access_policy
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.accountBlindId)
      .first<{
        account_blind_id: string;
        access_policy: "authorized" | "restricted";
      }>(),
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
  if (!identRow?.pin_hash) {
    return { ok: false, status: 401, errorCode: "member_pin_not_configured" };
  }
  const providedHash = await computeMemberPinHashHex(
    pepper,
    params.familyId,
    params.accountBlindId,
    params.memberPin,
  );
  if (!timingSafeEqualStrings(providedHash, identRow.pin_hash)) {
    return { ok: false, status: 401, errorCode: "invalid_member_pin" };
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
  | { ok: false; status: 401 | 409; errorCode: string }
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

  const acct = await db
    .prepare(
      `SELECT access_policy FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, row.account_blind_id)
    .first<{ access_policy: "authorized" | "restricted" }>();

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

export async function upsertOwnerSealedModelBlobs(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string;
    items: OwnerSealedModelItem[];
    nowMs: number;
  },
): Promise<void> {
  if (params.items.length === 0) return;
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

export async function queryOwnerSealedModels(
  db: D1Database,
  familyId: string,
  scopeType?: "window" | "daily",
) {
  const [keysRow, rowsRes] = await Promise.all([
    getFamilyV2Keys(db, familyId),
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

  return {
    v2KeysConfigured: Boolean(keysRow),
    keyVersion: keysRow?.key_version ?? 0,
    adminPublicKeySpkiB64: keysRow?.admin_public_key_spki_b64 ?? null,
    wrappedAdminPrivateKeyBlob: keysRow?.wrapped_admin_private_key_blob ?? null,
    wrappedFamilyKeyForOwnerBlob:
      keysRow?.wrapped_family_key_for_owner_blob ?? null,
    items: (rowsRes.results ?? []).map((r) => ({
      scopeType: r.scope_type,
      scopeKey: r.scope_key,
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      sealedModelBlob: r.sealed_model_blob,
      updatedAtMs: r.updated_at_ms,
    })),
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
  },
): Promise<PendingGrantSummary> {
  const countRow = await db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM family_accounts
       WHERE family_id = ? AND access_policy = 'authorized'`,
    )
    .bind(params.familyId)
    .first<{ cnt: number }>();

  const eligibleVoterCount = Math.max(1, Number(countRow?.cnt ?? 1));
  const requiredApprovals = Math.floor(eligibleVoterCount / 2) + 1;
  const timeoutCap = params.nowMs + GRANT_VOTE_TIMEOUT_MS;
  const expiresAtMs =
    params.windowResetAtMs > params.nowMs
      ? Math.min(params.windowResetAtMs, timeoutCap)
      : timeoutCap;

  await db
    .prepare(
      `INSERT INTO quota_override_grants (
         grant_id, family_id, account_blind_id, bucket_id, window_reset_at_ms,
         extra_ppm, status, e2ee_reason_blob, created_at_ms, decided_at_ms
       ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, NULL)`,
    )
    .bind(
      params.grantId,
      params.familyId,
      params.accountBlindId,
      params.bucketId,
      params.windowResetAtMs,
      params.extraPpm,
      params.e2eeReasonBlob,
      params.nowMs,
    )
    .run();

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO quota_grant_meta (
             grant_id, family_id, eligible_voter_count, required_approvals,
             expires_at_ms, approve_count, reject_count, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, 1, 0, ?)`,
        )
        .bind(
          params.grantId,
          params.familyId,
          eligibleVoterCount,
          requiredApprovals,
          expiresAtMs,
          params.nowMs,
        ),
      db
        .prepare(
          `INSERT OR IGNORE INTO quota_grant_votes (
             grant_id, family_id, voter_account_blind_id, vote, voted_at_ms
           ) VALUES (?, ?, ?, 'approve', ?)`,
        )
        .bind(
          params.grantId,
          params.familyId,
          params.accountBlindId,
          params.nowMs,
        ),
    ]);
  } catch {
    // Compatible with pre-0002 DB
  }

  return {
    grantId: params.grantId,
    accountBlindId: params.accountBlindId,
    bucketId: params.bucketId,
    windowResetAtMs: params.windowResetAtMs,
    extraPpm: params.extraPpm,
    status: "pending",
    e2eeReasonBlob: params.e2eeReasonBlob,
    approveCount: 1,
    rejectCount: 0,
    requiredApprovals,
    eligibleVoterCount,
    myVote: "approve",
    expiresAtMs,
    createdAtMs: params.nowMs,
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
  const grantsRes = await (params.pendingOnly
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

  const grants = grantsRes.results ?? [];
  if (grants.length === 0) return [];

  const [metaRes, myVotesRes] = await Promise.all([
    db
      .prepare(
        `SELECT grant_id, eligible_voter_count, required_approvals, expires_at_ms,
                approve_count, reject_count
         FROM quota_grant_meta
         WHERE family_id = ?`,
      )
      .bind(params.familyId)
      .all<{
        grant_id: string;
        eligible_voter_count: number;
        required_approvals: number;
        expires_at_ms: number;
        approve_count: number;
        reject_count: number;
      }>()
      .catch(() => ({ results: [] })),
    params.viewerAccountBlindId
      ? db
          .prepare(
            `SELECT grant_id, vote
             FROM quota_grant_votes
             WHERE family_id = ? AND voter_account_blind_id = ?`,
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
    const expiresAtMs = meta?.expires_at_ms ?? g.created_at_ms + GRANT_VOTE_TIMEOUT_MS;
    const expired = g.status === "pending" && params.nowMs > expiresAtMs;
    if (params.pendingOnly && expired) continue;
    out.push({
      grantId: g.grant_id,
      accountBlindId: g.account_blind_id,
      bucketId: g.bucket_id,
      windowResetAtMs: g.window_reset_at_ms,
      extraPpm: g.extra_ppm,
      status: expired ? "expired" : g.status,
      e2eeReasonBlob: g.e2ee_reason_blob,
      approveCount: meta?.approve_count ?? (g.status === "approved" ? 1 : 0),
      rejectCount: meta?.reject_count ?? (g.status === "rejected" ? 1 : 0),
      requiredApprovals: meta?.required_approvals ?? 1,
      eligibleVoterCount: meta?.eligible_voter_count ?? 1,
      myVote: myVoteMap.get(g.grant_id) ?? null,
      expiresAtMs,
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
  const voterRow = await db
    .prepare(
      `SELECT access_policy
       FROM family_accounts
       WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.voterAccountBlindId)
    .first<{ access_policy: "authorized" | "restricted" }>();

  if (!voterRow || voterRow.access_policy !== "authorized") {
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

  let metaRow = await db
    .prepare(
      `SELECT eligible_voter_count, required_approvals, expires_at_ms
       FROM quota_grant_meta
       WHERE family_id = ? AND grant_id = ?`,
    )
    .bind(params.familyId, params.grantId)
    .first<{
      eligible_voter_count: number;
      required_approvals: number;
      expires_at_ms: number;
    }>();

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

  if (params.nowMs > metaRow.expires_at_ms) {
    await db
      .prepare(
        `UPDATE quota_override_grants SET status = 'rejected', decided_at_ms = ? WHERE family_id = ? AND grant_id = ?`,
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
    (eligibleVoterCount <= 1 || nonRequesterApproved);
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

  const stmts: D1PreparedStatement[] = [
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

  if (newlyDecided !== null) {
    stmts.push(
      db
        .prepare(
          `UPDATE quota_override_grants
           SET status = ?, decided_at_ms = ?
           WHERE family_id = ? AND grant_id = ?`,
        )
        .bind(newlyDecided, params.nowMs, params.familyId, params.grantId),
    );
    if (newlyDecided === "approved") {
      stmts.push(
        db
          .prepare(
            `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
          )
          .bind(params.familyId),
      );
    }
  }
  await db.batch(stmts);

  if (newlyDecided === "approved") {
    const revRow = await db
      .prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
      .bind(params.familyId)
      .first<{ policy_revision: number }>();
    policyRevision = revRow?.policy_revision ?? 1;
  }

  return {
    ok: true,
    newlyDecided,
    policyRevision,
    grant: {
      grantId: grantRow.grant_id,
      accountBlindId: grantRow.account_blind_id,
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
      createdAtMs: grantRow.created_at_ms,
    },
  };
}

export async function listChatRoomsForAccount(
  db: D1Database,
  params: {
    familyId: string;
    accountBlindId: string | null;
    isAdmin: boolean;
  },
) {
  const [roomsRes, membershipsRes, familyMembersRes] = await Promise.all([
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
         ORDER BY role ASC, updated_at_ms ASC`,
      )
      .bind(params.familyId)
      .all<{
        account_blind_id: string;
        access_policy: "authorized" | "restricted";
        e2ee_profile_blob: string | null;
      }>(),
  ]);

  const membersByRoom = new Map<string, string[]>();
  for (const m of membershipsRes.results ?? []) {
    const list = membersByRoom.get(m.room_id) ?? [];
    list.push(m.account_blind_id);
    membersByRoom.set(m.room_id, list);
  }

  const rooms = (roomsRes.results ?? [])
    .map((r) => ({
      roomId: r.room_id,
      e2eeRoomNameBlob: r.e2ee_room_name_blob,
      creatorAccountBlindId: r.creator_account_blind_id,
      keyVersion: r.key_version,
      isDefaultFamilyRoom: r.is_default_family_room === 1,
      memberAccountBlindIds: membersByRoom.get(r.room_id) ?? [],
      createdAtMs: r.created_at_ms,
    }))
    .filter((r) => {
      if (params.isAdmin) return true;
      if (!params.accountBlindId) return r.isDefaultFamilyRoom;
      return r.memberAccountBlindIds.includes(params.accountBlindId);
    });

  return {
    rooms,
    familyMembers: (familyMembersRes.results ?? []).map((m) => ({
      accountBlindId: m.account_blind_id,
      accessPolicy: m.access_policy,
      e2eeProfileBlob: m.e2ee_profile_blob,
    })),
  };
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
    nowMs: number;
  },
): Promise<{ ok: true; roomId: string; memberAccountBlindIds: string[] } | { ok: false; status: 400 | 403; errorCode: string }> {
  const uniqueMembers = Array.from(
    new Set([params.creatorAccountBlindId, ...params.memberAccountBlindIds]),
  );
  if (uniqueMembers.length === 0 || uniqueMembers.length > MAX_CHAT_ROOM_MEMBERS) {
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
  await db.batch(stmts);
  return { ok: true, roomId: params.roomId, memberAccountBlindIds: uniqueMembers };
}

export async function updateChatRoomMemberInD1(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    op: "add" | "remove";
    accountBlindId: string;
    nowMs: number;
  },
): Promise<{ ok: true } | { ok: false; status: 400 | 403 | 404; errorCode: string }> {
  const roomRow = await db
    .prepare(`SELECT room_id FROM chat_rooms WHERE family_id = ? AND room_id = ?`)
    .bind(params.familyId, params.roomId)
    .first<{ room_id: string }>();
  if (!roomRow) {
    return { ok: false, status: 404, errorCode: "room_not_found" };
  }

  if (params.op === "remove") {
    await db
      .prepare(
        `DELETE FROM chat_room_members WHERE family_id = ? AND room_id = ? AND account_blind_id = ?`,
      )
      .bind(params.familyId, params.roomId, params.accountBlindId)
      .run();
    return { ok: true };
  }

  const acct = await db
    .prepare(
      `SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.accountBlindId)
    .first<{ account_blind_id: string }>();
  if (!acct) {
    return { ok: false, status: 403, errorCode: "member_not_in_family" };
  }

  const existing = await db
    .prepare(
      `SELECT account_blind_id FROM chat_room_members WHERE family_id = ? AND room_id = ?`,
    )
    .bind(params.familyId, params.roomId)
    .all<{ account_blind_id: string }>();
  const currentMembers = (existing.results ?? []).map((r) => r.account_blind_id);
  if (
    !currentMembers.includes(params.accountBlindId) &&
    currentMembers.length >= MAX_CHAT_ROOM_MEMBERS
  ) {
    return { ok: false, status: 400, errorCode: "room_member_limit_exceeded" };
  }

  await db
    .prepare(
      `INSERT OR IGNORE INTO chat_room_members (
         room_id, family_id, account_blind_id, joined_at_ms
       ) VALUES (?, ?, ?, ?)`,
    )
    .bind(params.roomId, params.familyId, params.accountBlindId, params.nowMs)
    .run();
  return { ok: true };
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
      messages: Array<{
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
    .prepare(`SELECT room_id, is_default_family_room FROM chat_rooms WHERE family_id = ? AND room_id = ?`)
    .bind(params.familyId, params.roomId)
    .first<{ room_id: string; is_default_family_room: number }>();
  if (!room) {
    return { ok: false, status: 404, errorCode: "room_not_found" };
  }

  if (!params.isAdmin) {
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
  const res = await db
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

  const messages = (res.results ?? [])
    .map((m) => ({
      msgId: m.msg_id,
      roomId: m.room_id,
      senderAccountBlindId: m.sender_account_blind_id,
      msgKind: m.msg_kind,
      e2eeBodyBlob: m.e2ee_body_blob,
      sentAtMs: m.sent_at_ms,
    }))
    .reverse();

  return { ok: true, messages };
}

export async function insertChatMessageAndPrune(
  db: D1Database,
  params: {
    familyId: string;
    roomId: string;
    msgId: string;
    senderAccountBlindId: string;
    msgKind: "text" | "quota_card" | "grant_ref";
    e2eeBodyBlob: string;
    sentAtMs: number;
    nowMs: number;
  },
): Promise<{ ok: true; msgId: string } | { ok: false; status: 403 | 404; errorCode: string }> {
  const mem = await db
    .prepare(
      `SELECT account_blind_id
       FROM chat_room_members
       WHERE family_id = ? AND room_id = ? AND account_blind_id = ?`,
    )
    .bind(params.familyId, params.roomId, params.senderAccountBlindId)
    .first<{ account_blind_id: string }>();

  if (!mem) {
    return { ok: false, status: 403, errorCode: "not_room_member" };
  }

  const cutoffMs = params.nowMs - CHAT_RETENTION_MS;
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO chat_messages (
           msg_id, room_id, family_id, sender_account_blind_id,
           msg_kind, e2ee_body_blob, sent_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        params.msgId,
        params.roomId,
        params.familyId,
        params.senderAccountBlindId,
        params.msgKind,
        params.e2eeBodyBlob,
        params.sentAtMs,
      ),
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
  ]);

  return { ok: true, msgId: params.msgId };
}
