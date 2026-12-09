import {
  getFamilyV2Keys,
  listGrantsWithVotes,
  markMemberPluginInstalled,
  upsertOwnerSealedModelBlobs,
  utcDayKeyFromMs,
} from "./d1-storage.ts";
import {
  DEVICE_FLUSH_TOUCH_INTERVAL_MS,
  DO_FLUSH_INTERVAL_MS,
  type Env,
  INGESTED_RETENTION_MS,
  LEASE_MAX_TTL_MS,
  type MyBucketBudgetView,
  NONCE_TTL_MS,
  type PeerActiveLeaseView,
  type PendingGrantSummary,
  type ReconciliationBucketStatus,
  type SyncPulseRequest,
  type SyncPulseResponse,
  getNowMs,
} from "./types.ts";

interface CachedMemberMeta {
  accountBlindId: string;
  role: "admin" | "member";
  accessPolicy: "authorized" | "restricted";
}

interface CachedBucketPolicy {
  allocatedPpm: number;
  burstMaxPpm: number;
  elasticFreezeFloorPpm: number;
  hardBlockEnabled: boolean;
}

interface CachedGrant {
  grantId: string;
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  extraPpm: number;
}

interface CachedFamilyPolicySnapshot {
  familyId: string;
  policyRevision: number;
  members: Map<string, CachedMemberMeta>;
  policies: Map<string, CachedBucketPolicy>; // key: "<accountBlindId>|<bucketId>"
  approvedGrants: CachedGrant[];
  pendingGrants: PendingGrantSummary[];
  poolFullMicroUsd: Map<string, number>; // key: "<bucketId>"
  adminPublicKeySpkiB64: string | null;
}

const DEFAULT_allocatedPpm = 250_000;
const DEFAULT_burstMaxPpm = 500_000;
const DEFAULT_elasticFreezeFloorPpm = 200_000;

function defaultFullPoolMicroUsd(bucketId: string): number {
  return bucketId.includes("weekly") ? 25_000_000 : 5_000_000;
}

export interface InternalPulseEnvelope {
  familyId: string;
  deviceId: string;
  nonce: string;
  deviceLastFlushedAtMs: number;
  pulse: SyncPulseRequest;
}

export interface InternalEraseDeviceRequest {
  familyId: string;
  deviceId: string;
  nonce?: string;
}

export interface InternalPolicyNotifyRequest {
  familyId: string;
  policyRevision: number;
  reason:
    | "policy_updated"
    | "grant_decided"
    | "member_updated"
    | "v2_keys_updated"
    | "grant_created"
    | "grant_voted";
  grantId?: string;
  accountBlindId?: string;
  bucketId?: string;
  extraPpm?: number;
}

export interface InternalBroadcastRequest {
  familyId: string;
  frame: Record<string, unknown>;
  reloadPolicy?: boolean;
}

/**
 * `FamilyHubDO` — Single-family SQLite Durable Object coordinator (docs/03 §5.1).
 *
 * Implements:
 *   1. Exact 5 embedded SQLite tables (`active_leases`, `window_ledger_live`,
 *      `ingested_events`, `pending_d1_flush`, `seen_nonces`);
 *   2. Atomic 120s Nonce anti-replay (`409 replay_detected`);
 *   3. Cross-flush idempotent event state machine (`inserted` / `unchanged` / `updated`
 *      with exact `new - old` deltas on `window_ledger_live` & `pending_d1_flush`);
 *   4. 6-choose-N guaranteed floor + elastic burst pool + `<20%` elastic freeze +
 *      window-scoped `quota_override_grants`;
 *   5. Zero-leakage `{ serverTimeMs, accountMatched: false }` when personal account mismatches;
 *   6. WebSocket Hibernation (`ping` -> `pong` edge auto-response, `LEASE_UPDATED`, `POLICY_UPDATED`);
 *   7. 180s self-healing lease expiry & 5-minute batch D1 flush (`alarm()` sleeping at 0 cost when idle).
 */
export class FamilyHubDO implements DurableObject {
  protected readonly ctx: DurableObjectState;
  protected readonly env: Env;
  private schemaReady = false;
  private familyIdHint: string | null = null;
  private cachedPolicy: CachedFamilyPolicySnapshot | null = null;
  private pendingRollupBreakdowns = new Map<string, string>(); // "<dayKey>|<accountBlindId>|<bucketId>" -> e2eeBlob

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    if (
      typeof this.ctx.setWebSocketAutoResponse === "function" &&
      typeof WebSocketRequestResponsePair !== "undefined"
    ) {
      this.ctx.setWebSocketAutoResponse(
        new WebSocketRequestResponsePair("ping", "pong"),
      );
    }
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;
    const sql = this.ctx.storage.sql;

    // 1. 180-second self-healing cooperative lease table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS active_leases (
        lease_id             TEXT PRIMARY KEY,
        device_id            TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        workload_kind        TEXT NOT NULL CHECK (workload_kind IN ('interactive', 'heavy_goal', 'heavy_swarm')),
        est_burn_ppm_per_min INTEGER NOT NULL DEFAULT 0,
        e2ee_hint_blob       TEXT,
        started_at_ms        INTEGER NOT NULL,
        expires_at_ms        INTEGER NOT NULL
      )
    `);

    // 2. Current quota window hot ledger cache
    sql.exec(`
      CREATE TABLE IF NOT EXISTS window_ledger_live (
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        window_reset_at_ms   INTEGER NOT NULL,
        used_cost_micro_usd  INTEGER NOT NULL DEFAULT 0,
        used_estimated_ppm   INTEGER NOT NULL DEFAULT 0,
        official_rem_ppm     INTEGER,
        updated_at_ms        INTEGER NOT NULL,
        PRIMARY KEY (account_blind_id, bucket_id)
      )
    `);

    // 3. Cross-flush 90-day idempotent deduplication & step-amendment baseline table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS ingested_events (
        device_id            TEXT NOT NULL,
        event_id             TEXT NOT NULL,
        account_blind_id     TEXT NOT NULL,
        bucket_id            TEXT NOT NULL,
        day_key              TEXT NOT NULL,
        window_reset_at_ms   INTEGER NOT NULL,
        total_tokens         INTEGER NOT NULL,
        cost_micro_usd       INTEGER NOT NULL,
        pricing_status       TEXT NOT NULL CHECK (pricing_status IN ('priced', 'provisional_priced')),
        payload_hash         TEXT NOT NULL,
        ingested_at_ms       INTEGER NOT NULL,
        PRIMARY KEY (device_id, event_id)
      )
    `);

    // 4. 5-minute batch D1 flush net-delta buffer
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pending_d1_flush (
        device_id             TEXT NOT NULL,
        event_id              TEXT NOT NULL,
        account_blind_id      TEXT NOT NULL,
        bucket_id             TEXT NOT NULL,
        day_key               TEXT NOT NULL,
        occurred_minute_ms    INTEGER NOT NULL,
        window_reset_at_ms    INTEGER NOT NULL,
        latest_total_tokens   INTEGER NOT NULL,
        latest_cost_micro_usd INTEGER NOT NULL,
        latest_pricing_status TEXT NOT NULL CHECK (latest_pricing_status IN ('priced', 'provisional_priced')),
        e2ee_detail_blob      TEXT,
        payload_hash          TEXT NOT NULL,
        delta_steps_count     INTEGER NOT NULL DEFAULT 0,
        delta_total_tokens    INTEGER NOT NULL DEFAULT 0,
        delta_cost_micro_usd  INTEGER NOT NULL DEFAULT 0,
        delta_provisional     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (device_id, event_id)
      )
    `);

    // 5. 120-second sliding anti-replay Nonce table
    sql.exec(`
      CREATE TABLE IF NOT EXISTS seen_nonces (
        nonce_key            TEXT PRIMARY KEY,
        expires_at_ms        INTEGER NOT NULL
      )
    `);

    // 6. Real-time Anti-Carpool Pool Reconciliation state (ghost-drop & unattributed drift tracker)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS pool_reconciliation_state (
        bucket_id               TEXT PRIMARY KEY,
        window_reset_at_ms      INTEGER NOT NULL DEFAULT 0,
        last_official_rem_ppm   INTEGER NOT NULL DEFAULT 1000000,
        last_reported_total_ppm INTEGER NOT NULL DEFAULT 0,
        ghost_drop_ppm          INTEGER NOT NULL DEFAULT 0,
        drift_streak            INTEGER NOT NULL DEFAULT 0,
        updated_at_ms           INTEGER NOT NULL
      )
    `);

    // 7. Live installed-plugin seat pulse tracker (zero timestamps exposed to members)
    sql.exec(`
      CREATE TABLE IF NOT EXISTS member_activity_live (
        account_blind_id        TEXT PRIMARY KEY,
        device_id               TEXT NOT NULL,
        last_pulse_at_ms        INTEGER NOT NULL
      )
    `);

    this.schemaReady = true;
  }

  private async rememberFamilyId(familyId: string): Promise<void> {
    if (this.familyIdHint !== familyId) {
      this.familyIdHint = familyId;
      await this.ctx.storage.put("meta:family_id", familyId);
    }
  }

  private async resolveFamilyId(): Promise<string | null> {
    if (this.familyIdHint) return this.familyIdHint;
    const stored = await this.ctx.storage.get<string>("meta:family_id");
    if (stored) {
      this.familyIdHint = stored;
      return stored;
    }
    if (this.ctx.id.name) {
      this.familyIdHint = this.ctx.id.name;
      return this.ctx.id.name;
    }
    return null;
  }

  private checkAndRecordNonceSync(
    deviceId: string,
    nonce: string,
    nowMs: number,
  ): boolean {
    this.ensureSchema();
    const sql = this.ctx.storage.sql;
    const nonceKey = `${deviceId}:${nonce}`;

    return this.ctx.storage.transactionSync(() => {
      sql.exec(`DELETE FROM seen_nonces WHERE expires_at_ms <= ?`, nowMs);
      const existing = sql
        .exec<{ expires_at_ms: number }>(
          `SELECT expires_at_ms FROM seen_nonces WHERE nonce_key = ?`,
          nonceKey,
        )
        .toArray();
      if (existing.length > 0 && existing[0]!.expires_at_ms > nowMs) {
        return false;
      }
      sql.exec(
        `INSERT OR REPLACE INTO seen_nonces (nonce_key, expires_at_ms) VALUES (?, ?)`,
        nonceKey,
        nowMs + NONCE_TTL_MS,
      );
      return true;
    });
  }

  private async loadPolicySnapshot(
    familyId: string,
    forceReload = false,
  ): Promise<CachedFamilyPolicySnapshot> {
    if (
      !forceReload &&
      this.cachedPolicy &&
      this.cachedPolicy.familyId === familyId
    ) {
      return this.cachedPolicy;
    }

    const [
      familyRow,
      membersRes,
      policiesRes,
      grantsRes,
      calibrationsRes,
      v2KeysRow,
      pendingGrantsList,
    ] = await Promise.all([
      this.env.DB.prepare(
        `SELECT family_id, policy_revision FROM families WHERE family_id = ?`,
      )
        .bind(familyId)
        .first<{ family_id: string; policy_revision: number }>(),
      this.env.DB.prepare(
        `SELECT account_blind_id, role, access_policy
         FROM family_accounts
         WHERE family_id = ?`,
      )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          role: "admin" | "member";
          access_policy: "authorized" | "restricted";
        }>(),
      this.env.DB.prepare(
        `SELECT account_blind_id, bucket_id, allocated_ppm, burst_max_ppm,
                elastic_freeze_floor_ppm, hard_block_enabled
         FROM member_quota_policies
         WHERE family_id = ?`,
      )
        .bind(familyId)
        .all<{
          account_blind_id: string;
          bucket_id: string;
          allocated_ppm: number;
          burst_max_ppm: number;
          elastic_freeze_floor_ppm: number;
          hard_block_enabled: number;
        }>(),
      this.env.DB.prepare(
        `SELECT grant_id, account_blind_id, bucket_id, window_reset_at_ms, extra_ppm
         FROM quota_override_grants
         WHERE family_id = ? AND status = 'approved'`,
      )
        .bind(familyId)
        .all<{
          grant_id: string;
          account_blind_id: string;
          bucket_id: string;
          window_reset_at_ms: number;
          extra_ppm: number;
        }>(),
      this.env.DB.prepare(
        `SELECT bucket_id, median_full_pool_micro_usd
         FROM pool_calibrations
         WHERE family_id = ?`,
      )
        .bind(familyId)
        .all<{ bucket_id: string; median_full_pool_micro_usd: number }>(),
      getFamilyV2Keys(this.env.DB, familyId),
      listGrantsWithVotes(this.env.DB, {
        familyId,
        pendingOnly: true,
        nowMs: getNowMs(this.env),
      }).catch(() => [] as PendingGrantSummary[]),
    ]);

    const members = new Map<string, CachedMemberMeta>();
    for (const m of membersRes.results ?? []) {
      members.set(m.account_blind_id, {
        accountBlindId: m.account_blind_id,
        role: m.role,
        accessPolicy: m.access_policy,
      });
    }

    const policies = new Map<string, CachedBucketPolicy>();
    for (const p of policiesRes.results ?? []) {
      policies.set(`${p.account_blind_id}|${p.bucket_id}`, {
        allocatedPpm: p.allocated_ppm,
        burstMaxPpm: p.burst_max_ppm,
        elasticFreezeFloorPpm: p.elastic_freeze_floor_ppm,
        hardBlockEnabled: p.hard_block_enabled === 1,
      });
    }

    const approvedGrants: CachedGrant[] = (grantsRes.results ?? []).map(
      (g) => ({
        grantId: g.grant_id,
        accountBlindId: g.account_blind_id,
        bucketId: g.bucket_id,
        windowResetAtMs: g.window_reset_at_ms,
        extraPpm: g.extra_ppm,
      }),
    );

    const poolFullMicroUsd = new Map<string, number>();
    for (const c of calibrationsRes.results ?? []) {
      if (c.median_full_pool_micro_usd > 0) {
        poolFullMicroUsd.set(c.bucket_id, c.median_full_pool_micro_usd);
      }
    }

    const snapshot: CachedFamilyPolicySnapshot = {
      familyId,
      policyRevision: familyRow?.policy_revision ?? 1,
      members,
      policies,
      approvedGrants,
      pendingGrants: pendingGrantsList,
      poolFullMicroUsd,
      adminPublicKeySpkiB64: v2KeysRow?.admin_public_key_spki_b64 ?? null,
    };
    this.cachedPolicy = snapshot;
    return snapshot;
  }

  private estimatePpm(
    usedCostMicroUsd: number,
    bucketId: string,
    policySnap: CachedFamilyPolicySnapshot,
  ): number {
    const fullMicroUsd =
      policySnap.poolFullMicroUsd.get(bucketId) ??
      defaultFullPoolMicroUsd(bucketId);
    if (usedCostMicroUsd <= 0) return 0;
    return Math.min(
      1_000_000,
      Math.max(0, Math.round((usedCostMicroUsd * 1_000_000) / fullMicroUsd)),
    );
  }

  private listPeerLeasesForDevice(
    excludeDeviceId: string | null,
    nowMs: number,
  ): PeerActiveLeaseView[] {
    const sql = this.ctx.storage.sql;
    const rows = excludeDeviceId
      ? sql
          .exec<{
            lease_id: string;
            bucket_id: string;
            workload_kind: "interactive" | "heavy_goal" | "heavy_swarm";
            est_burn_ppm_per_min: number;
            expires_at_ms: number;
            e2ee_hint_blob: string | null;
          }>(
            `SELECT lease_id, bucket_id, workload_kind, est_burn_ppm_per_min, expires_at_ms, e2ee_hint_blob
             FROM active_leases
             WHERE expires_at_ms > ? AND device_id != ?
             ORDER BY expires_at_ms DESC`,
            nowMs,
            excludeDeviceId,
          )
          .toArray()
      : sql
          .exec<{
            lease_id: string;
            bucket_id: string;
            workload_kind: "interactive" | "heavy_goal" | "heavy_swarm";
            est_burn_ppm_per_min: number;
            expires_at_ms: number;
            e2ee_hint_blob: string | null;
          }>(
            `SELECT lease_id, bucket_id, workload_kind, est_burn_ppm_per_min, expires_at_ms, e2ee_hint_blob
             FROM active_leases
             WHERE expires_at_ms > ?
             ORDER BY expires_at_ms DESC`,
            nowMs,
          )
          .toArray();

    // Strictly omit accountBlindId, deviceId, and startedAtMs for intra-family privacy!
    return rows.map((r) => {
      const base: PeerActiveLeaseView = {
        leaseId: r.lease_id,
        bucketId: r.bucket_id,
        workloadKind: r.workload_kind,
        estBurnPpmPerMin: r.est_burn_ppm_per_min,
        expiresAtMs: r.expires_at_ms,
      };
      if (r.e2ee_hint_blob) {
        base.e2eeHintBlob = r.e2ee_hint_blob;
      }
      return base;
    });
  }

  private broadcastLeaseUpdated(nowMs: number): void {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;

    for (const ws of sockets) {
      const tags = this.ctx.getTags(ws);
      const deviceTag = tags.find((t) => t.startsWith("device:"));
      const recipientDeviceId = deviceTag ? deviceTag.slice(7) : null;
      const peerActiveLeases = this.listPeerLeasesForDevice(
        recipientDeviceId,
        nowMs,
      );
      try {
        ws.send(
          JSON.stringify({
            type: "LEASE_UPDATED",
            serverTimeMs: nowMs,
            peerActiveLeases,
          }),
        );
      } catch {
        // Disconnected socket will be cleaned up by webSocketClose/webSocketError
      }
    }
  }

  private broadcastPolicyUpdated(
    nowMs: number,
    payload: InternalPolicyNotifyRequest,
  ): void {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;
    const frame = JSON.stringify({
      type: "POLICY_UPDATED",
      serverTimeMs: nowMs,
      policyRevision: payload.policyRevision,
      reason: payload.reason,
      ...(payload.grantId ? { grantId: payload.grantId } : {}),
      ...(payload.accountBlindId
        ? { accountBlindId: payload.accountBlindId }
        : {}),
      ...(payload.bucketId ? { bucketId: payload.bucketId } : {}),
      ...(typeof payload.extraPpm === "number"
        ? { extraPpm: payload.extraPpm }
        : {}),
    });
    for (const ws of sockets) {
      try {
        ws.send(frame);
      } catch {
        // Ignore stale socket send error
      }
    }
  }

  private broadcastGenericFrame(frame: Record<string, unknown>): void {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) return;
    const raw = JSON.stringify(frame);
    for (const ws of sockets) {
      try {
        ws.send(raw);
      } catch {
        // Ignore stale socket send error
      }
    }
  }

  private computeReconciliationStatuses(
    nowMs: number,
    policySnap: CachedFamilyPolicySnapshot | null,
    updateGhostTracker = false,
  ): ReconciliationBucketStatus[] {
    const sql = this.ctx.storage.sql;
    const allLiveRows = sql
      .exec<{
        account_blind_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        updated_at_ms: number;
      }>(
        `SELECT account_blind_id, bucket_id, window_reset_at_ms,
                used_estimated_ppm, official_rem_ppm, updated_at_ms
         FROM window_ledger_live`,
      )
      .toArray();

    const monitoredRows = sql
      .exec<{ account_blind_id: string; last_pulse_at_ms: number }>(
        `SELECT account_blind_id, last_pulse_at_ms FROM member_activity_live`,
      )
      .toArray();
    const monitoredSet = new Set(monitoredRows.map((r) => r.account_blind_id));
    let unmonitoredCount = 0;
    if (policySnap) {
      for (const m of policySnap.members.values()) {
        if (!monitoredSet.has(m.accountBlindId)) {
          unmonitoredCount += 1;
        }
      }
    }

    const byBucket = new Map<
      string,
      Array<{
        account_blind_id: string;
        window_reset_at_ms: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        updated_at_ms: number;
      }>
    >();
    for (const row of allLiveRows) {
      if (row.bucket_id.toLowerCase().includes("flow")) continue;
      const list = byBucket.get(row.bucket_id) ?? [];
      list.push(row);
      byBucket.set(row.bucket_id, list);
    }

    const results: ReconciliationBucketStatus[] = [];
    for (const [bucketId, rows] of Array.from(byBucket.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      let currentWindow = 0;
      let latestOfficialRemPpm: number | null = null;
      let latestOfficialTs = -1;
      for (const r of rows) {
        if (r.window_reset_at_ms > currentWindow) {
          currentWindow = r.window_reset_at_ms;
        }
        if (r.official_rem_ppm !== null && r.updated_at_ms > latestOfficialTs) {
          latestOfficialTs = r.updated_at_ms;
          latestOfficialRemPpm = r.official_rem_ppm;
        }
      }
      if (latestOfficialRemPpm === null) continue;

      let reportedTotalPpm = 0;
      for (const r of rows) {
        if (r.window_reset_at_ms === currentWindow) {
          reportedTotalPpm += r.used_estimated_ppm;
        }
      }

      const prevState = sql
        .exec<{
          window_reset_at_ms: number;
          last_official_rem_ppm: number;
          last_reported_total_ppm: number;
          ghost_drop_ppm: number;
          drift_streak: number;
        }>(
          `SELECT window_reset_at_ms, last_official_rem_ppm, last_reported_total_ppm,
                  ghost_drop_ppm, drift_streak
           FROM pool_reconciliation_state
           WHERE bucket_id = ?`,
          bucketId,
        )
        .toArray()[0];

      let ghostDropPpm = prevState?.ghost_drop_ppm ?? 0;
      let driftStreak = prevState?.drift_streak ?? 0;

      if (updateGhostTracker) {
        if (!prevState || currentWindow > prevState.window_reset_at_ms) {
          ghostDropPpm = 0;
          driftStreak = 0;
        } else {
          const officialDropPpm = Math.max(
            0,
            prevState.last_official_rem_ppm - latestOfficialRemPpm,
          );
          const reportedGrowthPpm = Math.max(
            0,
            reportedTotalPpm - prevState.last_reported_total_ppm,
          );
          // Ghost drop: official quota dropped >= 5% while all installed plugins reported 0 growth
          if (officialDropPpm >= 50_000 && reportedGrowthPpm === 0) {
            ghostDropPpm = Math.min(1_000_000, ghostDropPpm + officialDropPpm);
          }
          const rawOfficialUsedPpm = Math.max(0, 1_000_000 - latestOfficialRemPpm);
          const rawGapPpm = Math.max(0, rawOfficialUsedPpm - reportedTotalPpm);
          if (rawGapPpm >= 120_000) {
            driftStreak += 1;
          } else if (rawGapPpm < 60_000) {
            driftStreak = 0;
          }
        }

        sql.exec(
          `INSERT INTO pool_reconciliation_state (
             bucket_id, window_reset_at_ms, last_official_rem_ppm,
             last_reported_total_ppm, ghost_drop_ppm, drift_streak, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(bucket_id) DO UPDATE SET
             window_reset_at_ms = excluded.window_reset_at_ms,
             last_official_rem_ppm = excluded.last_official_rem_ppm,
             last_reported_total_ppm = excluded.last_reported_total_ppm,
             ghost_drop_ppm = excluded.ghost_drop_ppm,
             drift_streak = excluded.drift_streak,
             updated_at_ms = excluded.updated_at_ms`,
          bucketId,
          currentWindow,
          latestOfficialRemPpm,
          reportedTotalPpm,
          ghostDropPpm,
          driftStreak,
          nowMs,
        );
      }

      const officialUsedPct = Math.round(
        (Math.max(0, Math.min(1_000_000, 1_000_000 - latestOfficialRemPpm)) /
          10_000) *
          10,
      ) / 10;
      const reportedTotalUsedPct =
        Math.round((Math.min(2_000_000, reportedTotalPpm) / 10_000) * 10) / 10;
      const unattributedGapPct =
        Math.round(Math.max(0, officialUsedPct - reportedTotalUsedPct) * 10) / 10;
      const ghostDropPct = Math.round((ghostDropPpm / 10_000) * 10) / 10;

      let status: ReconciliationBucketStatus["status"] = "reconciled";
      if (ghostDropPct >= 5) {
        status = "alert_ghost_drop";
      } else if (
        unattributedGapPct >= 12 ||
        (unattributedGapPct >= 8 && unmonitoredCount > 0)
      ) {
        status = "alert_unattributed";
      } else if (unattributedGapPct >= 6) {
        status = "minor_drift";
      }

      results.push({
        bucketId,
        officialUsedPct,
        reportedTotalUsedPct,
        unattributedGapPct,
        ghostDropPct,
        status,
        suspectCount: unmonitoredCount,
      });
    }

    return results;
  }

  /**
   * Schedules next `alarm()` ONLY when pending D1 flush rows OR active leases exist.
   * When neither exists, registers no alarm so idle DO enters 100% 0-cost deep hibernation!
   */
  private async scheduleNextAlarmIfNeeded(nowMs: number): Promise<void> {
    const sql = this.ctx.storage.sql;
    const pendingRow = sql
      .exec<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM pending_d1_flush`)
      .toArray()[0];
    const pendingCount = pendingRow?.cnt ?? 0;

    const earliestLeaseRow = sql
      .exec<{ min_exp: number | null }>(
        `SELECT MIN(expires_at_ms) AS min_exp FROM active_leases WHERE expires_at_ms > ?`,
        nowMs,
      )
      .toArray()[0];
    const earliestLeaseExpiry = earliestLeaseRow?.min_exp ?? null;

    const hasPendingBreakdowns = this.pendingRollupBreakdowns.size > 0;

    if (
      pendingCount === 0 &&
      !hasPendingBreakdowns &&
      earliestLeaseExpiry === null
    ) {
      return;
    }

    let targetAlarmMs = nowMs + DO_FLUSH_INTERVAL_MS;
    if (earliestLeaseExpiry !== null && earliestLeaseExpiry < targetAlarmMs) {
      targetAlarmMs = Math.max(nowMs + 1_000, earliestLeaseExpiry);
    }

    const existingAlarm = await this.ctx.storage.getAlarm();
    if (existingAlarm === null || targetAlarmMs < existingAlarm) {
      await this.ctx.storage.setAlarm(targetAlarmMs);
    }
  }

  public async handlePulse(
    envelope: InternalPulseEnvelope,
    nowMs: number,
  ): Promise<{ status: number; body: SyncPulseResponse | { error: string; serverTimeMs: number } }> {
    this.ensureSchema();
    await this.rememberFamilyId(envelope.familyId);

    // Atomic 120s Nonce anti-replay check inside DO SQLite
    const nonceFresh = this.checkAndRecordNonceSync(
      envelope.deviceId,
      envelope.nonce,
      nowMs,
    );
    if (!nonceFresh) {
      return {
        status: 409,
        body: { error: "replay_detected", serverTimeMs: nowMs },
      };
    }

    if (envelope.deviceLastFlushedAtMs > 0) {
      await this.ctx.storage.put(
        `dev_touch:${envelope.deviceId}`,
        envelope.deviceLastFlushedAtMs,
      );
    }

    const policySnap = await this.loadPolicySnapshot(envelope.familyId);
    const { pulse } = envelope;
    const activeMember = policySnap.members.get(pulse.activeAccountBlindId);

    // ZERO-LEAKAGE PERSONAL ACCOUNT ISOLATION (docs/03 §5.3):
    // If activeAccountBlindId does NOT match family_accounts, return ONLY
    // `{ serverTimeMs, accountMatched: false }` with zero family data!
    if (!activeMember) {
      return {
        status: 200,
        body: {
          serverTimeMs: nowMs,
          accountMatched: false,
        },
      };
    }

    const sql = this.ctx.storage.sql;
    let leaseChanged = false;
    const ack = { inserted: 0, updated: 0, unchanged: 0 };

    this.ctx.storage.transactionSync(() => {
      // 0. Record active plugin heartbeat for this family seat (in-DO SQLite)
      sql.exec(
        `INSERT INTO member_activity_live (account_blind_id, device_id, last_pulse_at_ms)
         VALUES (?, ?, ?)
         ON CONFLICT(account_blind_id) DO UPDATE SET
           device_id = excluded.device_id,
           last_pulse_at_ms = excluded.last_pulse_at_ms`,
        pulse.activeAccountBlindId,
        envelope.deviceId,
        nowMs,
      );

      // 1. Reclaim expired leases first
      const expiredCount =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM active_leases WHERE expires_at_ms <= ?`,
            nowMs,
          )
          .toArray()[0]?.cnt ?? 0;
      if (expiredCount > 0) {
        sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
        leaseChanged = true;
      }

      // 2. Apply official quotaSample to `window_ledger_live` (only for authorized accounts; strip Flow buckets)
      if (pulse.quotaSample && activeMember.accessPolicy === "authorized") {
        for (const b of pulse.quotaSample.buckets) {
          if (b.bucketId.toLowerCase().includes("flow")) continue;
          const existing = sql
            .exec<{
              window_reset_at_ms: number;
              used_cost_micro_usd: number;
            }>(
              `SELECT window_reset_at_ms, used_cost_micro_usd
               FROM window_ledger_live
               WHERE account_blind_id = ? AND bucket_id = ?`,
              pulse.activeAccountBlindId,
              b.bucketId,
            )
            .toArray()[0];

          if (!existing) {
            sql.exec(
              `INSERT INTO window_ledger_live (
                 account_blind_id, bucket_id, window_reset_at_ms,
                 used_cost_micro_usd, used_estimated_ppm, official_rem_ppm, updated_at_ms
               ) VALUES (?, ?, ?, 0, 0, ?, ?)`,
              pulse.activeAccountBlindId,
              b.bucketId,
              b.resetAtMs ?? 0,
              b.remainingPpm,
              nowMs,
            );
          } else if (
            b.resetAtMs !== null &&
            b.resetAtMs > existing.window_reset_at_ms
          ) {
            // Official quota window has rolled over -> reset current live window counters
            sql.exec(
              `UPDATE window_ledger_live
               SET window_reset_at_ms = ?,
                   used_cost_micro_usd = 0,
                   used_estimated_ppm = 0,
                   official_rem_ppm = ?,
                   updated_at_ms = ?
               WHERE account_blind_id = ? AND bucket_id = ?`,
              b.resetAtMs,
              b.remainingPpm,
              nowMs,
              pulse.activeAccountBlindId,
              b.bucketId,
            );
          } else {
            sql.exec(
              `UPDATE window_ledger_live
               SET official_rem_ppm = ?,
                   updated_at_ms = ?
               WHERE account_blind_id = ? AND bucket_id = ?`,
              b.remainingPpm,
              nowMs,
              pulse.activeAccountBlindId,
              b.bucketId,
            );
          }
        }
      }

      // 3. Process cooperative lease action (`acquire` / `renew` / `release`)
      if (pulse.leaseAction) {
        if (
          (pulse.leaseAction.op === "acquire" ||
            pulse.leaseAction.op === "renew") &&
          activeMember.accessPolicy === "authorized"
        ) {
          const requestedExpiry =
            pulse.leaseAction.expiresAtMs ??
            nowMs + (pulse.leaseAction.ttlMs ?? LEASE_MAX_TTL_MS);
          // Enforce hard ceiling `<= now + 180_000 ms` per docs/03 §5.1
          const clampedExpiry = Math.min(
            nowMs + LEASE_MAX_TTL_MS,
            Math.max(nowMs + 1_000, requestedExpiry),
          );

          sql.exec(
            `INSERT INTO active_leases (
               lease_id, device_id, account_blind_id, bucket_id, workload_kind,
               est_burn_ppm_per_min, e2ee_hint_blob, started_at_ms, expires_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(lease_id) DO UPDATE SET
               device_id = excluded.device_id,
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               workload_kind = excluded.workload_kind,
               est_burn_ppm_per_min = excluded.est_burn_ppm_per_min,
               e2ee_hint_blob = excluded.e2ee_hint_blob,
               expires_at_ms = excluded.expires_at_ms`,
            pulse.leaseAction.leaseId,
            envelope.deviceId,
            pulse.activeAccountBlindId,
            pulse.leaseAction.bucketId,
            pulse.leaseAction.workloadKind,
            pulse.leaseAction.estBurnPpmPerMin,
            pulse.leaseAction.e2eeHintBlob ?? null,
            nowMs,
            clampedExpiry,
          );
          leaseChanged = true;
        } else if (pulse.leaseAction.op === "release") {
          if (pulse.leaseAction.leaseId) {
            const before =
              sql
                .exec<{ cnt: number }>(
                  `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ? AND lease_id = ?`,
                  envelope.deviceId,
                  pulse.leaseAction.leaseId,
                )
                .toArray()[0]?.cnt ?? 0;
            if (before > 0) {
              sql.exec(
                `DELETE FROM active_leases WHERE device_id = ? AND lease_id = ?`,
                envelope.deviceId,
                pulse.leaseAction.leaseId,
              );
              leaseChanged = true;
            }
          } else {
            const before =
              sql
                .exec<{ cnt: number }>(
                  `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ?`,
                  envelope.deviceId,
                )
                .toArray()[0]?.cnt ?? 0;
            if (before > 0) {
              sql.exec(
                `DELETE FROM active_leases WHERE device_id = ?`,
                envelope.deviceId,
              );
              leaseChanged = true;
            }
          }
        }
      }

      // 4. Exact Idempotent Event Ingestion & Step-Amendment State Machine (docs/03 §5.1)
      for (const ev of pulse.eventsBatch) {
        const evMember = policySnap.members.get(ev.accountBlindId);
        if (!evMember || evMember.accessPolicy !== "authorized") {
          continue;
        }

        const dayKey = utcDayKeyFromMs(ev.occurredMinuteMs);
        const newIsProv = ev.pricingStatus === "provisional_priced" ? 1 : 0;

        const existingIngested = sql
          .exec<{
            account_blind_id: string;
            bucket_id: string;
            day_key: string;
            window_reset_at_ms: number;
            total_tokens: number;
            cost_micro_usd: number;
            pricing_status: "priced" | "provisional_priced";
            payload_hash: string;
          }>(
            `SELECT account_blind_id, bucket_id, day_key, window_reset_at_ms,
                    total_tokens, cost_micro_usd, pricing_status, payload_hash
             FROM ingested_events
             WHERE device_id = ? AND event_id = ?`,
            envelope.deviceId,
            ev.eventId,
          )
          .toArray()[0];

        if (!existingIngested) {
          // Case 1: First arrival -> `inserted`
          sql.exec(
            `INSERT INTO ingested_events (
               device_id, event_id, account_blind_id, bucket_id, day_key,
               window_reset_at_ms, total_tokens, cost_micro_usd, pricing_status,
               payload_hash, ingested_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            envelope.deviceId,
            ev.eventId,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            ev.windowResetAtMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.payloadHash,
            nowMs,
          );

          this.applyLiveWindowDeltaSync(
            ev.accountBlindId,
            ev.bucketId,
            ev.windowResetAtMs,
            ev.costMicroUsd,
            nowMs,
            policySnap,
          );

          sql.exec(
            `INSERT INTO pending_d1_flush (
               device_id, event_id, account_blind_id, bucket_id, day_key,
               occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
               latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
               payload_hash, delta_steps_count, delta_total_tokens,
               delta_cost_micro_usd, delta_provisional
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
             ON CONFLICT(device_id, event_id) DO UPDATE SET
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               day_key = excluded.day_key,
               occurred_minute_ms = excluded.occurred_minute_ms,
               window_reset_at_ms = excluded.window_reset_at_ms,
               latest_total_tokens = excluded.latest_total_tokens,
               latest_cost_micro_usd = excluded.latest_cost_micro_usd,
               latest_pricing_status = excluded.latest_pricing_status,
               e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, pending_d1_flush.e2ee_detail_blob),
               payload_hash = excluded.payload_hash,
               delta_steps_count = pending_d1_flush.delta_steps_count + 1,
               delta_total_tokens = pending_d1_flush.delta_total_tokens + excluded.delta_total_tokens,
               delta_cost_micro_usd = pending_d1_flush.delta_cost_micro_usd + excluded.delta_cost_micro_usd,
               delta_provisional = pending_d1_flush.delta_provisional + excluded.delta_provisional`,
            envelope.deviceId,
            ev.eventId,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            ev.occurredMinuteMs,
            ev.windowResetAtMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.e2eeDetailBlob ?? null,
            ev.payloadHash,
            ev.totalTokens,
            ev.costMicroUsd,
            newIsProv,
          );

          ack.inserted += 1;
        } else if (existingIngested.payload_hash === ev.payloadHash) {
          // Case 2: Duplicate retry (even after alarm() has flushed pending_d1_flush!) -> `unchanged`, 0 delta!
          ack.unchanged += 1;
        } else {
          // Case 3: Step amendment or pricing calibration -> `updated`, exact (new - old) net delta!
          const oldIsProv =
            existingIngested.pricing_status === "provisional_priced" ? 1 : 0;
          const dTokens = ev.totalTokens - existingIngested.total_tokens;
          const dCost = ev.costMicroUsd - existingIngested.cost_micro_usd;
          const dProv = newIsProv - oldIsProv;

          sql.exec(
            `UPDATE ingested_events
             SET account_blind_id = ?,
                 bucket_id = ?,
                 day_key = ?,
                 window_reset_at_ms = ?,
                 total_tokens = ?,
                 cost_micro_usd = ?,
                 pricing_status = ?,
                 payload_hash = ?,
                 ingested_at_ms = ?
             WHERE device_id = ? AND event_id = ?`,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            ev.windowResetAtMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.payloadHash,
            nowMs,
            envelope.deviceId,
            ev.eventId,
          );

          this.applyLiveWindowDeltaSync(
            ev.accountBlindId,
            ev.bucketId,
            ev.windowResetAtMs,
            dCost,
            nowMs,
            policySnap,
          );

          // Overwrite `latest_*` for D1 usage_events, while ACCUMULATING `delta_*` (`delta_steps_count += 0`)
          // for D1 usage_rollups_daily — works identically whether `pending_d1_flush` was already flushed or not!
          sql.exec(
            `INSERT INTO pending_d1_flush (
               device_id, event_id, account_blind_id, bucket_id, day_key,
               occurred_minute_ms, window_reset_at_ms, latest_total_tokens,
               latest_cost_micro_usd, latest_pricing_status, e2ee_detail_blob,
               payload_hash, delta_steps_count, delta_total_tokens,
               delta_cost_micro_usd, delta_provisional
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
             ON CONFLICT(device_id, event_id) DO UPDATE SET
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               day_key = excluded.day_key,
               occurred_minute_ms = excluded.occurred_minute_ms,
               window_reset_at_ms = excluded.window_reset_at_ms,
               latest_total_tokens = excluded.latest_total_tokens,
               latest_cost_micro_usd = excluded.latest_cost_micro_usd,
               latest_pricing_status = excluded.latest_pricing_status,
               e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, pending_d1_flush.e2ee_detail_blob),
               payload_hash = excluded.payload_hash,
               delta_steps_count = pending_d1_flush.delta_steps_count + 0,
               delta_total_tokens = pending_d1_flush.delta_total_tokens + excluded.delta_total_tokens,
               delta_cost_micro_usd = pending_d1_flush.delta_cost_micro_usd + excluded.delta_cost_micro_usd,
               delta_provisional = pending_d1_flush.delta_provisional + excluded.delta_provisional`,
            envelope.deviceId,
            ev.eventId,
            ev.accountBlindId,
            ev.bucketId,
            dayKey,
            ev.occurredMinuteMs,
            ev.windowResetAtMs,
            ev.totalTokens,
            ev.costMicroUsd,
            ev.pricingStatus,
            ev.e2eeDetailBlob ?? null,
            ev.payloadHash,
            dTokens,
            dCost,
            dProv,
          );

          ack.updated += 1;
        }
      }

      // 5. Record optional encrypted daily model breakdown updates
      if (pulse.rollupBreakdowns && activeMember.accessPolicy === "authorized") {
        for (const rb of pulse.rollupBreakdowns) {
          const rbMember = policySnap.members.get(rb.accountBlindId);
          if (rbMember && rbMember.accessPolicy === "authorized") {
            this.pendingRollupBreakdowns.set(
              `${rb.dayKey}|${rb.accountBlindId}|${rb.bucketId}`,
              rb.e2eeModelBreakdown,
            );
          }
        }
      }
    });

    if (leaseChanged) {
      this.broadcastLeaseUpdated(nowMs);
    }

    // Touch D1 `family_member_identities` (`plugin_installed = 1`) only on first seen or >=15m interval
    const lastMemberTouchKey = `mem_touch:${pulse.activeAccountBlindId}`;
    const lastMemberTouch =
      (await this.ctx.storage.get<number>(lastMemberTouchKey)) ?? 0;
    if (
      lastMemberTouch === 0 ||
      nowMs - lastMemberTouch >= DEVICE_FLUSH_TOUCH_INTERVAL_MS
    ) {
      await markMemberPluginInstalled(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        deviceId: envelope.deviceId,
        nowMs,
      });
      await this.ctx.storage.put(lastMemberTouchKey, nowMs);
    }

    // Persist Owner-only ECDH P-256 Sealed-Box model summaries when supplied
    if (
      pulse.ownerSealedModelBlobs &&
      pulse.ownerSealedModelBlobs.length > 0 &&
      activeMember.accessPolicy === "authorized"
    ) {
      await upsertOwnerSealedModelBlobs(this.env.DB, {
        familyId: envelope.familyId,
        accountBlindId: pulse.activeAccountBlindId,
        items: pulse.ownerSealedModelBlobs,
        nowMs,
      });
    }

    await this.scheduleNextAlarmIfNeeded(nowMs);

    const myBucketBudgets = this.computeMyBucketBudgets(
      pulse.activeAccountBlindId,
      activeMember.accessPolicy,
      policySnap,
    );
    const peerActiveLeases = this.listPeerLeasesForDevice(
      envelope.deviceId,
      nowMs,
    );
    const reconciliation = this.computeReconciliationStatuses(
      nowMs,
      policySnap,
      Boolean(pulse.quotaSample),
    );
    if (
      reconciliation.some(
        (r) =>
          r.status === "alert_unattributed" || r.status === "alert_ghost_drop",
      )
    ) {
      this.broadcastGenericFrame({
        type: "RECONCILIATION_ALERT",
        serverTimeMs: nowMs,
        reconciliation,
      });
    }

    const activePendingGrants =
      activeMember.accessPolicy === "authorized"
        ? policySnap.pendingGrants.filter(
            (g) =>
              g.status === "pending" &&
              (g.expiresAtMs == null || g.expiresAtMs > nowMs),
          )
        : [];

    return {
      status: 200,
      body: {
        serverTimeMs: nowMs,
        accountMatched: true,
        accessPolicy: activeMember.accessPolicy,
        policyRevision: policySnap.policyRevision,
        ack,
        myBucketBudgets,
        peerActiveLeases,
        adminPublicKeySpkiB64: policySnap.adminPublicKeySpkiB64,
        reconciliation,
        pendingGrants: activePendingGrants,
      },
    };
  }

  private applyLiveWindowDeltaSync(
    accountBlindId: string,
    bucketId: string,
    windowResetAtMs: number,
    deltaCostMicroUsd: number,
    nowMs: number,
    policySnap: CachedFamilyPolicySnapshot,
  ): void {
    const sql = this.ctx.storage.sql;
    const live = sql
      .exec<{
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
      }>(
        `SELECT window_reset_at_ms, used_cost_micro_usd
         FROM window_ledger_live
         WHERE account_blind_id = ? AND bucket_id = ?`,
        accountBlindId,
        bucketId,
      )
      .toArray()[0];

    if (!live) {
      const clampedCost = Math.max(0, deltaCostMicroUsd);
      const estPpm = this.estimatePpm(clampedCost, bucketId, policySnap);
      sql.exec(
        `INSERT INTO window_ledger_live (
           account_blind_id, bucket_id, window_reset_at_ms,
           used_cost_micro_usd, used_estimated_ppm, official_rem_ppm, updated_at_ms
         ) VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        accountBlindId,
        bucketId,
        windowResetAtMs,
        clampedCost,
        estPpm,
        nowMs,
      );
      return;
    }

    if (windowResetAtMs > live.window_reset_at_ms) {
      const clampedCost = Math.max(0, deltaCostMicroUsd);
      const estPpm = this.estimatePpm(clampedCost, bucketId, policySnap);
      sql.exec(
        `UPDATE window_ledger_live
         SET window_reset_at_ms = ?,
             used_cost_micro_usd = ?,
             used_estimated_ppm = ?,
             official_rem_ppm = NULL,
             updated_at_ms = ?
         WHERE account_blind_id = ? AND bucket_id = ?`,
        windowResetAtMs,
        clampedCost,
        estPpm,
        nowMs,
        accountBlindId,
        bucketId,
      );
      return;
    }

    if (windowResetAtMs === live.window_reset_at_ms) {
      const updatedCost = Math.max(
        0,
        live.used_cost_micro_usd + deltaCostMicroUsd,
      );
      const estPpm = this.estimatePpm(updatedCost, bucketId, policySnap);
      sql.exec(
        `UPDATE window_ledger_live
         SET used_cost_micro_usd = ?,
             used_estimated_ppm = ?,
             updated_at_ms = ?
         WHERE account_blind_id = ? AND bucket_id = ?`,
        updatedCost,
        estPpm,
        nowMs,
        accountBlindId,
        bucketId,
      );
    }
  }

  private computeMyBucketBudgets(
    accountBlindId: string,
    accessPolicy: "authorized" | "restricted",
    policySnap: CachedFamilyPolicySnapshot,
  ): MyBucketBudgetView[] {
    const sql = this.ctx.storage.sql;
    const allLiveRows = sql
      .exec<{
        account_blind_id: string;
        bucket_id: string;
        window_reset_at_ms: number;
        used_cost_micro_usd: number;
        used_estimated_ppm: number;
        official_rem_ppm: number | null;
        updated_at_ms: number;
      }>(
        `SELECT account_blind_id, bucket_id, window_reset_at_ms, used_cost_micro_usd,
                used_estimated_ppm, official_rem_ppm, updated_at_ms
         FROM window_ledger_live`,
      )
      .toArray();

    // Collect every discovered bucketId across live ledger and member's configured policies
    const bucketIds = new Set<string>();
    for (const r of allLiveRows) {
      if (!r.bucket_id.toLowerCase().includes("flow")) {
        bucketIds.add(r.bucket_id);
      }
    }
    for (const key of policySnap.policies.keys()) {
      const [memberId, bId] = key.split("|");
      if (memberId === accountBlindId && bId && !bId.toLowerCase().includes("flow")) {
        bucketIds.add(bId);
      }
    }

    const out: MyBucketBudgetView[] = [];
    for (const bucketId of Array.from(bucketIds).sort()) {
      const bucketRows = allLiveRows.filter((r) => r.bucket_id === bucketId);
      const myLive = bucketRows.find(
        (r) => r.account_blind_id === accountBlindId,
      );

      // Determine latest official pool remaining PPM and active window_reset_at_ms
      let latestOfficialRemPpm: number | null = null;
      let latestOfficialSampleMs = -1;
      let currentWindowResetAtMs = myLive?.window_reset_at_ms ?? 0;
      let totalFamilyUsedPpm = 0;

      for (const r of bucketRows) {
        if (r.window_reset_at_ms > currentWindowResetAtMs) {
          currentWindowResetAtMs = r.window_reset_at_ms;
        }
      }

      for (const r of bucketRows) {
        if (r.window_reset_at_ms === currentWindowResetAtMs) {
          totalFamilyUsedPpm += r.used_estimated_ppm;
        }
        if (
          r.official_rem_ppm !== null &&
          r.updated_at_ms > latestOfficialSampleMs
        ) {
          latestOfficialSampleMs = r.updated_at_ms;
          latestOfficialRemPpm = r.official_rem_ppm;
        }
      }

      const poolOfficialRemainingPpm =
        latestOfficialRemPpm ??
        Math.max(0, 1_000_000 - Math.min(1_000_000, totalFamilyUsedPpm));

      const myUsedPpm =
        myLive && myLive.window_reset_at_ms === currentWindowResetAtMs
          ? myLive.used_estimated_ppm
          : 0;

      if (accessPolicy === "restricted") {
        out.push({
          bucketId,
          windowResetAtMs: currentWindowResetAtMs,
          allocatedPpm: 0,
          burstMaxPpm: 0,
          approvedExtraPpm: 0,
          myUsedPpm,
          poolOfficialRemainingPpm,
          elasticFrozen: true,
          hardBlockEnabled: true,
        });
        continue;
      }

      const configuredPolicy = policySnap.policies.get(
        `${accountBlindId}|${bucketId}`,
      ) ?? {
        allocatedPpm: DEFAULT_allocatedPpm,
        burstMaxPpm: DEFAULT_burstMaxPpm,
        elasticFreezeFloorPpm: DEFAULT_elasticFreezeFloorPpm,
        hardBlockEnabled: true,
      };

      let approvedExtraPpm = 0;
      for (const g of policySnap.approvedGrants) {
        if (
          g.accountBlindId === accountBlindId &&
          g.bucketId === bucketId &&
          currentWindowResetAtMs > 0 &&
          g.windowResetAtMs === currentWindowResetAtMs
        ) {
          approvedExtraPpm += g.extraPpm;
        }
      }
      approvedExtraPpm = Math.min(1_000_000, approvedExtraPpm);

      const elasticFrozen =
        poolOfficialRemainingPpm < configuredPolicy.elasticFreezeFloorPpm;

      out.push({
        bucketId,
        windowResetAtMs: currentWindowResetAtMs,
        allocatedPpm: configuredPolicy.allocatedPpm,
        burstMaxPpm: configuredPolicy.burstMaxPpm,
        approvedExtraPpm,
        myUsedPpm,
        poolOfficialRemainingPpm,
        elasticFrozen,
        hardBlockEnabled: configuredPolicy.hardBlockEnabled,
      });
    }

    return out;
  }

  /**
   * Atomic cryptographic device erasure inside `FamilyHubDO` SQLite + WebSocket teardown.
   */
  public async eraseDevice(
    deviceId: string,
    nonce?: string,
    nowMs = getNowMs(this.env),
  ): Promise<{
    ok: true;
    erasedLeases: number;
    erasedPendingEvents: number;
    erasedIngestedEvents: number;
  } | {
    ok: false;
    status: 409;
    errorCode: "replay_detected";
  }> {
    this.ensureSchema();
    if (nonce) {
      const fresh = this.checkAndRecordNonceSync(deviceId, nonce, nowMs);
      if (!fresh) {
        return { ok: false, status: 409, errorCode: "replay_detected" };
      }
    }

    const sql = this.ctx.storage.sql;
    let erasedLeases = 0;
    let erasedPendingEvents = 0;
    let erasedIngestedEvents = 0;

    this.ctx.storage.transactionSync(() => {
      erasedLeases =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM active_leases WHERE device_id = ?`,
            deviceId,
          )
          .toArray()[0]?.cnt ?? 0;
      erasedPendingEvents =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM pending_d1_flush WHERE device_id = ?`,
            deviceId,
          )
          .toArray()[0]?.cnt ?? 0;
      erasedIngestedEvents =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM ingested_events WHERE device_id = ?`,
            deviceId,
          )
          .toArray()[0]?.cnt ?? 0;

      sql.exec(`DELETE FROM active_leases WHERE device_id = ?`, deviceId);
      sql.exec(`DELETE FROM pending_d1_flush WHERE device_id = ?`, deviceId);
      sql.exec(`DELETE FROM ingested_events WHERE device_id = ?`, deviceId);
    });

    await this.ctx.storage.delete(`dev_touch:${deviceId}`);

    for (const ws of this.ctx.getWebSockets(`device:${deviceId}`)) {
      try {
        ws.close(1000, "device_erased");
      } catch {
        // Ignore already-closed socket
      }
    }

    if (erasedLeases > 0) {
      this.broadcastLeaseUpdated(nowMs);
    }

    return {
      ok: true,
      erasedLeases,
      erasedPendingEvents,
      erasedIngestedEvents,
    };
  }

  /**
   * 5-minute batch D1 flush & self-healing lease/nonce/retention cleanup (`alarm()`).
   * Registers a follow-up alarm ONLY if pending rows or active leases remain.
   */
  public async alarm(): Promise<void> {
    this.ensureSchema();
    const nowMs = getNowMs(this.env);
    const sql = this.ctx.storage.sql;

    // 1. Purge expired active_leases, seen_nonces, and >90d ingested_events
    let expiredLeasesRemoved = false;
    this.ctx.storage.transactionSync(() => {
      const expLeaseCnt =
        sql
          .exec<{ cnt: number }>(
            `SELECT COUNT(*) AS cnt FROM active_leases WHERE expires_at_ms <= ?`,
            nowMs,
          )
          .toArray()[0]?.cnt ?? 0;
      if (expLeaseCnt > 0) {
        sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
        expiredLeasesRemoved = true;
      }
      sql.exec(`DELETE FROM seen_nonces WHERE expires_at_ms <= ?`, nowMs);
      sql.exec(
        `DELETE FROM ingested_events WHERE ingested_at_ms <= ?`,
        nowMs - INGESTED_RETENTION_MS,
      );
    });

    if (expiredLeasesRemoved) {
      this.broadcastLeaseUpdated(nowMs);
    }

    // 2. Batch flush `pending_d1_flush` to D1 `usage_events` & `usage_rollups_daily`
    const familyId = await this.resolveFamilyId();
    const pendingRows = sql
      .exec<{
        device_id: string;
        event_id: string;
        account_blind_id: string;
        bucket_id: string;
        day_key: string;
        occurred_minute_ms: number;
        window_reset_at_ms: number;
        latest_total_tokens: number;
        latest_cost_micro_usd: number;
        latest_pricing_status: "priced" | "provisional_priced";
        e2ee_detail_blob: string | null;
        payload_hash: string;
        delta_steps_count: number;
        delta_total_tokens: number;
        delta_cost_micro_usd: number;
        delta_provisional: number;
      }>(`SELECT * FROM pending_d1_flush`)
      .toArray();

    if (
      familyId &&
      (pendingRows.length > 0 || this.pendingRollupBreakdowns.size > 0)
    ) {
      const statements: D1PreparedStatement[] = [];
      const rollupAgg = new Map<
        string,
        {
          dayKey: string;
          accountBlindId: string;
          bucketId: string;
          deltaSteps: number;
          deltaTokens: number;
          deltaCost: number;
          deltaProv: number;
          e2eeBreakdown: string | null;
        }
      >();
      const touchedDevices = new Set<string>();

      for (const row of pendingRows) {
        touchedDevices.add(row.device_id);
        statements.push(
          this.env.DB.prepare(
            `INSERT INTO usage_events (
               family_id, device_id, event_id, account_blind_id, bucket_id,
               occurred_minute_ms, window_reset_at_ms, total_tokens, cost_micro_usd,
               pricing_status, e2ee_detail_blob, payload_hash
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(device_id, event_id) DO UPDATE SET
               account_blind_id = excluded.account_blind_id,
               bucket_id = excluded.bucket_id,
               occurred_minute_ms = excluded.occurred_minute_ms,
               window_reset_at_ms = excluded.window_reset_at_ms,
               total_tokens = excluded.total_tokens,
               cost_micro_usd = excluded.cost_micro_usd,
               pricing_status = excluded.pricing_status,
               e2ee_detail_blob = COALESCE(excluded.e2ee_detail_blob, usage_events.e2ee_detail_blob),
               payload_hash = excluded.payload_hash`,
          ).bind(
            familyId,
            row.device_id,
            row.event_id,
            row.account_blind_id,
            row.bucket_id,
            row.occurred_minute_ms,
            row.window_reset_at_ms,
            row.latest_total_tokens,
            row.latest_cost_micro_usd,
            row.latest_pricing_status,
            row.e2ee_detail_blob,
            row.payload_hash,
          ),
        );

        const rKey = `${row.day_key}|${row.account_blind_id}|${row.bucket_id}`;
        const cur = rollupAgg.get(rKey) ?? {
          dayKey: row.day_key,
          accountBlindId: row.account_blind_id,
          bucketId: row.bucket_id,
          deltaSteps: 0,
          deltaTokens: 0,
          deltaCost: 0,
          deltaProv: 0,
          e2eeBreakdown: this.pendingRollupBreakdowns.get(rKey) ?? null,
        };
        cur.deltaSteps += row.delta_steps_count;
        cur.deltaTokens += row.delta_total_tokens;
        cur.deltaCost += row.delta_cost_micro_usd;
        cur.deltaProv += row.delta_provisional;
        rollupAgg.set(rKey, cur);
      }

      for (const [rKey, blob] of this.pendingRollupBreakdowns.entries()) {
        if (!rollupAgg.has(rKey)) {
          const [dayKey, accountBlindId, bucketId] = rKey.split("|") as [
            string,
            string,
            string,
          ];
          rollupAgg.set(rKey, {
            dayKey,
            accountBlindId,
            bucketId,
            deltaSteps: 0,
            deltaTokens: 0,
            deltaCost: 0,
            deltaProv: 0,
            e2eeBreakdown: blob,
          });
        }
      }

      for (const agg of rollupAgg.values()) {
        if (
          agg.deltaSteps === 0 &&
          agg.deltaTokens === 0 &&
          agg.deltaCost === 0 &&
          agg.deltaProv === 0 &&
          agg.e2eeBreakdown === null
        ) {
          continue;
        }
        statements.push(
          this.env.DB.prepare(
            `INSERT INTO usage_rollups_daily (
               family_id, day_key, account_blind_id, bucket_id,
               steps_count, total_tokens, cost_micro_usd, provisional_count,
               e2ee_model_breakdown, updated_at_ms
             ) VALUES (?, ?, ?, ?, MAX(0, ?), MAX(0, ?), MAX(0, ?), MAX(0, ?), ?, ?)
             ON CONFLICT(family_id, day_key, account_blind_id, bucket_id) DO UPDATE SET
               steps_count = MAX(0, usage_rollups_daily.steps_count + ?),
               total_tokens = MAX(0, usage_rollups_daily.total_tokens + ?),
               cost_micro_usd = MAX(0, usage_rollups_daily.cost_micro_usd + ?),
               provisional_count = MAX(0, usage_rollups_daily.provisional_count + ?),
               e2ee_model_breakdown = COALESCE(excluded.e2ee_model_breakdown, usage_rollups_daily.e2ee_model_breakdown),
               updated_at_ms = excluded.updated_at_ms`,
          ).bind(
            familyId,
            agg.dayKey,
            agg.accountBlindId,
            agg.bucketId,
            agg.deltaSteps,
            agg.deltaTokens,
            agg.deltaCost,
            agg.deltaProv,
            agg.e2eeBreakdown,
            nowMs,
            agg.deltaSteps,
            agg.deltaTokens,
            agg.deltaCost,
            agg.deltaProv,
          ),
        );
      }

      // Low-frequency (>= 15m) touch on `devices.last_flushed_at_ms` to prevent write amplification
      for (const devId of touchedDevices) {
        const lastKnownTouch =
          (await this.ctx.storage.get<number>(`dev_touch:${devId}`)) ?? 0;
        if (nowMs - lastKnownTouch >= DEVICE_FLUSH_TOUCH_INTERVAL_MS) {
          statements.push(
            this.env.DB.prepare(
              `UPDATE devices
               SET last_flushed_at_ms = ?
               WHERE device_id = ? AND family_id = ? AND last_flushed_at_ms < ?`,
            ).bind(
              nowMs,
              devId,
              familyId,
              nowMs - DEVICE_FLUSH_TOUCH_INTERVAL_MS,
            ),
          );
          await this.ctx.storage.put(`dev_touch:${devId}`, nowMs);
        }
      }

      // Execute D1 batch in chunks of 64 statements
      const CHUNK_SIZE = 64;
      for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
        await this.env.DB.batch(statements.slice(i, i + CHUNK_SIZE));
      }

      // Clear flushed rows inside atomic DO SQLite transaction
      this.ctx.storage.transactionSync(() => {
        for (const row of pendingRows) {
          sql.exec(
            `DELETE FROM pending_d1_flush WHERE device_id = ? AND event_id = ?`,
            row.device_id,
            row.event_id,
          );
        }
      });
      this.pendingRollupBreakdowns.clear();
    }

    // 3. Re-register alarm ONLY when pending rows or active leases remain
    await this.scheduleNextAlarmIfNeeded(nowMs);
  }

  public async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);
    const nowMs = getNowMs(this.env);

    if (request.method === "POST" && url.pathname === "/internal/pulse") {
      const envelope = (await request.json()) as InternalPulseEnvelope;
      const result = await this.handlePulse(envelope, nowMs);
      return Response.json(result.body, { status: result.status });
    }

    if (request.method === "POST" && url.pathname === "/internal/check-nonce") {
      const body = (await request.json()) as {
        familyId: string;
        deviceId: string;
        nonce: string;
      };
      await this.rememberFamilyId(body.familyId);
      const fresh = this.checkAndRecordNonceSync(
        body.deviceId,
        body.nonce,
        nowMs,
      );
      if (!fresh) {
        return Response.json(
          { error: "replay_detected", serverTimeMs: nowMs },
          { status: 409 },
        );
      }
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "GET" && url.pathname === "/internal/ws") {
      const familyId = request.headers.get("X-Internal-Family-Id") ?? "";
      const deviceId = request.headers.get("X-Internal-Device-Id") ?? "";
      const nonce = request.headers.get("X-Internal-Nonce") ?? "";
      const wsSubprotocol =
        request.headers.get("X-Internal-Ws-Subprotocol")?.trim() ?? "";
      if (!familyId || !deviceId || !nonce) {
        return Response.json(
          { error: "missing_internal_headers", serverTimeMs: nowMs },
          { status: 400 },
        );
      }

      await this.rememberFamilyId(familyId);
      const fresh = this.checkAndRecordNonceSync(deviceId, nonce, nowMs);
      if (!fresh) {
        return Response.json(
          { error: "replay_detected", serverTimeMs: nowMs },
          { status: 409 },
        );
      }

      if (typeof WebSocketPair === "undefined") {
        return Response.json(
          { error: "websocket_runtime_unavailable", serverTimeMs: nowMs },
          { status: 501 },
        );
      }

      const pair = new WebSocketPair();
      const clientWs = pair[0];
      const serverWs = pair[1];
      this.ctx.acceptWebSocket(serverWs, [
        `family:${familyId}`,
        `device:${deviceId}`,
      ]);

      serverWs.send(
        JSON.stringify({
          type: "CONNECTED",
          serverTimeMs: nowMs,
          peerActiveLeases: this.listPeerLeasesForDevice(deviceId, nowMs),
        }),
      );

      const wsHeaders = new Headers();
      if (wsSubprotocol === "agy-fc-ws-v1") {
        wsHeaders.set("Sec-WebSocket-Protocol", "agy-fc-ws-v1");
      }

      try {
        return new Response(null, {
          status: 101,
          headers: wsHeaders,
          webSocket: clientWs,
        });
      } catch {
        // Node.js undici Response constructor rejects status 101 outside workerd;
        // return a 200 carrier with `.webSocket` defined for Node 24 unit tests.
        wsHeaders.set("X-Agy-Ws-Upgraded", "101");
        const carrier = new Response(null, {
          status: 200,
          headers: wsHeaders,
        });
        Object.defineProperty(carrier, "webSocket", {
          value: clientWs,
          enumerable: true,
        });
        return carrier;
      }
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/erase-device"
    ) {
      const body = (await request.json()) as InternalEraseDeviceRequest;
      await this.rememberFamilyId(body.familyId);
      const res = await this.eraseDevice(body.deviceId, body.nonce, nowMs);
      if (!res.ok) {
        return Response.json(
          { error: res.errorCode, serverTimeMs: nowMs },
          { status: res.status },
        );
      }
      return Response.json({ ...res, serverTimeMs: nowMs }, { status: 200 });
    }

    if (
      request.method === "POST" &&
      url.pathname === "/internal/notify-policy-updated"
    ) {
      const payload = (await request.json()) as InternalPolicyNotifyRequest;
      await this.rememberFamilyId(payload.familyId);
      await this.loadPolicySnapshot(payload.familyId, true);
      this.broadcastPolicyUpdated(nowMs, payload);
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "POST" && url.pathname === "/internal/broadcast") {
      const payload = (await request.json()) as InternalBroadcastRequest;
      await this.rememberFamilyId(payload.familyId);
      if (payload.reloadPolicy) {
        await this.loadPolicySnapshot(payload.familyId, true);
      }
      this.broadcastGenericFrame({
        serverTimeMs: nowMs,
        ...payload.frame,
      });
      return Response.json({ ok: true, serverTimeMs: nowMs }, { status: 200 });
    }

    if (request.method === "GET" && url.pathname === "/internal/dashboard-ws") {
      const familyId = request.headers.get("X-Internal-Family-Id") ?? "";
      const role = request.headers.get("X-Internal-Viewer-Role") ?? "member";
      if (!familyId) {
        return Response.json(
          { error: "missing_internal_headers", serverTimeMs: nowMs },
          { status: 400 },
        );
      }
      await this.rememberFamilyId(familyId);
      if (typeof WebSocketPair === "undefined") {
        return Response.json(
          { error: "websocket_runtime_unavailable", serverTimeMs: nowMs },
          { status: 501 },
        );
      }
      const pair = new WebSocketPair();
      const clientWs = pair[0];
      const serverWs = pair[1];
      this.ctx.acceptWebSocket(serverWs, [
        `family:${familyId}`,
        `dashboard:${role}`,
      ]);
      serverWs.send(
        JSON.stringify({
          type: "CONNECTED",
          serverTimeMs: nowMs,
          peerActiveLeases: this.listPeerLeasesForDevice(null, nowMs),
        }),
      );
      try {
        return new Response(null, {
          status: 101,
          webSocket: clientWs,
        });
      } catch {
        const carrier = new Response(null, { status: 200 });
        Object.defineProperty(carrier, "webSocket", {
          value: clientWs,
          enumerable: true,
        });
        return carrier;
      }
    }

    if (request.method === "GET" && url.pathname === "/internal/live-state") {
      const sql = this.ctx.storage.sql;
      sql.exec(`DELETE FROM active_leases WHERE expires_at_ms <= ?`, nowMs);
      const liveLedger = sql
        .exec<{
          account_blind_id: string;
          bucket_id: string;
          window_reset_at_ms: number;
          used_cost_micro_usd: number;
          used_estimated_ppm: number;
          official_rem_ppm: number | null;
          updated_at_ms: number;
        }>(`SELECT * FROM window_ledger_live`)
        .toArray();
      const activeLeases = this.listPeerLeasesForDevice(null, nowMs);
      const pendingFlushCount =
        sql
          .exec<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM pending_d1_flush`)
          .toArray()[0]?.cnt ?? 0;
      const memberActivityLive = sql
        .exec<{ account_blind_id: string; device_id: string; last_pulse_at_ms: number }>(
          `SELECT account_blind_id, device_id, last_pulse_at_ms FROM member_activity_live`,
        )
        .toArray();
      const familyId = await this.resolveFamilyId();
      const policySnap = familyId
        ? await this.loadPolicySnapshot(familyId, false).catch(() => null)
        : null;
      const reconciliation = this.computeReconciliationStatuses(
        nowMs,
        policySnap,
        false,
      );

      return Response.json(
        {
          serverTimeMs: nowMs,
          liveLedger: liveLedger
            .filter((r) => !r.bucket_id.toLowerCase().includes("flow"))
            .map((r) => ({
              accountBlindId: r.account_blind_id,
              bucketId: r.bucket_id,
              windowResetAtMs: r.window_reset_at_ms,
              usedCostMicroUsd: r.used_cost_micro_usd,
              usedEstimatedPpm: r.used_estimated_ppm,
              officialRemPpm: r.official_rem_ppm,
              updatedAtMs: r.updated_at_ms,
            })),
          activeLeases,
          reconciliation,
          installedMemberBlindIds: memberActivityLive.map(
            (m) => m.account_blind_id,
          ),
          pendingFlushCount,
          connectedSocketsCount: this.ctx.getWebSockets().length,
        },
        { status: 200 },
      );
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  }

  public async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const text =
      typeof message === "string"
        ? message
        : new TextDecoder().decode(message);
    if (text === "ping") {
      ws.send("pong");
      return;
    }
    // Hibernated WebSocket is a server->client push channel; ignore unknown frames safely
  }

  public async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    try {
      ws.close(code, reason.slice(0, 64));
    } catch {
      // Already closed
    }
  }

  public async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    try {
      ws.close(1011, "ws_error");
    } catch {
      // Already closed
    }
  }
}
