import {
  type AuthenticatedDashboardMember,
  authenticateDashboardAccessRequest,
  computeAccessLoginHashHex,
  isCloudflareAccessEdgeRequired,
} from "./access-jwt.ts";
import {
  type EnrolledDeviceRecord,
  importEd25519SpkiPublicKey,
  verifyAgentEd25519Request,
} from "./auth-ed25519.ts";
import {
  adminDecideGrant,
  applyHistoricalAdjustments,
  bindDeviceToAccount,
  castMajorityGrantVote,
  claimDeviceRefreshJob,
  claimWebMemberSessionWithPin,
  classifyMemberLiveActiveStatus,
  consumeEnrollmentCodeAndRegisterDevice,
  countOtherActiveAdmins,
  createChatRoomInD1,
  createFamilyWebhook,
  createMajorityGrant,
  deleteFamilyWebhook,
  dispatchZeroPiiWebhooks,
  enqueueDeviceRefreshJob,
  eraseDeviceFromD1,
  failOpenRefreshJobsForDevice,
  finishDeviceRefreshJob,
  getDeviceBoundAccounts,
  getDeviceRefreshJob,
  getFamilyExpectedClientHashes,
  getFamilyLedgerBlobs,
  getFamilyV2Keys,
  getFamilyVotingSettings,
  getPriceCatalogForFamily,
  insertChatMessageAndPrune,
  issueOneTimeEnrollmentCodes,
  issueWebHandoffToken,
  listChatMessagesInD1,
  listChatRoomsForAccount,
  listEnrollmentCodes,
  listFamilyKeyEpochs,
  listFamilyKeyVersions,
  listFamilyWebhooks,
  listGrantsWithVotes,
  listPolicyViolationAlerts,
  lookupEnrolledDevice,
  patchFamilyMember,
  previewHistoricalAdjustments,
  summarizeMemberIntegrity,
  queryAdminAuditEvents,
  queryDashboardEventsPage,
  dedupeRollupWindowTwins,
  queryDashboardMembers,
  queryDashboardSummary,
  queryDashboardTrends30d,
  queryMemberDetailFromD1,
  queryOwnerSealedModels,
  queryPolicySyncReceipt,
  recordAdminAuditEvent,
  recordPolicyViolationAlert,
  redeemWebHandoffToken,
  rekeyChatRoomInD1,
  removeFamilyMember,
  retireDeviceInD1,
  revokeEnrollmentCode,
  revokeFamilySessions,
  revokeWebSessionByToken,
  rotateFamilyKeyEpoch,
  rotateFamilyV2Keys,
  setMemberEcdhPublicKey,
  setMemberPinHash,
  transferFamilyOwner,
  unbindDeviceFromAccount,
  updateChatRoomMemberInD1,
  updateDeviceIntegrityTelemetry,
  updateFamilyExpectedClientHashes,
  updateFamilyLedgerBlobs,
  updateFamilyVotingSettings,
  updateFamilyWebhook,
  upsertFamilyV2Keys,
  upsertPriceCatalogEntries,
  withdrawMajorityGrant,
  zeroMemberQuotaPoliciesForRestricted,
} from "./d1-storage.ts";
import { isMissingSchemaError } from "./db-adapter.ts";
import {
  FamilyHubDO,
  type InternalBroadcastRequest,
  type InternalEraseDeviceRequest,
  type InternalPolicyNotifyRequest,
  type InternalPulseEnvelope,
  type InternalSlotQueueRequest,
} from "./family-hub-do.ts";
import {
  computeDynamicBucketBurstPpm,
  computeMemberLockedBuckets,
  defaultFullPoolMicroUsd,
  defaultTailWindowMinutes,
  getFamilyMinClientVersion,
  queryForensicsSummary,
  queryMemberForensicsDetail,
  setFamilyMinClientVersion,
} from "./forensics.ts";
import { syncPricingCatalogWithD1 } from "./pricing-sync.ts";
import {
  inferSeatAllocationMode,
  resolveSeatAllocationsPpm,
  type SeatAllocationInput,
} from "./seat-allocation.ts";
import {
  HUB_VERSION,
  buildAgentHeaders,
  buildDashboardSecurityHeaders,
  compareSemver,
  enforceHttpsTransport,
  isSingleOriginMode,
  serveStaticAssetWithEtag,
  validateDashboardMutationGuard,
  validateDashboardWsOrigin,
} from "./security.ts";
import {
  AgentChatMessageCreateSchema,
  AgentChatRoomCreateSchema,
  AgentEnrollRequestSchema,
  AgentGrantRequestSchema,
  AgentGrantVoteRequestSchema,
  AgentGrantWithdrawRequestSchema,
  AgentIdentityProbeRequestSchema,
  AgentRefreshJobClaimRequestSchema,
  AgentRefreshJobFinishRequestSchema,
  type AgentRosterMember,
  type AgentRosterResponse,
  AgentViolationReportRequestSchema,
  AgentWebHandoffRequestSchema,
  CANONICAL_QUOTA_BUCKETS,
  CLOCK_SKEW_MAX_MS,
  DEFAULT_ALLOCATED_PPM,
  DEFAULT_BURST_MAX_PPM,
  DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
  DEFAULT_TAIL_BURST_MAX_PPM,
  DEFAULT_TAIL_POOL_FLOOR_PPM,
  DashboardBootstrapRequestSchema,
  DashboardChatMessageCreateSchema,
  DashboardChatRoomCreateSchema,
  DashboardChatRoomMembersUpdateSchema,
  DashboardChatRoomRekeySchema,
  DashboardDeviceActionSchema,
  DashboardEnrollCodeCreateSchema,
  DashboardFamilyLedgerUpdateSchema,
  DashboardGrantActionSchema,
  DashboardHandoffRedeemSchema,
  DashboardIntegrityHashesUpdateSchema,
  DashboardKeysRotateEpochSchema,
  DashboardKeysRotateSchema,
  DashboardMemberEcdhKeySchema,
  DashboardMemberPatchSchema,
  DashboardMemberPinSetSchema,
  DashboardMemberUpsertSchema,
  DashboardMinClientVersionSchema,
  DashboardOwnerTransferSchema,
  DashboardPoliciesPreviewRequestSchema,
  type DashboardPolicyPreviewDiffItem,
  DashboardPoliciesUpsertSchema,
  DashboardPoolCalibrationSchema,
  DashboardPriceCatalogUpdateSchema,
  DashboardPricingSyncSchema,
  DashboardSeatClaimSchema,
  DashboardSessionsRevokeSchema,
  DashboardV2KeysSetupSchema,
  DashboardVotingSettingsSchema,
  DashboardWebhookCreateSchema,
  DashboardWebhookRenewalNotifySchema,
  DashboardWebhookUpdateSchema,
  HistoricalAdjustmentApplyRequestSchema,
  HistoricalAdjustmentPreviewRequestSchema,
  UuidLikeSchema,
  type Env,
  type IntegrityStatus,
  MAX_AGENT_BODY_BYTES,
  MAX_FAMILY_SEATS,
  type PolicyViolationAlert,
  type ReconciliationBucketStatus,
  SlotQueueActionSchema,
  SyncPulseRequestSchema,
  type UnmonitoredUsageAnalysis,
  type ZeroPiiWebhookEvent,
  base64OrUrlToBytes,
  findForbiddenWireKey,
  getNowMs,
  hmacSha256Hex,
  timingSafeEqualStrings,
} from "./types.ts";
import { motionModule } from "./tide/tide-motion.generated.ts";
import { DASHBOARD_CSS, DASHBOARD_HTML, DASHBOARD_JS } from "./web-assets.ts";

export { FamilyHubDO };

// Isolate-local fallback token-bucket rate limiter when Cloudflare `RateLimit` binding is absent.
// Scoped via WeakMap<D1Database, ...> so separate unit-test harnesses never cross-contaminate!
const fallbackRateLimitBuckets = new WeakMap<
  object,
  Map<string, { count: number; resetAtMs: number }>
>();

function checkFallbackRateLimit(
  env: Env,
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number,
): boolean {
  const scopeKey = env.DB as unknown as object;
  let buckets = fallbackRateLimitBuckets.get(scopeKey);
  if (!buckets) {
    buckets = new Map();
    fallbackRateLimitBuckets.set(scopeKey, buckets);
  }
  if (buckets.size > 1024) {
    for (const [k, v] of buckets) {
      if (v.resetAtMs <= nowMs) {
        buckets.delete(k);
      }
    }
  }
  const entry = buckets.get(key);
  if (!entry || entry.resetAtMs <= nowMs) {
    if (!entry && buckets.size >= 10_000) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) {
        buckets.delete(oldestKey);
      }
    }
    buckets.set(key, { count: 1, resetAtMs: nowMs + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

async function checkRateLimitWithKey(
  limiter: RateLimit | undefined,
  key: string,
  env: Env,
  fallbackLimit: number,
  fallbackWindowMs: number,
  nowMs: number,
): Promise<boolean> {
  if (limiter) {
    const outcome = await limiter.limit({ key });
    return outcome.success;
  }
  return checkFallbackRateLimit(env, key, fallbackLimit, fallbackWindowMs, nowMs);
}

async function checkEphemeralIpRateLimit(
  limiter: RateLimit | undefined,
  request: Request,
  env: Env,
  scopePrefix: string,
  fallbackLimit: number,
  nowMs: number,
): Promise<boolean> {
  const internalRlToken = env.__AGY_NODE_INTERNAL_RL_TOKEN?.trim() ?? "";
  let transientIp = "";
  if (internalRlToken) {
    const providedToken =
      request.headers.get("X-Agy-Internal-Rl-Token")?.trim() ?? "";
    if (
      providedToken &&
      timingSafeEqualStrings(providedToken, internalRlToken)
    ) {
      transientIp =
        request.headers.get("X-Agy-Internal-Client-Ip")?.trim() ?? "";
    }
  } else {
    transientIp = request.headers.get("CF-Connecting-IP") ?? "";
  }
  const rlSecret =
    env.EPHEMERAL_RL_SECRET || env.SERVER_ACCESS_PEPPER || "ephemeral-rl";
  const key = transientIp
    ? `${scopePrefix}:${await hmacSha256Hex(rlSecret, transientIp)}`
    : `${scopePrefix}:default`;
  return await checkRateLimitWithKey(
    limiter,
    key,
    env,
    fallbackLimit,
    60_000,
    nowMs,
  );
}

async function checkAuthenticatedDeviceRateLimit(
  env: Env,
  deviceId: string,
  nowMs: number,
): Promise<boolean> {
  // B-04: Key strictly by `dev:<deviceId>` when authenticated so home NAT peers never collide!
  return await checkRateLimitWithKey(
    env.AGENT_RATE_LIMITER,
    `dev:${deviceId}`,
    env,
    120,
    60_000,
    nowMs,
  );
}

function dashboardJson(
  payload: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildDashboardSecurityHeaders(
      "application/json; charset=utf-8",
      extraHeaders,
    ),
  });
}

function agentJson(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildAgentHeaders(),
  });
}

function extractNormalizedHostname(request: Request): string {
  const rawHost = request.headers.get("Host")?.trim();
  const hostSource = rawHost || new URL(request.url).host;
  return hostSource.replace(/:\d+$/, "").toLowerCase();
}

async function readBoundedBodyBytes(
  request: Request,
  maxBytes = MAX_AGENT_BODY_BYTES,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  const clHeader = request.headers.get("Content-Length");
  if (clHeader !== null) {
    const parsedLen = Number(clHeader);
    if (!Number.isFinite(parsedLen) || parsedLen < 0 || parsedLen > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return { ok: false };
        }
        chunks.push(value);
      }
    }
  } catch {
    return { ok: false };
  }

  if (chunks.length === 0) {
    return { ok: true, bytes: new Uint8Array(0) };
  }
  if (chunks.length === 1) {
    return { ok: true, bytes: chunks[0]! };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: merged };
}

function parseStrictJsonBody(bytes: Uint8Array):
  | { ok: true; data: unknown }
  | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return { ok: true, data: {} };
  }
  let parsed: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "malformed_json" };
  }
  const forbiddenHit = findForbiddenWireKey(parsed);
  if (forbiddenHit !== null) {
    return { ok: false, error: "forbidden_privacy_field_rejected" };
  }
  return { ok: true, data: parsed };
}

function getFamilyHubStub(env: Env, familyId: string): DurableObjectStub {
  const doId = env.FAMILY_HUB.idFromName(familyId);
  return env.FAMILY_HUB.get(doId);
}

function viewDigest(env: Env, familyId: string, code: string) {
  return hmacSha256Hex(env.SERVER_ACCESS_PEPPER, `family-usage-view:v1:${familyId}:${code}`);
}

async function usagePreview(env: Env, familyId: string, nowMs: number): Promise<Response> {
  const todayKey = new Date(nowMs).toISOString().slice(0,10);
  const [rollupRes, live] = await Promise.all([
    env.DB.prepare(`SELECT account_blind_id, bucket_id, steps_count, total_tokens, cost_micro_usd
      FROM usage_rollups_daily WHERE family_id=? AND day_key=?`).bind(familyId,todayKey)
      .all<{account_blind_id:string; bucket_id:string; steps_count:number; total_tokens:number; cost_micro_usd:number}>(),
    getFamilyHubStub(env,familyId).fetch("https://do.internal/internal/usage-preview"),
  ]);
  let steps = 0;
  let tokens = 0;
  for (const dedup of dedupeRollupWindowTwins(
    (rollupRes.results ?? []).map((r) => ({
      accountBlindId: r.account_blind_id,
      bucketId: r.bucket_id,
      stepsCount: r.steps_count,
      totalTokens: r.total_tokens,
      costMicroUsd: r.cost_micro_usd,
    })),
    (r) => r.accountBlindId,
  )) {
    steps += dedup.stepsCount;
    tokens += dedup.totalTokens;
  }
  const state = live.ok ? await live.json() as {online:number; buckets:unknown[]} : null;
  return dashboardJson({familyId,serverTimeMs:nowMs,todayKey,steps,
    tokens,online:state?.online ?? null,buckets:state?.buckets ?? []});
  }

async function enforceAgentNonce(
  env: Env,
  familyId: string,
  deviceId: string,
  nonce: string,
): Promise<Response | null> {
  const stub = getFamilyHubStub(env, familyId);
  const nonceResp = await stub.fetch("https://do.internal/internal/check-nonce", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ familyId, deviceId, nonce }),
  });
  if (!nonceResp.ok) {
    const errBody = await nonceResp.text();
    return new Response(errBody, {
      status: nonceResp.status,
      headers: buildAgentHeaders(),
    });
  }
  return null;
}

async function disconnectDashboardSessions(env: Env, familyId: string, accountId?: string | null) {
  const response = await getFamilyHubStub(env, familyId).fetch("https://do.internal/internal/disconnect-dashboard", {
    method: "POST", body: JSON.stringify({ accountId }),
  });
  if (!response.ok) throw new Error("Could not invalidate dashboard connections");
}

async function notifyDoPolicyUpdated(
  env: Env,
  payload: InternalPolicyNotifyRequest,
): Promise<void> {
  const stub = getFamilyHubStub(env, payload.familyId);
  await stub.fetch("https://do.internal/internal/notify-policy-updated", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function notifyAllFamiliesPolicyUpdated(
  env: Env,
  reason: InternalPolicyNotifyRequest["reason"],
): Promise<void> {
  const res = await env.DB.prepare(
    `SELECT family_id, policy_revision FROM families`,
  ).all<{ family_id: string; policy_revision: number }>();
  const rows = res.results ?? [];
  await Promise.all(
    rows.map((f) =>
      notifyDoPolicyUpdated(env, {
        familyId: f.family_id,
        policyRevision: Number(f.policy_revision ?? 1),
        reason,
      }),
    ),
  );
}

async function broadcastDoEvent(
  env: Env,
  payload: InternalBroadcastRequest,
): Promise<void> {
  const stub = getFamilyHubStub(env, payload.familyId);
  await stub.fetch("https://do.internal/internal/broadcast", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function fetchOnlineMembersFromDo(
  env: Env,
  familyId: string,
): Promise<string[]> {
  try {
    const stub = getFamilyHubStub(env, familyId);
    const resp = await stub.fetch("https://do.internal/internal/online-members", {
      method: "GET",
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { onlineAccountBlindIds?: string[] };
    return data.onlineAccountBlindIds ?? [];
  } catch {
    return [];
  }
}

interface DoLiveStateOverlay {
  liveLedger?: Array<{
    accountBlindId: string;
    bucketId: string;
    windowResetAtMs: number;
    usedCostMicroUsd: number;
    usedEstimatedPpm: number;
    effectiveCeilingPpm?: number;
    approvedExtraPpm?: number;
    officialRemPpm: number | null;
    updatedAtMs: number;
  }>;
  reconciliation?: ReconciliationBucketStatus[];
  unmonitoredAnalysis?: UnmonitoredUsageAnalysis;
  memberLastSeenMs?: Record<string, number>;
  recentConversationIds?: string[];
  onlineWsAccountBlindIds?: string[];
  deviceIntegrityByDeviceId?: Record<
    string,
    {
      accountBlindId: string;
      integrityStatus: IntegrityStatus;
      clientVersion: string | null;
      lastManifestHash: string | null;
      lastHookSeq: number;
      updatedAtMs: number;
    }
  >;
  recentViolations?: PolicyViolationAlert[];
}

function buildFallbackUnmonitoredAnalysis(
  members: Array<{
    accountBlindId: string;
    accessPolicy: "authorized" | "restricted";
    status: string;
    pluginInstalled: boolean;
  }>,
  recentViolations: PolicyViolationAlert[],
  nowMs: number,
): UnmonitoredUsageAnalysis {
  const authorizedNotInstalledBlindIds = members
    .filter(
      (m) =>
        m.status === "active" &&
        m.accessPolicy === "authorized" &&
        !m.pluginInstalled,
    )
    .map((m) => m.accountBlindId)
    .sort();
  const cutoff = nowMs - 24 * 60 * 60_000;
  const restrictedViolationBlindIds = Array.from(
    new Set(
      recentViolations
        .filter(
          (v) =>
            v.occurredAtMs >= cutoff &&
            (v.violationKind === "restricted_usage_attempt" ||
              v.violationKind === "restricted_usage_recorded"),
        )
        .map((v) => v.accountBlindId),
    ),
  ).sort();
  const analysisSeverity =
    restrictedViolationBlindIds.length > 0
      ? "critical_violation"
      : authorizedNotInstalledBlindIds.length > 0
        ? "info_pending_install"
        : "ok";
  return {
    analysisSeverity,
    authorizedNotInstalledBlindIds,
    authorizedOfflineOrSuspectBlindIds: [],
    restrictedViolationBlindIds,
    worstBucketId: null,
    officialUsedPct: 0,
    reportedTotalUsedPct: 0,
    unattributedGapPct: 0,
    ghostDropPct: 0,
  };
}

function mergeMembersWithLiveState(
  membersPayload: Awaited<ReturnType<typeof queryDashboardMembers>>,
  liveState: DoLiveStateOverlay | null,
  nowMs: number,
) {
  const memberLastSeenMap = liveState?.memberLastSeenMs ?? {};
  const recentConversations = new Set(liveState?.recentConversationIds ?? []);
  const onlineWsSet = new Set(liveState?.onlineWsAccountBlindIds ?? []);
  const devIntByDev = liveState?.deviceIntegrityByDeviceId ?? {};
  const liveLedger = liveState?.liveLedger ?? [];

  const liveUsedPctByMember = new Map<string, number>();
  for (const row of liveLedger) {
    const pct =
      Math.round((Math.min(2_000_000, row.usedEstimatedPpm) / 10_000) * 10) / 10;
    const prev = liveUsedPctByMember.get(row.accountBlindId) ?? 0;
    if (pct > prev) {
      liveUsedPctByMember.set(row.accountBlindId, pct);
    }
  }

  // Reconcile each active device once. A recovered device must not compete with
  // its own stale database row, and revoked devices cannot flag a member forever.
  const devices = membersPayload.devices.map((d) => {
    const doInfo = devIntByDev[d.deviceId];
    if (!doInfo || doInfo.updatedAtMs < (d.lastIntegrityAtMs ?? 0)) return d;
    return {
      ...d,
      integrityStatus: doInfo.integrityStatus,
      clientVersion: doInfo.clientVersion ?? d.clientVersion,
      lastManifestHash: doInfo.lastManifestHash ?? d.lastManifestHash,
      lastHookSeq: Math.max(d.lastHookSeq, doInfo.lastHookSeq),
      lastIntegrityAtMs: Math.max(
        d.lastIntegrityAtMs ?? 0,
        doInfo.updatedAtMs,
      ),
    };
  });

  const members = membersPayload.members.map((m) => {
    const doLastSeen = memberLastSeenMap[m.accountBlindId] ?? 0;
    const isWsOnline = onlineWsSet.has(m.accountBlindId);
    const pluginInstalled = m.pluginInstalled || doLastSeen > 0 || isWsOnline;
    const combinedLastSeen = Math.max(m.lastSeenMs ?? 0, doLastSeen);
    const lastSeenMs = combinedLastSeen > 0 ? combinedLastSeen : null;
    const activeStatus = classifyMemberLiveActiveStatus({
      pluginInstalled,
      isWsOnline,
      recentConversation: recentConversations.has(m.accountBlindId),
      lastSeenMs,
      nowMs,
    });

    const reportingDevices = devices.filter(d => d.status === "active" &&
      (d.boundAccountBlindIds.includes(m.accountBlindId) || devIntByDev[d.deviceId]?.accountBlindId === m.accountBlindId));
    const summarized = (reportingDevices.length
      ? summarizeMemberIntegrity(reportingDevices, nowMs)
      : m) as {
      integrityStatus: IntegrityStatus;
      clientVersion: string | null;
      activeDeviceCount?: number;
      latestClientVersion?: string | null;
      issueOnOtherDevice?: boolean;
    };
    const {
      integrityStatus,
      clientVersion,
      activeDeviceCount,
      latestClientVersion,
      issueOnOtherDevice,
    } = summarized;
    const liveWindowUsedPct = liveUsedPctByMember.get(m.accountBlindId) ?? 0;

    return {
      ...m,
      pluginInstalled,
      activeStatus,
      lastSeenMs,
      integrityStatus,
      clientVersion,
      ...(activeDeviceCount !== undefined ? { activeDeviceCount } : {}),
      ...(latestClientVersion !== undefined ? { latestClientVersion } : {}),
      ...(issueOnOtherDevice !== undefined ? { issueOnOtherDevice } : {}),
      liveWindowUsedPct,
    };
  });

  return {
    todayKey: membersPayload.todayKey,
    members,
    devices,
  };
}

async function dispatchWebhookWithContext(
  env: Env,
  ctx: ExecutionContext | undefined,
  event: ZeroPiiWebhookEvent,
): Promise<void> {
  const task = dispatchZeroPiiWebhooks(env, event).catch(() => {});
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(task);
  } else if (env.__TEST_WEBHOOK_FETCHER) {
    await task;
  } else {
    void task;
  }
}

/**
 * `B-01` Device <-> Account Principal Binding enforcement helper.
 *
 * - On 0003-migrated DBs (`device.bound_account_blind_id !== undefined`):
 *   - If device already has bound account(s), enforces `boundAccounts.includes(candidate)`.
 *   - If device is legacy-unbound (`boundAccounts.length === 0`) and `allowLazyBind` is true
 *     (first `pulse` or `identity-probe`), lazily binds the device to `candidate` when it
 *     exists in `family_accounts`.
 *   - Unmatched non-family accounts on `pulse`/`identity-probe` (`allowUnmatchedFamilyAccount: true`)
 *     return `matchedFamilyAccount: false` (zero-leakage personal account detection).
 */
async function checkDevicePrincipalBinding(
  db: D1Database,
  device: EnrolledDeviceRecord,
  candidateAccountBlindId: string,
  opts: {
    allowLazyBind: boolean;
    allowUnmatchedFamilyAccount: boolean;
    nowMs: number;
  },
): Promise<
  | {
      ok: true;
      matchedFamilyAccount: boolean;
      role: "admin" | "member" | null;
      accessPolicy: "authorized" | "restricted" | null;
      isActive?: boolean;
      boundAccounts: string[];
    }
  | { ok: false; status: 403; errorCode: string }
> {
  const candidate = candidateAccountBlindId.trim().toLowerCase();
  const hasV3BindingSchema = device.bound_account_blind_id !== undefined;
  const boundAccounts = hasV3BindingSchema
    ? await getDeviceBoundAccounts(
        db,
        device.device_id,
        device.bound_account_blind_id,
      )
    : [];

  let memberRow: {
    account_blind_id: string;
    role: "admin" | "member";
    access_policy: "authorized" | "restricted";
    status?: "active" | "paused" | "expired";
    expires_at_ms?: number | null;
  } | null = null;

  try {
    memberRow = await db
      .prepare(
        `SELECT account_blind_id, role, access_policy, status, expires_at_ms
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(device.family_id, candidate)
      .first();
  } catch {
    memberRow = await db
      .prepare(
        `SELECT account_blind_id, role, access_policy
         FROM family_accounts
         WHERE family_id = ? AND account_blind_id = ?`,
      )
      .bind(device.family_id, candidate)
      .first();
  }

  if (!memberRow) {
    if (opts.allowUnmatchedFamilyAccount) {
      return {
        ok: true,
        matchedFamilyAccount: false,
        role: null,
        accessPolicy: null,
        boundAccounts,
      };
    }
    if (hasV3BindingSchema && boundAccounts.length > 0 && !boundAccounts.includes(candidate)) {
      return { ok: false, status: 403, errorCode: "device_account_mismatch" };
    }
    return { ok: false, status: 403, errorCode: "account_not_in_family" };
  }

  if (hasV3BindingSchema) {
    if (boundAccounts.length === 0) {
      if (opts.allowLazyBind) {
        await bindDeviceToAccount(db, {
          familyId: device.family_id,
          deviceId: device.device_id,
          accountBlindId: candidate,
          nowMs: opts.nowMs,
        });
        boundAccounts.push(candidate);
      } else {
        return { ok: false, status: 403, errorCode: "device_account_mismatch" };
      }
    } else if (!boundAccounts.includes(candidate)) {
      return { ok: false, status: 403, errorCode: "device_account_mismatch" };
    }
  }

  const isActive =
    (memberRow.status ?? "active") === "active" &&
    (memberRow.expires_at_ms == null || memberRow.expires_at_ms > opts.nowMs);
  const effectiveAccessPolicy: "authorized" | "restricted" = isActive
    ? memberRow.access_policy
    : "restricted";

  return {
    ok: true,
    matchedFamilyAccount: true,
    role: memberRow.role,
    accessPolicy: effectiveAccessPolicy,
    isActive,
    boundAccounts,
  };
}

// ============================================================================
// Subdomain 1: `AGENT_API_HOST` Handler (Ed25519 Asymmetric Auth · Zero Browser)
// ============================================================================

async function handleAgentApiHost(
  request: Request,
  url: URL,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  const nowMs = getNowMs(env);

  // Hard cross-site browser write protection: reject ANY request carrying an Origin header!
  if (request.headers.get("Origin") !== null) {
    return agentJson(
      { error: "origin_forbidden", serverTimeMs: nowMs },
      403,
    );
  }

  const path = url.pathname;
  const method = request.method.toUpperCase();

  // P0-2 Fix: Gate `GET /api/v1/agent/enrollment-key` behind Ed25519 device auth
  // (closes unauthenticated offline FamilyPasskey cracking oracle!)
  if (method === "GET" && path === "/api/v1/agent/enrollment-key") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const queryFamilyId = url.searchParams.get("familyId")?.trim() ?? "";
    if (
      queryFamilyId &&
      (!UuidLikeSchema.safeParse(queryFamilyId).success ||
        queryFamilyId.toLowerCase() !== auth.device.family_id.toLowerCase())
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const [row, keyEpochs] = await Promise.all([
      getFamilyV2Keys(env.DB, auth.device.family_id),
      listFamilyKeyEpochs(env.DB, auth.device.family_id),
    ]);
    return agentJson({
      wrappedDataKeyBlob: row?.wrapped_data_key_blob ?? null,
      keyVersion: row?.key_version ?? 0,
      keyEpochs,
      serverTimeMs: nowMs,
    });
  }

  // 1. One-time enrollment: `POST /api/v1/agent/enroll` (IP rate-limited)
  if (method === "POST" && path === "/api/v1/agent/enroll") {
    const allowed = await checkEphemeralIpRateLimit(
      env.ENROLL_RATE_LIMITER,
      request,
      env,
      "enroll",
      10,
      nowMs,
    );
    if (!allowed) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson(
        { error: "payload_too_large", serverTimeMs: nowMs },
        413,
      );
    }

    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }

    const validated = AgentEnrollRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_enroll_payload", serverTimeMs: nowMs },
        400,
      );
    }

    const importedKey = await importEd25519SpkiPublicKey(
      validated.data.publicKeySpkiB64,
    );
    if (!importedKey) {
      return agentJson(
        { error: "invalid_ed25519_spki_key", serverTimeMs: nowMs },
        400,
      );
    }

    const enrollRes = await consumeEnrollmentCodeAndRegisterDevice(
      env.DB,
      validated.data,
      nowMs,
    );
    if (!enrollRes.ok) {
      return agentJson(
        { error: enrollRes.errorCode, serverTimeMs: nowMs },
        enrollRes.status,
      );
    }

    const [v2KeysRow, keyEpochs] = await Promise.all([
      getFamilyV2Keys(env.DB, enrollRes.familyId),
      listFamilyKeyEpochs(env.DB, enrollRes.familyId),
    ]);
    return agentJson(
      {
        enrolled: true,
        wrappedDataKeyBlob: v2KeysRow?.wrapped_data_key_blob ?? undefined,
        ...(keyEpochs.length > 0 ? { keyEpochs } : {}),
        familyId: enrollRes.familyId,
        deviceId: validated.data.deviceId,
        ...(enrollRes.boundAccountBlindId
          ? { boundAccountBlindId: enrollRes.boundAccountBlindId }
          : {}),
        serverTimeMs: nowMs,
      },
      200,
    );
  }

  // 2. Zero-telemetry identity probe: `POST /api/v1/agent/identity-probe` (`B-08`, `B-18`)
  if (method === "POST" && path === "/api/v1/agent/identity-probe") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentIdentityProbeRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_identity_probe_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId &&
      validated.data.familyId.trim().toLowerCase() !==
        auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.accountBlindId,
      {
        allowLazyBind: true,
        allowUnmatchedFamilyAccount: true,
        nowMs,
      },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (!binding.matchedFamilyAccount) {
      return agentJson({
        ok: true,
        accountMatched: false,
        serverTimeMs: nowMs,
      });
    }
    if (validated.data.memberEcdhPublicJwk) {
      const registered = await setMemberEcdhPublicKey(env.DB, {
        familyId: auth.device.family_id,
        accountBlindId: validated.data.accountBlindId,
        memberEcdhPublicJwk: validated.data.memberEcdhPublicJwk,
        nowMs,
      });
      if (!registered) return agentJson({ error: "chat_device_key_exists" }, 409);
    }
    return agentJson({
      ok: true,
      accountMatched: true,
      accessPolicy: binding.accessPolicy,
      ...(env.REALTIME_DISABLED === "true" ? {realtimeAvailable:false} : {}),
      serverTimeMs: nowMs,
    });
  }

  // 3. Stateless baseline sync pulse: `POST /api/v1/sync/pulse`
  if (method === "POST" && path === "/api/v1/sync/pulse") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson(
        { error: "payload_too_large", serverTimeMs: nowMs },
        413,
      );
    }

    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }

    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }

    const validated = SyncPulseRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_pulse_schema", serverTimeMs: nowMs },
        400,
      );
    }

    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson(
        { error: "family_mismatch", serverTimeMs: nowMs },
        403,
      );
    }

    // B-01: Verify device <-> account binding (lazily binds first family account;
    // unmatched personal accounts pass through to return `{ accountMatched: false }`)
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.activeAccountBlindId,
      {
        allowLazyBind: true,
        allowUnmatchedFamilyAccount: true,
        nowMs,
      },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }

    // B-01: Verify EVERY event in `eventsBatch` & `rollupBreakdowns` matches bound account(s)
    if (binding.matchedFamilyAccount) {
      const hasV3 = auth.device.bound_account_blind_id !== undefined;
      for (const ev of validated.data.eventsBatch) {
        if (
          ev.accountBlindId !== validated.data.activeAccountBlindId ||
          (hasV3 && !binding.boundAccounts.includes(ev.accountBlindId))
        ) {
          return agentJson(
            { error: "device_account_mismatch", serverTimeMs: nowMs },
            403,
          );
        }
      }
      for (const rb of validated.data.rollupBreakdowns ?? []) {
        if (
          rb.accountBlindId !== validated.data.activeAccountBlindId ||
          (hasV3 && !binding.boundAccounts.includes(rb.accountBlindId))
        ) {
          return agentJson(
            { error: "device_account_mismatch", serverTimeMs: nowMs },
            403,
          );
        }
      }
    }

    const envelope: InternalPulseEnvelope = {
      familyId: auth.device.family_id,
      deviceId: auth.device.device_id,
      nonce: auth.nonce,
      deviceLastFlushedAtMs: auth.device.last_flushed_at_ms,
      pulse: validated.data,
    };

    const stub = getFamilyHubStub(env, auth.device.family_id);
    const doResp = await stub.fetch("https://do.internal/internal/pulse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
    });

    const doBody = await doResp.text();
    return new Response(doBody, {
      status: doResp.status,
      headers: buildAgentHeaders(),
    });
  }

  // 4. On-demand hibernated WebSocket: `GET /api/v1/sync/ws`
  if (method === "GET" && path === "/api/v1/sync/ws") {
    const upgrade = request.headers.get("Upgrade")?.toLowerCase();
    if (upgrade !== "websocket") {
      return agentJson(
        { error: "websocket_upgrade_required", serverTimeMs: nowMs },
        426,
      );
    }

    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
      allowWebSocketProtocolAuth: true,
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }

    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    const hasV3 = auth.device.bound_account_blind_id !== undefined;
    const boundAccounts = hasV3
      ? await getDeviceBoundAccounts(
          env.DB,
          auth.device.device_id,
          auth.device.bound_account_blind_id,
        )
      : [];

    const queryAccount = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    const requestedAcct =
      auth.requestedAccountBlindId ||
      (/^[0-9a-f]{64}$/.test(queryAccount) ? queryAccount : "") ||
      (boundAccounts[0] ?? "");

    let wsAccountBlindId = "";
    let wsAccessPolicy: "authorized" | "restricted" = "restricted";
    let agentValidUntilMs = nowMs + 12 * 3_600_000;
    if (hasV3 && boundAccounts.length === 0) return agentJson({ error: "device_account_mismatch" }, 403);
    if (requestedAcct) {
      if (!boundAccounts.includes(requestedAcct)) {
        return agentJson({ error: "device_account_mismatch", serverTimeMs: nowMs }, 403);
      }
      const account = await env.DB.prepare(
        `SELECT access_policy, expires_at_ms FROM family_accounts WHERE family_id = ? AND account_blind_id = ?
         AND status = 'active' AND (expires_at_ms IS NULL OR expires_at_ms > ?)`,
      ).bind(auth.device.family_id, requestedAcct, nowMs)
        .first<{ access_policy: "authorized" | "restricted"; expires_at_ms: number | null }>();
      if (!account) return agentJson({ error: "account_not_authorized", serverTimeMs: nowMs }, 403);
      wsAccountBlindId = requestedAcct;
      wsAccessPolicy = account.access_policy;
      if (account.expires_at_ms !== null && account.expires_at_ms > nowMs) {
        agentValidUntilMs = Math.min(agentValidUntilMs, account.expires_at_ms);
      }
    }
    const stub = getFamilyHubStub(env, auth.device.family_id);
    return await stub.fetch("https://do.internal/internal/ws", {
      method: "GET",
      headers: {
        Upgrade: "websocket",
        "X-Internal-Family-Id": auth.device.family_id,
        "X-Internal-Device-Id": auth.device.device_id,
        "X-Internal-Nonce": auth.nonce,
        "X-Internal-Account-Blind-Id": wsAccountBlindId,
        "X-Internal-Access-Policy": wsAccessPolicy,
        "X-Internal-Valid-Until": String(agentValidUntilMs),
        ...(auth.requestedWsSubprotocol
          ? { "X-Internal-Ws-Subprotocol": auth.requestedWsSubprotocol }
          : {}),
      },
    });
  }

  // 5. Signed temporary quota override request: `POST /api/v1/agent/grant-request`
  if (method === "POST" && path === "/api/v1/agent/grant-request") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson(
        { error: "payload_too_large", serverTimeMs: nowMs },
        413,
      );
    }

    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }

    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }

    const validated = AgentGrantRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_grant_request_payload", serverTimeMs: nowMs },
        400,
      );
    }

    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson(
        { error: "family_mismatch", serverTimeMs: nowMs },
        403,
      );
    }

    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.accountBlindId,
      {
        allowLazyBind: false,
        allowUnmatchedFamilyAccount: false,
        nowMs,
      },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.accessPolicy !== "authorized") {
      return agentJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }

    if (validated.data.selfBoost) {
      const result = await getFamilyHubStub(env, auth.device.family_id).fetch("https://do.internal/internal/self-boost", {
        method:"POST", body:JSON.stringify({familyId:auth.device.family_id,
          grantId: validated.data.grantId.trim().toLowerCase(),
          accountBlindId:validated.data.accountBlindId, bucketId:validated.data.bucketId,
          windowResetAtMs:validated.data.windowResetAtMs}),
      });
      return agentJson({...await result.json() as Record<string,unknown>, serverTimeMs:nowMs}, result.status);
    }

    const onlineMembers = await fetchOnlineMembersFromDo(
      env,
      auth.device.family_id,
    );
    const grantId = validated.data.grantId.trim().toLowerCase();
    const createRes = await createMajorityGrant(env.DB, {
      grantId,
      familyId: auth.device.family_id,
      accountBlindId: validated.data.accountBlindId,
      bucketId: validated.data.bucketId,
      windowResetAtMs: validated.data.windowResetAtMs,
      extraPpm: validated.data.requestedExtraPpm,
      e2eeReasonBlob: validated.data.e2eeReasonBlob ?? null,
      nowMs,
      onlineAccountBlindIds: onlineMembers,
    });
    if (!createRes.ok) {
      return agentJson(
        { error: createRes.errorCode, serverTimeMs: nowMs },
        createRes.status,
      );
    }

    const createdGrant = createRes.grant;
    if (createRes.autoApproved) {
      await broadcastDoEvent(env, {
        familyId: auth.device.family_id,
        reloadPolicy: true,
        audience: { kind: "authorized_or_admin" },
        frame: { type: "GRANT_DECIDED", grant: createdGrant },
      });
      if (createRes.policyRevision !== null) {
        await notifyDoPolicyUpdated(env, {
          familyId: auth.device.family_id,
          policyRevision: createRes.policyRevision,
          reason: "grant_decided",
          grantId,
          accountBlindId: createdGrant.accountBlindId,
          bucketId: createdGrant.bucketId,
          extraPpm: createdGrant.extraPpm,
        });
      }
      await dispatchWebhookWithContext(env, ctx, {
        eventType: "grant_decided",
        severity: "info",
        familyId: auth.device.family_id,
        bucketId: createdGrant.bucketId,
        grantStatus: "approved",
        extraPct: Math.round(createdGrant.extraPpm / 10_000),
        occurredAtMs: nowMs,
      });
    } else {
      await broadcastDoEvent(env, {
        familyId: auth.device.family_id,
        reloadPolicy: true,
        audience: { kind: "authorized_or_admin" },
        frame: { type: "GRANT_REQUEST_CREATED", grant: createdGrant },
      });
      await dispatchWebhookWithContext(env, ctx, {
        eventType: "grant_created",
        severity: "info",
        familyId: auth.device.family_id,
        bucketId: createdGrant.bucketId,
        extraPct: Math.round(createdGrant.extraPpm / 10_000),
        approveCount: createdGrant.approveCount,
        requiredApprovals: createdGrant.requiredApprovals,
        occurredAtMs: nowMs,
      });
    }

    return agentJson(
      {
        ok: true,
        requested: true,
        grantId,
        status: createdGrant.status,
        approveCount: createdGrant.approveCount,
        requiredApprovals: createdGrant.requiredApprovals,
        eligibleVoterCount: createdGrant.eligibleVoterCount,
        serverTimeMs: nowMs,
      },
      201,
    );
  }

  // 6. Signed democratic majority vote on grant: `POST /api/v1/agent/grant-vote`
  if (method === "POST" && path === "/api/v1/agent/grant-vote") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentGrantVoteRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson({ error: "invalid_vote_payload", serverTimeMs: nowMs }, 400);
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.voterAccountBlindId,
      {
        allowLazyBind: false,
        allowUnmatchedFamilyAccount: false,
        nowMs,
      },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }

    const voteRes = await castMajorityGrantVote(env.DB, {
      familyId: auth.device.family_id,
      grantId: validated.data.grantId.trim().toLowerCase(),
      voterAccountBlindId: validated.data.voterAccountBlindId,
      vote: validated.data.vote,
      nowMs,
    });
    if (!voteRes.ok) {
      return agentJson(
        { error: voteRes.errorCode, serverTimeMs: nowMs },
        voteRes.status,
      );
    }

    if (voteRes.newlyDecided) {
      await broadcastDoEvent(env, {
        familyId: auth.device.family_id,
        reloadPolicy: true,
        audience: { kind: "authorized_or_admin" },
        frame: {
          type: "GRANT_DECIDED",
          grant: voteRes.grant,
        },
      });
      if (voteRes.newlyDecided === "approved" && voteRes.policyRevision !== null) {
        await notifyDoPolicyUpdated(env, {
          familyId: auth.device.family_id,
          policyRevision: voteRes.policyRevision,
          reason: "grant_decided",
          grantId: voteRes.grant.grantId,
          accountBlindId: voteRes.grant.accountBlindId,
          bucketId: voteRes.grant.bucketId,
          extraPpm: voteRes.grant.extraPpm,
        });
      }
      await dispatchWebhookWithContext(env, ctx, {
        eventType: "grant_decided",
        severity: "info",
        familyId: auth.device.family_id,
        bucketId: voteRes.grant.bucketId,
        grantStatus: voteRes.newlyDecided,
        extraPct: Math.round(voteRes.grant.extraPpm / 10_000),
        occurredAtMs: nowMs,
      });
    } else {
      await broadcastDoEvent(env, {
        familyId: auth.device.family_id,
        reloadPolicy: true,
        audience: { kind: "authorized_or_admin" },
        frame: {
          type: "GRANT_VOTE_UPDATED",
          grant: voteRes.grant,
        },
      });
    }

    return agentJson({
      ok: true,
      grantId: voteRes.grant.grantId,
      status: voteRes.grant.status,
      approveCount: voteRes.grant.approveCount,
      rejectCount: voteRes.grant.rejectCount,
      requiredApprovals: voteRes.grant.requiredApprovals,
      eligibleVoterCount: voteRes.grant.eligibleVoterCount,
      serverTimeMs: nowMs,
    });
  }

  // 7. Signed requester withdraw grant: `POST /api/v1/agent/grant-withdraw` (`B-23`)
  if (method === "POST" && path === "/api/v1/agent/grant-withdraw") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentGrantWithdrawRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_grant_withdraw_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId &&
      validated.data.familyId.trim().toLowerCase() !==
        auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const boundAccounts = await getDeviceBoundAccounts(
      env.DB,
      auth.device.device_id,
      auth.device.bound_account_blind_id,
    );
    let allowedIds = boundAccounts;
    if (validated.data.accountBlindId) {
      const binding = await checkDevicePrincipalBinding(
        env.DB,
        auth.device,
        validated.data.accountBlindId,
        { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
      );
      if (!binding.ok) {
        return agentJson(
          { error: binding.errorCode, serverTimeMs: nowMs },
          binding.status,
        );
      }
      allowedIds = [validated.data.accountBlindId];
    } else if (
      auth.device.bound_account_blind_id !== undefined &&
      allowedIds.length === 0
    ) {
      return agentJson(
        { error: "device_account_mismatch", serverTimeMs: nowMs },
        403,
      );
    }

    const withdrawRes = await withdrawMajorityGrant(env.DB, {
      familyId: auth.device.family_id,
      grantId: validated.data.grantId,
      allowedAccountBlindIds: allowedIds,
      isAdmin: false,
      nowMs,
    });
    if (!withdrawRes.ok) {
      return agentJson(
        { error: withdrawRes.errorCode, serverTimeMs: nowMs },
        withdrawRes.status,
      );
    }

    await broadcastDoEvent(env, {
      familyId: auth.device.family_id,
      reloadPolicy: true,
      audience: { kind: "authorized_or_admin" },
      frame: { type: "GRANT_DECIDED", grant: withdrawRes.grant },
    });
    await dispatchWebhookWithContext(env, ctx, {
      eventType: "grant_decided",
      severity: "info",
      familyId: auth.device.family_id,
      bucketId: withdrawRes.grant.bucketId,
      grantStatus: "withdrawn",
      extraPct: Math.round(withdrawRes.grant.extraPpm / 10_000),
      occurredAtMs: nowMs,
    });

    return agentJson({
      ok: true,
      grantId: withdrawRes.grant.grantId,
      status: "withdrawn",
      serverTimeMs: nowMs,
    });
  }

  // 8. Authorized member grants list: `GET /api/v1/agent/grants`
  if (method === "GET" && path === "/api/v1/agent/grants") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    let accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    if (!accountBlindId && auth.device.bound_account_blind_id) {
      accountBlindId = auth.device.bound_account_blind_id;
    }
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson(
        { error: "invalid_account_blind_id", serverTimeMs: nowMs },
        400,
      );
    }
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      accountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.accessPolicy !== "authorized") {
      return agentJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }
    const grants = await listGrantsWithVotes(env.DB, {
      familyId: auth.device.family_id,
      viewerAccountBlindId: accountBlindId,
      pendingOnly: false,
      nowMs,
    });
    return agentJson({ serverTimeMs: nowMs, grants });
  }

  // 9. Standalone <=6-member E2EE Family Group Chat (Agent API)
  if (method === "GET" && path === "/api/v1/agent/chat/rooms") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson(
        { error: "invalid_account_blind_id", serverTimeMs: nowMs },
        400,
      );
    }
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      accountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.isActive === false) {
      return agentJson({ error: "member_inactive", serverTimeMs: nowMs }, 403);
    }
    if (binding.role !== "admin" && binding.accessPolicy !== "authorized") {
      return agentJson({ error: "member_restricted", serverTimeMs: nowMs }, 403);
    }
    const payload = await listChatRoomsForAccount(env.DB, {
      familyId: auth.device.family_id,
      accountBlindId,
      isAdmin: binding.role === "admin",
    });
    return agentJson({ serverTimeMs: nowMs, ...payload });
  }

  if (method === "POST" && path === "/api/v1/agent/chat/rooms") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentChatRoomCreateSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_chat_room_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.creatorAccountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.isActive === false) {
      return agentJson({ error: "member_inactive", serverTimeMs: nowMs }, 403);
    }
    if (binding.role !== "admin" && binding.accessPolicy !== "authorized") {
      return agentJson({ error: "member_restricted", serverTimeMs: nowMs }, 403);
    }

    const res = await createChatRoomInD1(env.DB, {
      familyId: auth.device.family_id,
      roomId: validated.data.roomId.trim().toLowerCase(),
      creatorAccountBlindId: validated.data.creatorAccountBlindId,
      e2eeRoomNameBlob: validated.data.e2eeRoomNameBlob,
      memberAccountBlindIds: validated.data.memberAccountBlindIds,
      roomKeyWraps: validated.data.roomKeyWraps,
      nowMs,
    });
    if (!res.ok) {
      return agentJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return agentJson(
      { ok: true, roomId: res.roomId, keyVersion: res.keyVersion, serverTimeMs: nowMs },
      201,
    );
  }

  if (method === "GET" && path === "/api/v1/agent/chat/messages") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const roomId = (url.searchParams.get("roomId") ?? "").trim().toLowerCase();
    const accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    const limit = Number(url.searchParams.get("limit") ?? "50");
    if (!roomId || !/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson({ error: "invalid_chat_query", serverTimeMs: nowMs }, 400);
    }
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      accountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.isActive === false) {
      return agentJson({ error: "member_inactive", serverTimeMs: nowMs }, 403);
    }
    if (binding.role !== "admin" && binding.accessPolicy !== "authorized") {
      return agentJson({ error: "member_restricted", serverTimeMs: nowMs }, 403);
    }
    const res = await listChatMessagesInD1(env.DB, {
      familyId: auth.device.family_id,
      roomId,
      viewerAccountBlindId: accountBlindId,
      isAdmin: false,
      limit: Number.isFinite(limit) ? limit : 50,
    });
    if (!res.ok) {
      return agentJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return agentJson({
      serverTimeMs: nowMs,
      keyVersion: res.keyVersion,
      messages: res.messages,
    });
  }

  if (method === "POST" && path === "/api/v1/agent/chat/messages") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentChatMessageCreateSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_chat_message_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    // B-01: Reject far-future/past sentAtMs drift > ±60s to prevent 200-message history-eviction attack!
    if (
      validated.data.sentAtMs !== undefined &&
      Math.abs(nowMs - validated.data.sentAtMs) > CLOCK_SKEW_MAX_MS
    ) {
      return agentJson(
        { error: "invalid_timestamp_drift", serverTimeMs: nowMs },
        400,
      );
    }

    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.senderAccountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.isActive === false) {
      return agentJson({ error: "member_inactive", serverTimeMs: nowMs }, 403);
    }
    if (binding.role !== "admin" && binding.accessPolicy !== "authorized") {
      return agentJson({ error: "member_restricted", serverTimeMs: nowMs }, 403);
    }

    const effectiveSentAtMs = validated.data.sentAtMs ?? nowMs;
    const msgId = validated.data.msgId.trim().toLowerCase();
    const roomId = validated.data.roomId.trim().toLowerCase();
    const res = await insertChatMessageAndPrune(env.DB, {
      familyId: auth.device.family_id,
      roomId,
      msgId,
      senderAccountBlindId: validated.data.senderAccountBlindId,
      keyVersion: validated.data.keyVersion,
      msgKind: validated.data.msgKind,
      e2eeBodyBlob: validated.data.e2eeBodyBlob,
      sentAtMs: effectiveSentAtMs,
      nowMs,
    });
    if (!res.ok) {
      return agentJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    // B-03: Deliver CHAT_MESSAGE_CREATED ONLY to room member sockets!
    await broadcastDoEvent(env, {
      familyId: auth.device.family_id,
      audience: {
        kind: "accounts",
        accountBlindIds: res.memberAccountBlindIds,
      },
      frame: {
        type: "CHAT_MESSAGE_CREATED",
        roomId,
        message: {
          msgId,
          roomId,
          senderAccountBlindId: validated.data.senderAccountBlindId,
          keyVersion: validated.data.keyVersion,
          msgKind: validated.data.msgKind,
          e2eeBodyBlob: validated.data.e2eeBodyBlob,
          sentAtMs: effectiveSentAtMs,
        },
      },
    });
    return agentJson(
      { ok: true, msgId, sentAtMs: effectiveSentAtMs, serverTimeMs: nowMs },
      201,
    );
  }

  // 10. Single-use 5-min Plugin -> Web handoff token: `POST /api/v1/agent/web-handoff`
  if (method === "POST" && path === "/api/v1/agent/web-handoff") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentWebHandoffRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_handoff_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.accountBlindId,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.isActive === false) {
      return agentJson({ error: "member_inactive", serverTimeMs: nowMs }, 403);
    }
    if (binding.role !== "admin" && binding.accessPolicy !== "authorized") {
      return agentJson({ error: "member_restricted", serverTimeMs: nowMs }, 403);
    }

    const issued = await issueWebHandoffToken(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: auth.device.family_id,
      accountBlindId: validated.data.accountBlindId,
      nowMs,
    });
    return agentJson({ ...issued, serverTimeMs: nowMs });
  }

  // 11. Cooperative Slot Queue ("排麦 / 预约"): `GET|POST /api/v1/agent/slot-queue` (`B-35`)
  if (method === "GET" && path === "/api/v1/agent/slot-queue") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const boundAccounts = await getDeviceBoundAccounts(
      env.DB,
      auth.device.device_id,
      auth.device.bound_account_blind_id,
    );
    const requestedAcct =
      (url.searchParams.get("accountBlindId") ?? "").trim().toLowerCase() ||
      (boundAccounts[0] ?? "");
    if (!requestedAcct) {
      return agentJson(
        { error: "device_account_mismatch", serverTimeMs: nowMs },
        403,
      );
    }
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      requestedAcct,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.accessPolicy !== "authorized") {
      return agentJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }
    const stub = getFamilyHubStub(env, auth.device.family_id);
    const doResp = await stub.fetch(
      `https://do.internal/internal/slot-queue?viewerAccountBlindId=${encodeURIComponent(requestedAcct)}`,
      { method: "GET" },
    );
    return new Response(await doResp.text(), {
      status: doResp.status,
      headers: buildAgentHeaders(),
    });
  }

  if (method === "POST" && path === "/api/v1/agent/slot-queue") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = SlotQueueActionSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_slot_queue_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId &&
      validated.data.familyId.trim().toLowerCase() !==
        auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const boundAccounts = await getDeviceBoundAccounts(
      env.DB,
      auth.device.device_id,
      auth.device.bound_account_blind_id,
    );
    const actingAcct =
      validated.data.accountBlindId ?? (boundAccounts[0] ?? "");
    if (!actingAcct) {
      return agentJson(
        { error: "device_account_mismatch", serverTimeMs: nowMs },
        403,
      );
    }
    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      actingAcct,
      { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }
    if (binding.accessPolicy !== "authorized") {
      return agentJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }

    const stub = getFamilyHubStub(env, auth.device.family_id);
    const payload: InternalSlotQueueRequest = {
      familyId: auth.device.family_id,
      actorAccountBlindId: actingAcct,
      actorIsAdmin: binding.role === "admin",
      deviceId: auth.device.device_id,
      action: validated.data,
    };
    const doResp = await stub.fetch("https://do.internal/internal/slot-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return new Response(await doResp.text(), {
      status: doResp.status,
      headers: buildAgentHeaders(),
    });
  }

  // 12. Real-time Family Roster & Fair Violations (v0.5.0): `GET /api/v1/agent/roster`
  if (method === "GET" && path === "/api/v1/agent/roster") {
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    // P1-11 Fix: Enforce Device <-> Principal binding on `GET /api/v1/agent/roster`
    // so paused, expired, restricted, or unbound devices CANNOT read the live family roster!
    const hasV3 = auth.device.bound_account_blind_id !== undefined;
    const boundAccounts = hasV3
      ? await getDeviceBoundAccounts(
          env.DB,
          auth.device.device_id,
          auth.device.bound_account_blind_id,
        )
      : [];
    const queryAcct = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    const candidateAcct =
      (/^[0-9a-f]{64}$/.test(queryAcct) ? queryAcct : "") ||
      (boundAccounts[0] ?? "");
    if (hasV3 && !candidateAcct) {
      return agentJson(
        { error: "device_account_mismatch", serverTimeMs: nowMs },
        403,
      );
    }
    if (candidateAcct) {
      const binding = await checkDevicePrincipalBinding(
        env.DB,
        auth.device,
        candidateAcct,
        {
          allowLazyBind: false,
          allowUnmatchedFamilyAccount: false,
          nowMs,
        },
      );
      if (!binding.ok) {
        return agentJson(
          { error: binding.errorCode, serverTimeMs: nowMs },
          binding.status,
        );
      }
      if (binding.accessPolicy !== "authorized") {
        return agentJson(
          { error: "account_not_authorized", serverTimeMs: nowMs },
          403,
        );
      }
    }

    const stub = getFamilyHubStub(env, auth.device.family_id);
    const [membersPayload, doLiveResp, recentViolations, famRow] =
      await Promise.all([
        queryDashboardMembers(env.DB, auth.device.family_id, nowMs),
        stub.fetch("https://do.internal/internal/live-state", { method: "GET" }),
        listPolicyViolationAlerts(env.DB, {
          familyId: auth.device.family_id,
          limit: 30,
        }),
        env.DB.prepare(
          `SELECT policy_revision FROM families WHERE family_id = ?`,
        )
          .bind(auth.device.family_id)
          .first<{ policy_revision: number }>(),
      ]);

    const liveState = (
      doLiveResp.ok ? await doLiveResp.json() : null
    ) as DoLiveStateOverlay | null;
    const merged = mergeMembersWithLiveState(membersPayload, liveState, nowMs);
    const reconciliation = liveState?.reconciliation ?? [];
    const unmonitoredAnalysis =
      liveState?.unmonitoredAnalysis ??
      buildFallbackUnmonitoredAnalysis(merged.members, recentViolations, nowMs);

    const callerDev = merged.devices.find(
      (d) => d.deviceId === auth.device.device_id && d.status === "active",
    );
    const callerVer =
      liveState?.deviceIntegrityByDeviceId?.[auth.device.device_id]?.clientVersion ??
      callerDev?.clientVersion ??
      null;
    const callerIsPreV081 =
      callerVer !== null &&
      (() => {
        const cmp = compareSemver(callerVer, "0.8.1");
        return cmp !== null && cmp < 0;
      })();

    const rosterMembers: AgentRosterMember[] = merged.members.map((m) => ({
      accountBlindId: m.accountBlindId,
      role: m.role,
      accessPolicy: m.accessPolicy,
      status: m.status,
      e2eeProfileBlob: m.e2eeProfileBlob,
      pluginInstalled: m.pluginInstalled,
      activeStatus: m.activeStatus,
      lastSeenMs: m.lastSeenMs,
      integrityStatus: m.integrityStatus,
      clientVersion: m.clientVersion,
      ...(!callerIsPreV081
        ? {
            ...(m.activeDeviceCount !== undefined
              ? { activeDeviceCount: m.activeDeviceCount }
              : {}),
            ...(m.latestClientVersion !== undefined
              ? { latestClientVersion: m.latestClientVersion }
              : {}),
            ...(m.issueOnOtherDevice !== undefined
              ? { issueOnOtherDevice: m.issueOnOtherDevice }
              : {}),
          }
        : {}),
      todayUsage: m.todayUsage,
      liveWindowUsedPct: m.liveWindowUsedPct,
      ...(url.searchParams.get("windows") === "1" ? {
        usageWindows: (liveState?.liveLedger ?? []).filter(r => r.accountBlindId === m.accountBlindId &&
          (r.windowResetAtMs > nowMs || (r.windowResetAtMs === 0 && r.officialRemPpm === 1_000_000)) &&
          r.officialRemPpm != null && r.effectiveCeilingPpm != null)
          .slice(0, 64).map(r => ({bucketId: r.bucketId, windowResetAtMs: r.windowResetAtMs,
            usedPpm: r.usedEstimatedPpm, ceilingPpm: r.effectiveCeilingPpm!})),
      } : {}),
    }));

    const responseBody: AgentRosterResponse = {
      serverTimeMs: nowMs,
      familyId: auth.device.family_id,
      policyRevision: famRow?.policy_revision ?? 1,
      members: rosterMembers,
      reconciliation,
      unmonitoredAnalysis,
      recentViolations,
    };
    return agentJson(responseBody, 200);
  }

  // 13. Fair Policy Violation & Anti-Tamper Report (v0.5.0): `POST /api/v1/agent/violation`
  if (method === "POST" && path === "/api/v1/agent/violation") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentViolationReportRequestSchema.safeParse(
      parsedJson.data,
    );
    if (!validated.success) {
      return agentJson(
        { error: "invalid_violation_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    const binding = await checkDevicePrincipalBinding(
      env.DB,
      auth.device,
      validated.data.accountBlindId,
      { allowLazyBind: true, allowUnmatchedFamilyAccount: false, nowMs },
    );
    if (!binding.ok) {
      return agentJson(
        { error: binding.errorCode, serverTimeMs: nowMs },
        binding.status,
      );
    }

    const actualActorRole: "admin" | "member" = binding.role ?? "member";
    const alert = await recordPolicyViolationAlert(env.DB, {
      familyId: auth.device.family_id,
      accountBlindId: validated.data.accountBlindId,
      actorRole: actualActorRole,
      violationKind: validated.data.violationKind,
      bucketId: validated.data.bucketId ?? null,
      detailCode: validated.data.detailCode ?? null,
      occurredAtMs: nowMs,
    });

    // If this is an anti-tamper / integrity violation, reflect it on the reporting device immediately
    const mappedIntegrity: IntegrityStatus | null =
      validated.data.violationKind === "state_tamper_detected"
        ? "state_tampered"
        : validated.data.violationKind === "integrity_mismatch"
          ? "mismatch"
          : validated.data.violationKind === "hook_bypass_suspect"
            ? "hook_suspect"
            : null;
    if (mappedIntegrity) {
      await updateDeviceIntegrityTelemetry(env.DB, {
        familyId: auth.device.family_id,
        deviceId: auth.device.device_id,
        integrityStatus: mappedIntegrity,
        lastIntegrityAtMs: nowMs,
      });
      const stub = getFamilyHubStub(env, auth.device.family_id);
      await stub.fetch("https://do.internal/internal/record-device-integrity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: auth.device.family_id,
          deviceId: auth.device.device_id,
          accountBlindId: validated.data.accountBlindId,
          integrityStatus: mappedIntegrity,
        }),
      });
    }

    await broadcastDoEvent(env, {
      familyId: auth.device.family_id,
      reloadPolicy: true,
      audience: { kind: "all" },
      frame: {
        type: "VIOLATION_ALERT",
        alert,
      },
    });

    await dispatchWebhookWithContext(env, ctx, {
      eventType: validated.data.violationKind.startsWith("restricted_")
        ? "policy_violation"
        : "integrity_alert",
      severity: "critical",
      familyId: auth.device.family_id,
      bucketId: validated.data.bucketId ?? undefined,
      violationKind: validated.data.violationKind,
      actorRole: actualActorRole,
      detailCode: validated.data.detailCode ?? null,
      occurredAtMs: nowMs,
    });

    return agentJson(
      {
        ok: true,
        alertId: alert.alertId,
        actorRole: alert.actorRole,
        serverTimeMs: nowMs,
      },
      201,
    );
  }

  // 14. One-click cryptographic erasure: `DELETE /api/v1/agent/self-erase`
  if (method === "DELETE" && path === "/api/v1/agent/self-erase") {
    const bodyRead = await readBoundedBodyBytes(request, 1024);
    if (!bodyRead.ok || bodyRead.bytes.byteLength > 0) {
      return agentJson(
        { error: "unexpected_request_body", serverTimeMs: nowMs },
        400,
      );
    }

    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: new Uint8Array(0),
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }

    if (
      !(await checkAuthenticatedDeviceRateLimit(
        env,
        auth.device.device_id,
        nowMs,
      ))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }

    const stub = getFamilyHubStub(env, auth.device.family_id);
    const erasePayload: InternalEraseDeviceRequest = {
      familyId: auth.device.family_id,
      deviceId: auth.device.device_id,
      nonce: auth.nonce,
    };
    const doEraseResp = await stub.fetch(
      "https://do.internal/internal/erase-device",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(erasePayload),
      },
    );

    if (!doEraseResp.ok) {
      const errBody = await doEraseResp.text();
      return new Response(errBody, {
        status: doEraseResp.status,
        headers: buildAgentHeaders(),
      });
    }

    const d1Res = await eraseDeviceFromD1(
      env.DB,
      auth.device.family_id,
      auth.device.device_id,
      nowMs,
    );

    return agentJson(
      {
        erased: true,
        deviceId: auth.device.device_id,
        deletedD1Events: d1Res.deletedEvents,
        serverTimeMs: nowMs,
      },
      200,
    );
  }

  // 15. Durable Cross-Transport Remote Refresh Job Claim (Section 6 #6):
  //     `POST /api/v1/agent/refresh-jobs/claim`
  if (method === "POST" && path === "/api/v1/agent/refresh-jobs/claim") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(env, auth.device.device_id, nowMs))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentRefreshJobClaimRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_refresh_claim_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    if (validated.data.activeAccountBlindId) {
      const binding = await checkDevicePrincipalBinding(
        env.DB,
        auth.device,
        validated.data.activeAccountBlindId,
        { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
      );
      if (!binding.ok || binding.accessPolicy !== "authorized") {
        await failOpenRefreshJobsForDevice(env.DB, {
          familyId: auth.device.family_id,
          deviceId: auth.device.device_id,
          failureReason: "account_switched",
          nowMs,
        });
        return agentJson({
          ok: true,
          job: null,
          reason: "account_switched",
          serverTimeMs: nowMs,
        });
      }
    }

    const claimed = await claimDeviceRefreshJob(env.DB, {
      familyId: auth.device.family_id,
      deviceId: auth.device.device_id,
      jobId: validated.data.jobId,
      nowMs,
    });
    return agentJson({
      ok: true,
      job: claimed
        ? {
            jobId: claimed.jobId,
            claimId: claimed.claimId!,
            requestedAtMs: claimed.requestedAtMs,
            claimedAtMs: claimed.claimedAtMs!,
            leaseExpiresAtMs: claimed.leaseExpiresAtMs!,
            expiresAtMs: claimed.expiresAtMs,
            targetBucketId: claimed.targetBucketId,
          }
        : null,
      serverTimeMs: nowMs,
    });
  }

  // 16. Durable Cross-Transport Remote Refresh Job Finish (Section 6 #6):
  //     `POST /api/v1/agent/refresh-jobs/finish`
  if (method === "POST" && path === "/api/v1/agent/refresh-jobs/finish") {
    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return agentJson({ error: "payload_too_large", serverTimeMs: nowMs }, 413);
    }
    const auth = await verifyAgentEd25519Request({
      request,
      rawBodyBytes: bodyRead.bytes,
      nowMs,
      lookupDevice: (devId) => lookupEnrolledDevice(env.DB, devId),
    });
    if (!auth.ok) {
      return agentJson(
        { error: auth.errorCode, serverTimeMs: auth.serverTimeMs },
        auth.status,
      );
    }
    if (
      !(await checkAuthenticatedDeviceRateLimit(env, auth.device.device_id, nowMs))
    ) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentRefreshJobFinishRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson(
        { error: "invalid_refresh_finish_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const nonceErr = await enforceAgentNonce(
      env,
      auth.device.family_id,
      auth.device.device_id,
      auth.nonce,
    );
    if (nonceErr) return nonceErr;

    let effOutcome = validated.data.outcome;
    let effFailureReason = validated.data.failureReason ?? null;
    if (effOutcome === "completed" && validated.data.activeAccountBlindId) {
      const binding = await checkDevicePrincipalBinding(
        env.DB,
        auth.device,
        validated.data.activeAccountBlindId,
        { allowLazyBind: false, allowUnmatchedFamilyAccount: false, nowMs },
      );
      if (!binding.ok || binding.accessPolicy !== "authorized") {
        effOutcome = "failed";
        effFailureReason = "account_switched";
      }
    }

    const finished = await finishDeviceRefreshJob(env.DB, {
      familyId: auth.device.family_id,
      deviceId: auth.device.device_id,
      jobId: validated.data.jobId,
      claimId: validated.data.claimId,
      outcome: effOutcome,
      sampleObservedAtMs: validated.data.sampleObservedAtMs ?? null,
      syncedAtMs: validated.data.syncedAtMs ?? nowMs,
      failureReason: effFailureReason,
      nowMs,
    });
    return agentJson(
      {
        ok: finished.accepted,
        status: finished.status,
        accepted: finished.accepted,
        ...(finished.reason ? { reason: finished.reason } : {}),
        serverTimeMs: nowMs,
      },
      finished.accepted ? 200 : 409,
    );
  }

  return agentJson({ error: "not_found" }, 404);
}

// ============================================================================
// Subdomain 2: `DASHBOARD_HOST` Handler (Zero-Trust + Strict CSP + RL_DASHBOARD)
// ============================================================================

const DASHBOARD_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b1220"/><circle cx="32" cy="32" r="20" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="96 32"/><circle cx="32" cy="32" r="11" fill="none" stroke="#34d399" stroke-width="5" stroke-dasharray="52 18"/></svg>`;

const VERSIONED_CSS_RE = /^\/app\.[0-9a-f]{8,32}\.css$/i;
const VERSIONED_JS_RE = /^\/app\.[0-9a-f]{8,32}\.js$/i;

async function handleDashboardHost(
  request: Request,
  url: URL,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  const nowMs = getNowMs(env);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const effectiveDashboardHost =
    (env.DASHBOARD_HOST ?? "").trim().toLowerCase() ||
    extractNormalizedHostname(request);

  // Never serve agent endpoints on DASHBOARD_HOST
  if (
    path.startsWith("/api/v1/agent/") ||
    path.startsWith("/api/v1/sync/")
  ) {
    return dashboardJson({ error: "not_found" }, 404);
  }

  // B-04: Enforce `RL_DASHBOARD` (with safe fallback bucket) across ALL dashboard routes!
  const isVersionedCss = method === "GET" && VERSIONED_CSS_RE.test(path);
  const isVersionedJs = method === "GET" && VERSIONED_JS_RE.test(path);
  const isStaticShellRoute =
    method === "GET" &&
    (path === "/" ||
      path === "/index.html" ||
      path === "/app.css" ||
      path === "/tide-motion.js" ||
      path === "/app.js" ||
      path === "/favicon.ico" ||
      isVersionedCss ||
      isVersionedJs);

  const dashAllowed = await checkEphemeralIpRateLimit(
    env.RL_DASHBOARD,
    request,
    env,
    isStaticShellRoute ? "dash-shell" : "dash-api",
    isStaticShellRoute ? 240 : 120,
    nowMs,
  );
  if (!dashAllowed) {
    return dashboardJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
  }

  const cfAccessRequired = isCloudflareAccessEdgeRequired(env);

  if (isStaticShellRoute) {
    const hasAuthHeader =
      Boolean(request.headers.get("Cf-Access-Jwt-Assertion")?.trim()) ||
      Boolean(request.headers.get("X-Agy-Admin-Token")?.trim());
    // P1-11 Fix: Enforce CF Access Edge unconditionally on static shell routes when required!
    if (cfAccessRequired || hasAuthHeader) {
      const shellAuth = await authenticateDashboardAccessRequest(request, env);
      if (!shellAuth.ok) {
        return dashboardJson(
          { error: shellAuth.errorCode, serverTimeMs: nowMs },
          shellAuth.status,
        );
      }
    }

    if (path === "/" || path === "/index.html") {
      // Keep `/` strictly `Cache-Control: no-store`
      return new Response(DASHBOARD_HTML, {
        status: 200,
        headers: buildDashboardSecurityHeaders("text/html; charset=utf-8"),
      });
    }
    if (path === "/app.css" || isVersionedCss) {
      return await serveStaticAssetWithEtag(request, {
        assetKey: "app.css",
        body: DASHBOARD_CSS,
        contentType: "text/css; charset=utf-8",
        immutable: isVersionedCss,
      });
    }
    if (path === "/tide-motion.js") {
      return await serveStaticAssetWithEtag(request, {
        assetKey: "tide-motion.js",
        body: motionModule,
        contentType: "application/javascript; charset=utf-8",
      });
    }
    if (path === "/app.js" || isVersionedJs) {
      return await serveStaticAssetWithEtag(request, {
        assetKey: "app.js",
        body: DASHBOARD_JS,
        contentType: "application/javascript; charset=utf-8",
        immutable: isVersionedJs,
      });
    }
    return await serveStaticAssetWithEtag(request, {
      assetKey: "favicon.ico",
      body: DASHBOARD_FAVICON_SVG,
      contentType: "image/svg+xml; charset=utf-8",
    });
  }

  // Public zero-PII family identifier endpoint so browsers can derive PBKDF2 Dual-Key proofs locally.
  // P0-2 Fix: NEVER return `wrappedDataKeyBlob` here (closed unauthenticated offline cracking oracle!).
  // P1-11 Fix: Enforce CF Access Edge unconditionally when `REQUIRE_CLOUDFLARE_ACCESS_EDGE === "true"`.
  if (method === "GET" && path === "/api/v1/dashboard/family-info") {
    if (cfAccessRequired) {
      const edgeAuth = await authenticateDashboardAccessRequest(request, env);
      if (!edgeAuth.ok) {
        return dashboardJson(
          { error: edgeAuth.errorCode, serverTimeMs: nowMs },
          edgeAuth.status,
        );
      }
    }
    // Do not disclose a directory of IDs or silently select a different family.
    const candidates = await env.DB.prepare(`SELECT family_id FROM families LIMIT 2`)
      .all<{family_id:string}>();
    const singleOriginMode = isSingleOriginMode(env);
    if (candidates.results.length > 1) {
      return dashboardJson({needsBootstrap:false, familyId:null, requiresFamilyId:true,
        singleOriginMode,
        realtimeAvailable:env.REALTIME_DISABLED !== "true",serverTimeMs:nowMs});
    }
    const fam = candidates.results[0];
    if (!fam) {
      return dashboardJson({
        needsBootstrap: true,
        familyId: null,
        singleOriginMode,
        v2KeysConfigured: false,
        keyVersion: 0,
        serverTimeMs: nowMs,
      });
    }
    const v2Keys = await getFamilyV2Keys(env.DB, fam.family_id);
    return dashboardJson({
      needsBootstrap: false,
      familyId: fam.family_id,
      singleOriginMode,
      realtimeAvailable:env.REALTIME_DISABLED !== "true",
      v2KeysConfigured: Boolean(v2Keys),
      keyVersion: v2Keys?.key_version ?? 0,
      serverTimeMs: nowMs,
    });
  }

  // A view code authorizes this projection only, never a dashboard session.
  if (method === "GET" && path === "/api/v1/dashboard/usage-preview") {
    const familyId = request.headers.get("X-Agy-View-Family") ?? "";
    const code = request.headers.get("X-Agy-View-Code") ?? "";
    const denied = () => dashboardJson({error:"family_view_denied",serverTimeMs:nowMs},403);
    if (!UuidLikeSchema.safeParse(familyId).success || !/^fcv1-[a-f0-9-]{36}$/.test(code)) return denied();
    if (cfAccessRequired && !(await authenticateDashboardAccessRequest(request,env)).ok) return denied();
    const family = await env.DB.prepare("SELECT family_id FROM families WHERE family_id=?").bind(familyId).first();
    if (!family) return denied();
    const digest = await viewDigest(env,familyId,code);
    const check = () => getFamilyHubStub(env,familyId).fetch("https://do.internal/internal/view-access", {
      method:"POST",body:JSON.stringify({action:"check",digest}),
    });
    if (!(await check()).ok) return denied();
    const preview = await usagePreview(env,familyId,nowMs);
    return (await check()).ok ? preview : denied();
  }

  // Dashboard live WebSocket (`GET /api/v1/dashboard/ws`) with P0-3 CSWSH Origin guard + B-07 subprotocol echo
  if (method === "GET" && path === "/api/v1/dashboard/ws") {
    const wsOriginErr = validateDashboardWsOrigin(
      request,
      effectiveDashboardHost,
      url,
      env,
    );
    if (wsOriginErr) {
      return dashboardJson({ error: wsOriginErr, serverTimeMs: nowMs }, 403);
    }
    const upgrade = request.headers.get("Upgrade")?.toLowerCase();
    if (upgrade !== "websocket") {
      return dashboardJson(
        { error: "websocket_upgrade_required", serverTimeMs: nowMs },
        426,
      );
    }
    const syntheticHeaders = new Headers(request.headers);
    const protoRaw = request.headers.get("Sec-WebSocket-Protocol") ?? "";
    const protoTokens = protoRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const requestedDashSubprotocol = protoTokens.includes("agy-fc-dash-v2")
      ? "agy-fc-dash-v2"
      : "";

    for (const part of protoTokens) {
      if (part.startsWith("proof.")) {
        const bytes = base64OrUrlToBytes(part.slice(6));
        if (bytes) {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
              k?: string;
              v?: string;
              s?: string;
              f?: string;
            };
            if (parsed.k === "family" && parsed.v) {
              syntheticHeaders.set("X-Agy-Family-Proof", parsed.v);
            } else if (parsed.k === "owner" && parsed.v) {
              syntheticHeaders.set("X-Agy-Owner-Proof", parsed.v);
            } else if (parsed.k === "admin" && parsed.v) {
              syntheticHeaders.set("X-Agy-Admin-Token", parsed.v);
              if (parsed.f) {
                syntheticHeaders.set("X-Agy-Family-Id", parsed.f);
              }
            }
            if (parsed.s) {
              syntheticHeaders.set("X-Agy-Member-Session", parsed.s);
            }
          } catch {
            // Ignore malformed subprotocol token
          }
        }
      }
    }
    const wsAuth = await authenticateDashboardAccessRequest(
      new Request(request.url, { headers: syntheticHeaders }),
      env,
    );
    if (!wsAuth.ok || wsAuth.principal.kind !== "member") {
      return dashboardJson({ error: "unauthorized", serverTimeMs: nowMs }, 401);
    }
    const jwtPayload = syntheticHeaders.get("Cf-Access-Jwt-Assertion")?.split(".")[1];
    const claims = jwtPayload ? JSON.parse(new TextDecoder().decode(base64OrUrlToBytes(jwtPayload)!)) : null;
    const validUntilMs = Math.min(wsAuth.principal.validUntilMs ?? Infinity, claims?.exp ? claims.exp * 1000 : Infinity, nowMs + 3_600_000);
    const effectivePolicy =
      wsAuth.principal.role === "admin"
        ? "authorized"
        : wsAuth.principal.accessPolicy === "authorized"
          ? "authorized"
          : "restricted";
    const stub = getFamilyHubStub(env, wsAuth.principal.familyId);
    return await stub.fetch("https://do.internal/internal/dashboard-ws", {
      method: "GET",
      headers: {
        Upgrade: "websocket",
        "X-Internal-Family-Id": wsAuth.principal.familyId,
        "X-Internal-Viewer-Role": wsAuth.principal.role,
        "X-Internal-Valid-Until": String(validUntilMs),
        "X-Internal-Account-Blind-Id": wsAuth.principal.accountBlindId || "",
        "X-Internal-Access-Policy": effectivePolicy,
        ...(requestedDashSubprotocol
          ? { "X-Internal-Ws-Subprotocol": requestedDashSubprotocol }
          : {}),
      },
    });
  }

  // Enforce Multi-Mode Zero-Trust Auth on ALL Dashboard API routes
  const accessAuth = await authenticateDashboardAccessRequest(request, env);
  if (!accessAuth.ok) {
    return dashboardJson(
      { error: accessAuth.errorCode, serverTimeMs: nowMs },
      accessAuth.status,
    );
  }

  // Mutation CSRF & size guard for POST/PUT/PATCH/DELETE `/api/v1/dashboard/*`
  let parsedMutationData: unknown = null;
  if (method !== "GET" && method !== "HEAD") {
    const csrfErr = validateDashboardMutationGuard(
      request,
      effectiveDashboardHost,
      url,
      env,
    );
    if (csrfErr) {
      return dashboardJson({ error: csrfErr, serverTimeMs: nowMs }, 403);
    }

    const bodyRead = await readBoundedBodyBytes(request, MAX_AGENT_BODY_BYTES);
    if (!bodyRead.ok) {
      return dashboardJson(
        { error: "payload_too_large", serverTimeMs: nowMs },
        413,
      );
    }
    try {
      const rawText =
        bodyRead.bytes.byteLength === 0
          ? "{}"
          : new TextDecoder("utf-8", { fatal: true }).decode(bodyRead.bytes);
      parsedMutationData = JSON.parse(rawText);
    } catch {
      return dashboardJson(
        { error: "malformed_json", serverTimeMs: nowMs },
        400,
      );
    }
    const allowsWebLoginEmail =
      path === "/api/v1/dashboard/members" ||
      /^\/api\/v1\/dashboard\/members\/[0-9a-f]{64}$/i.test(path);
    if (!allowsWebLoginEmail) {
      const forbiddenHit = findForbiddenWireKey(parsedMutationData);
      if (forbiddenHit !== null) {
        return dashboardJson(
          { error: "forbidden_privacy_field_rejected", serverTimeMs: nowMs },
          400,
        );
      }
    }
  }

  // Initial First-Run Admin Bootstrap (`families` is empty)
  if (method === "POST" && path === "/api/v1/dashboard/bootstrap") {
    if (accessAuth.principal.kind !== "bootstrap_needed") {
      return dashboardJson(
        { error: "already_bootstrapped", serverTimeMs: nowMs },
        409,
      );
    }
    const parsed = DashboardBootstrapRequestSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_bootstrap_payload", serverTimeMs: nowMs },
        400,
      );
    }

    const {
      adminAccountBlindId,
      adminAccessPolicy,
      privacyMode,
      e2eeProfileBlob,
    } = parsed.data;
    const familyId = parsed.data.familyId.trim().toLowerCase();
    const initialAlloc = adminAccessPolicy === "authorized" ? DEFAULT_ALLOCATED_PPM : 0;
    const initialBurst = adminAccessPolicy === "authorized" ? DEFAULT_BURST_MAX_PPM : 0;
    const initialFreeze =
      adminAccessPolicy === "authorized" ? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM : 1_000_000;
    const initialTailBurst =
      adminAccessPolicy === "authorized" ? DEFAULT_TAIL_BURST_MAX_PPM : 0;
    const initialTailFloor =
      adminAccessPolicy === "authorized" ? DEFAULT_TAIL_POOL_FLOOR_PPM : 1_000_000;

    // P1-13 Fix: Atomic singleton family guard (`WHERE NOT EXISTS` + 0006 `idx_families_singleton`)
    // prevents concurrent bootstrap race from creating orphaned duplicate families!
    let insertedFamily = false;
    try {
      const famRes = await env.DB.prepare(
        `INSERT INTO families (
           family_id, privacy_mode, policy_revision, created_at_ms,
           owner_account_blind_id, singleton_key
         ) SELECT ?, ?, 1, ?, ?, 1
         WHERE NOT EXISTS (SELECT 1 FROM families)`,
      )
        .bind(familyId, privacyMode, nowMs, adminAccountBlindId)
        .run();
      insertedFamily = (famRes.meta?.changes ?? 0) === 1;
    } catch (err) {
      if (isMissingSchemaError(err)) {
        try {
          const famRes = await env.DB.prepare(
            `INSERT INTO families (
               family_id, privacy_mode, policy_revision, created_at_ms, owner_account_blind_id
             ) SELECT ?, ?, 1, ?, ?
             WHERE NOT EXISTS (SELECT 1 FROM families)`,
          )
            .bind(familyId, privacyMode, nowMs, adminAccountBlindId)
            .run();
          insertedFamily = (famRes.meta?.changes ?? 0) === 1;
        } catch (v3Err) {
          if (!isMissingSchemaError(v3Err)) throw v3Err;
          const famRes = await env.DB.prepare(
            `INSERT INTO families (family_id, privacy_mode, policy_revision, created_at_ms)
             SELECT ?, ?, 1, ?
             WHERE NOT EXISTS (SELECT 1 FROM families)`,
          )
            .bind(familyId, privacyMode, nowMs)
            .run();
          insertedFamily = (famRes.meta?.changes ?? 0) === 1;
        }
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        if (/UNIQUE|constraint/i.test(msg)) {
          insertedFamily = false;
        } else {
          throw err;
        }
      }
    }

    if (!insertedFamily) {
      return dashboardJson(
        { error: "already_bootstrapped", serverTimeMs: nowMs },
        409,
      );
    }

    await env.DB.prepare(
      `INSERT INTO family_accounts (
         account_blind_id, family_id, role, access_policy,
         access_login_hash, e2ee_profile_blob, updated_at_ms
       ) VALUES (?, ?, 'admin', ?, ?, ?, ?)`,
    )
      .bind(
        adminAccountBlindId,
        familyId,
        adminAccessPolicy,
        accessAuth.principal.loginHashHex,
        e2eeProfileBlob ?? null,
        nowMs,
      )
      .run();

    try {
      await env.DB.batch(
        CANONICAL_QUOTA_BUCKETS.map((bucketId) =>
          env.DB.prepare(
            `INSERT INTO member_quota_policies (
               family_id, account_blind_id, bucket_id, allocated_ppm,
               burst_max_ppm, elastic_freeze_floor_ppm,
               tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes,
               hard_block_enabled, updated_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          ).bind(
            familyId,
            adminAccountBlindId,
            bucketId,
            initialAlloc,
            initialBurst,
            initialFreeze,
            initialTailBurst,
            initialTailFloor,
            defaultTailWindowMinutes(bucketId),
            nowMs,
          ),
        ),
      );
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      await env.DB.batch(
        CANONICAL_QUOTA_BUCKETS.map((bucketId) =>
          env.DB.prepare(
            `INSERT INTO member_quota_policies (
               family_id, account_blind_id, bucket_id, allocated_ppm,
               burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
          ).bind(
            familyId,
            adminAccountBlindId,
            bucketId,
            initialAlloc,
            initialBurst,
            initialFreeze,
            nowMs,
          ),
        ),
      );
    }

    return dashboardJson(
      {
        bootstrapped: true,
        familyId,
        adminAccountBlindId,
        adminAccessPolicy,
        serverTimeMs: nowMs,
      },
      201,
    );
  }

  // Site-Operator Multi-Family Directory & Creation (`DASHBOARD_ADMIN_TOKEN` ONLY —
  // strictly forbidden for per-family `owner_key`, `family_key`, and CF Access users!)
  if (path === "/api/v1/dashboard/admin/families") {
    if (accessAuth.authMode !== "admin_token") {
      return dashboardJson(
        { error: "admin_token_required", serverTimeMs: nowMs },
        403,
      );
    }

    if (method === "GET") {
      const famRows = await env.DB.prepare(
        `SELECT f.family_id, f.privacy_mode, f.policy_revision, f.created_at_ms,
                (SELECT COUNT(*) FROM family_accounts a WHERE a.family_id = f.family_id) AS member_count,
                (SELECT COUNT(*) FROM devices d WHERE d.family_id = f.family_id AND d.status = 'active') AS active_device_count,
                (SELECT key_version FROM family_v2_keys k WHERE k.family_id = f.family_id LIMIT 1) AS key_version
         FROM families f
         ORDER BY f.created_at_ms ASC`,
      ).all<{
        family_id: string;
        privacy_mode: string;
        policy_revision: number;
        created_at_ms: number;
        member_count: number;
        active_device_count: number;
        key_version: number | null;
      }>();

      return dashboardJson({
        families: (famRows.results ?? []).map((r) => ({
          familyId: r.family_id,
          privacyMode: r.privacy_mode,
          policyRevision: Number(r.policy_revision ?? 1),
          createdAtMs: Number(r.created_at_ms ?? 0),
          memberCount: Number(r.member_count ?? 0),
          activeDeviceCount: Number(r.active_device_count ?? 0),
          v2KeysConfigured: r.key_version !== null && r.key_version !== undefined,
          keyVersion: Number(r.key_version ?? 0),
        })),
        serverTimeMs: nowMs,
      });
    }

    if (method === "POST") {
      const parsed = DashboardBootstrapRequestSchema.safeParse(parsedMutationData);
      if (!parsed.success) {
        return dashboardJson(
          { error: "invalid_bootstrap_payload", serverTimeMs: nowMs },
          400,
        );
      }

      const {
        adminAccountBlindId,
        adminAccessPolicy,
        privacyMode,
        e2eeProfileBlob,
      } = parsed.data;
      const familyId = parsed.data.familyId.trim().toLowerCase();
      const initialAlloc = adminAccessPolicy === "authorized" ? DEFAULT_ALLOCATED_PPM : 0;
      const initialBurst = adminAccessPolicy === "authorized" ? DEFAULT_BURST_MAX_PPM : 0;
      const initialFreeze =
        adminAccessPolicy === "authorized" ? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM : 1_000_000;
      const initialTailBurst =
        adminAccessPolicy === "authorized" ? DEFAULT_TAIL_BURST_MAX_PPM : 0;
      const initialTailFloor =
        adminAccessPolicy === "authorized" ? DEFAULT_TAIL_POOL_FLOOR_PPM : 1_000_000;

      const existing = await env.DB.prepare(
        `SELECT family_id FROM families WHERE family_id = ? LIMIT 1`,
      )
        .bind(familyId)
        .first<{ family_id: string }>();
      if (existing) {
        return dashboardJson(
          { error: "family_already_exists", serverTimeMs: nowMs },
          409,
        );
      }

      // Secondary families pass `singleton_key = NULL` (allowed alongside bootstrap's `singleton_key = 1`
      // after migration 0010_multi_family.sql).
      try {
        await env.DB.prepare(
          `INSERT INTO families (
             family_id, privacy_mode, policy_revision, created_at_ms,
             owner_account_blind_id, singleton_key
           ) VALUES (?, ?, 1, ?, ?, NULL)`,
        )
          .bind(familyId, privacyMode, nowMs, adminAccountBlindId)
          .run();
      } catch (err) {
        if (isMissingSchemaError(err)) {
          await env.DB.prepare(
            `INSERT INTO families (
               family_id, privacy_mode, policy_revision, created_at_ms, owner_account_blind_id
             ) VALUES (?, ?, 1, ?, ?)`,
          )
            .bind(familyId, privacyMode, nowMs, adminAccountBlindId)
            .run();
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          if (/UNIQUE|constraint/i.test(msg)) {
            return dashboardJson(
              { error: "family_already_exists", serverTimeMs: nowMs },
              409,
            );
          }
          throw err;
        }
      }

      // Leave `access_login_hash = NULL` on multi-family site-admin creation so global UNIQUE never collides;
      // site admin authenticates via `DASHBOARD_ADMIN_TOKEN` + `X-Agy-Family-Id`, and family owner configures dual keys.
      await env.DB.prepare(
        `INSERT INTO family_accounts (
           account_blind_id, family_id, role, access_policy,
           access_login_hash, e2ee_profile_blob, updated_at_ms
         ) VALUES (?, ?, 'admin', ?, NULL, ?, ?)`,
      )
        .bind(
          adminAccountBlindId,
          familyId,
          adminAccessPolicy,
          e2eeProfileBlob ?? null,
          nowMs,
        )
        .run();

      try {
        await env.DB.batch(
          CANONICAL_QUOTA_BUCKETS.map((bucketId) =>
            env.DB.prepare(
              `INSERT INTO member_quota_policies (
                 family_id, account_blind_id, bucket_id, allocated_ppm,
                 burst_max_ppm, elastic_freeze_floor_ppm,
                 tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes,
                 hard_block_enabled, updated_at_ms
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
            ).bind(
              familyId,
              adminAccountBlindId,
              bucketId,
              initialAlloc,
              initialBurst,
              initialFreeze,
              initialTailBurst,
              initialTailFloor,
              defaultTailWindowMinutes(bucketId),
              nowMs,
            ),
          ),
        );
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        await env.DB.batch(
          CANONICAL_QUOTA_BUCKETS.map((bucketId) =>
            env.DB.prepare(
              `INSERT INTO member_quota_policies (
                 family_id, account_blind_id, bucket_id, allocated_ppm,
                 burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
               ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
            ).bind(
              familyId,
              adminAccountBlindId,
              bucketId,
              initialAlloc,
              initialBurst,
              initialFreeze,
              nowMs,
            ),
          ),
        );
      }

      return dashboardJson(
        {
          created: true,
          familyId,
          adminAccountBlindId,
          adminAccessPolicy,
          serverTimeMs: nowMs,
        },
        201,
      );
    }

    return dashboardJson({ error: "method_not_allowed", serverTimeMs: nowMs }, 405);
  }

  if (accessAuth.principal.kind === "bootstrap_needed") {
    if (method === "GET" && path === "/api/v1/dashboard/summary") {
      return dashboardJson({
        needsBootstrap: true,
        serverTimeMs: nowMs,
      });
    }
    return dashboardJson(
      { error: "bootstrap_required", needsBootstrap: true, serverTimeMs: nowMs },
      409,
    );
  }

  const member: AuthenticatedDashboardMember = accessAuth.principal;

  if (method === "GET" && path === "/api/v1/dashboard/admin-guide") {
    if (member.role !== "admin") return dashboardJson({ error: "admin_required" }, 403);
    const lang = url.searchParams.get("lang");
    if (lang !== "zh-CN" && lang !== "en") return dashboardJson({ error: "invalid_language" }, 400);
    const filename = "admin-" + lang + ".pdf";
    const file = await env.ADMIN_GUIDES?.get(filename);
    if (!file) return dashboardJson({ error: "guide_unavailable" }, 404);
    const headers = buildDashboardSecurityHeaders("application/pdf", {
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "private, no-store",
    });
    return new Response(file.body, { headers });
  }

  if (method === "POST" && path === "/api/v1/dashboard/view-access") {
    if (member.role !== "admin") return dashboardJson({error:"admin_required"},403);
    const action = (parsedMutationData as {action?:string}|null)?.action;
    if (action !== "issue" && action !== "revoke") return dashboardJson({error:"invalid_action"},400);
    const code = action === "issue" ? `fcv1-${crypto.randomUUID()}` : null;
    const digest = code ? await viewDigest(env,member.familyId,code) : null;
    const expiresAtMs = nowMs + 15 * 60_000;
    const result = await getFamilyHubStub(env,member.familyId).fetch("https://do.internal/internal/view-access",{
      method:"POST",body:JSON.stringify({action,digest,expiresAtMs}),
    });
    if (!result.ok) return dashboardJson({error:"view_access_failed"},503);
    return dashboardJson({familyId:member.familyId,code,expiresAtMs:code ? expiresAtMs : null});
  }

  // 1. `GET /api/v1/dashboard/summary` (Post-auth: includes `wrappedDataKeyBlob`, `keyEpochs`, `minClientVersion`, `forensicsSummary`)
  if (method === "GET" && path === "/api/v1/dashboard/summary") {
    const stub = getFamilyHubStub(env, member.familyId);
    const [d1Summary, doLiveResp, v2Keys, keyEpochs, minClientVersion, forensicsSummary] =
      await Promise.all([
        queryDashboardSummary(env.DB, member.familyId, nowMs),
        stub.fetch("https://do.internal/internal/live-state", { method: "GET" }),
        getFamilyV2Keys(env.DB, member.familyId),
        listFamilyKeyEpochs(env.DB, member.familyId),
        getFamilyMinClientVersion(env.DB, member.familyId),
        queryForensicsSummary(env.DB, member.familyId, nowMs),
      ]);
    const liveStateRaw = (
      doLiveResp.ok ? await doLiveResp.json() : null
    ) as Record<string, unknown> | null;

    const unmonitoredAnalysis =
      (liveStateRaw?.unmonitoredAnalysis as UnmonitoredUsageAnalysis | undefined) ??
      null;

    if (member.role !== "admin") {
      const sanitizedLiveLedger = Array.isArray(liveStateRaw?.liveLedger)
        ? (liveStateRaw!.liveLedger as Array<Record<string, unknown>>).map(
            (r) => ({
              accountBlindId: r.accountBlindId,
              bucketId: r.bucketId,
              windowResetAtMs: r.windowResetAtMs,
              usedEstimatedPpm: r.usedEstimatedPpm,
              effectiveCeilingPpm: r.effectiveCeilingPpm,
              officialRemPpm: r.officialRemPpm,
              ...(r.untouched ? { untouched: true } : {}),
            }),
          )
        : [];
      return dashboardJson({
        needsBootstrap: false,
        serverTimeMs: nowMs,
        viewer: {
          accountBlindId: member.accountBlindId,
          role: member.role,
        },
        viewerAccessPolicy: member.accessPolicy,
        family: d1Summary.family,
        v2KeysConfigured: Boolean(v2Keys),
        keyVersion: v2Keys?.key_version ?? 0,
        wrappedDataKeyBlob: v2Keys?.wrapped_data_key_blob ?? null,
        keyEpochs,
        minClientVersion,
        forensicsSummary,
        todayKey: d1Summary.todayKey,
        todayTotals: d1Summary.todayTotals,
        calibrations: d1Summary.calibrations,
        pendingGrants:
          member.accessPolicy === "authorized" ? d1Summary.pendingGrants : [],
        unmonitoredAnalysis,
        recentViolations: d1Summary.recentViolations,
        liveState: liveStateRaw
          ? {
              serverTimeMs: liveStateRaw.serverTimeMs,
              liveLedger: sanitizedLiveLedger,
              activeLeases: liveStateRaw.activeLeases ?? [],
              reconciliation: liveStateRaw.reconciliation ?? [],
              unmonitoredAnalysis,
              slotQueue:
                member.accessPolicy === "authorized"
                  ? (liveStateRaw.slotQueue ?? [])
                  : [],
              installedMemberBlindIds:
                liveStateRaw.installedMemberBlindIds ?? [],
            }
          : null,
      });
    }

    return dashboardJson({
      needsBootstrap: false,
      serverTimeMs: nowMs,
      authScope: member.authScope,
      viewer: {
        accountBlindId: member.accountBlindId,
        role: member.role,
      },
      viewerAccessPolicy: member.accessPolicy,
      v2KeysConfigured: Boolean(v2Keys),
      keyVersion: v2Keys?.key_version ?? 0,
      wrappedDataKeyBlob: v2Keys?.wrapped_data_key_blob ?? null,
      keyEpochs,
      minClientVersion,
      forensicsSummary,
      wrappedFamilyKeyForOwnerBlob:
        member.authScope === "owner_key"
          ? (v2Keys?.wrapped_family_key_for_owner_blob ?? null)
          : undefined,
      ...d1Summary,
      unmonitoredAnalysis,
      liveState: liveStateRaw,
    });
  }

  // 1b. Authenticated Family Keys Endpoint (`P0-2`): `GET /api/v1/dashboard/family-keys`
  if (method === "GET" && path === "/api/v1/dashboard/family-keys") {
    const [v2Keys, keyEpochs] = await Promise.all([
      getFamilyV2Keys(env.DB, member.familyId),
      listFamilyKeyEpochs(env.DB, member.familyId),
    ]);
    return dashboardJson({
      familyId: member.familyId,
      v2KeysConfigured: Boolean(v2Keys),
      keyVersion: v2Keys?.key_version ?? 0,
      wrappedDataKeyBlob: v2Keys?.wrapped_data_key_blob ?? null,
      keyEpochs,
      adminPublicKeySpkiB64: v2Keys?.admin_public_key_spki_b64 ?? null,
      ...(member.role === "admin" || member.authScope === "owner_key"
        ? {
            wrappedFamilyKeyForOwnerBlob:
              v2Keys?.wrapped_family_key_for_owner_blob ?? null,
            wrappedAdminPrivateKeyBlob:
              v2Keys?.wrapped_admin_private_key_blob ?? null,
          }
        : {}),
      serverTimeMs: nowMs,
    });
  }

  // 2. `GET /api/v1/dashboard/trends` (Owner / Admin ONLY)
  if (method === "GET" && path === "/api/v1/dashboard/trends") {
    if (member.role !== "admin") {
      return dashboardJson(
        { error: "owner_key_required", serverTimeMs: nowMs },
        403,
      );
    }
    const daysParam = Number(url.searchParams.get("days") ?? "30");
    const trends = await queryDashboardTrends30d(
      env.DB,
      member.familyId,
      nowMs,
      Number.isFinite(daysParam) ? daysParam : 30,
    );
    return dashboardJson({
      serverTimeMs: nowMs,
      ...trends,
    });
  }

  // 3. `GET /api/v1/dashboard/members` (enriched with real-time DO live status, integrity & violations for BOTH admin and members!)
  if (method === "GET" && path === "/api/v1/dashboard/members") {
    const stub = getFamilyHubStub(env, member.familyId);
    const [membersPayload, doLiveResp, recentViolations] = await Promise.all([
      queryDashboardMembers(env.DB, member.familyId, nowMs),
      stub.fetch("https://do.internal/internal/live-state", { method: "GET" }),
      listPolicyViolationAlerts(env.DB, { familyId: member.familyId, limit: 30 }),
    ]);
    const liveState = (
      doLiveResp.ok ? await doLiveResp.json() : null
    ) as DoLiveStateOverlay | null;
    const merged = mergeMembersWithLiveState(membersPayload, liveState, nowMs);
    const unmonitoredAnalysis =
      liveState?.unmonitoredAnalysis ??
      buildFallbackUnmonitoredAnalysis(merged.members, recentViolations, nowMs);

    if (member.role !== "admin") {
      return dashboardJson({
        serverTimeMs: nowMs,
        todayKey: merged.todayKey,
        members: merged.members.map((m) => ({
          accountBlindId: m.accountBlindId,
          role: m.role,
          accessPolicy: m.accessPolicy,
          status: m.status,
          hasPin: m.hasPin,
          pluginInstalled: m.pluginInstalled,
          activeStatus: m.activeStatus,
          lastSeenMs: m.lastSeenMs,
          integrityStatus: m.integrityStatus,
          clientVersion: m.clientVersion,
          ...(m.activeDeviceCount !== undefined
            ? { activeDeviceCount: m.activeDeviceCount }
            : {}),
          ...(m.latestClientVersion !== undefined
            ? { latestClientVersion: m.latestClientVersion }
            : {}),
          ...(m.issueOnOtherDevice !== undefined
            ? { issueOnOtherDevice: m.issueOnOtherDevice }
            : {}),
          memberEcdhPublicJwk: m.memberEcdhPublicJwk,
          e2eeProfileBlob: m.e2eeProfileBlob,
          policies: m.policies,
          todayUsage: m.todayUsage,
          liveWindowUsedPct: m.liveWindowUsedPct,
        })),
        devices: [],
        unmonitoredAnalysis,
        recentViolations,
      });
    }
    return dashboardJson({
      serverTimeMs: nowMs,
      ...merged,
      unmonitoredAnalysis,
      recentViolations,
    });
  }

  // 3b. `POST /api/v1/dashboard/members/ecdh-key` (Member/Admin uploads own ECDH public JWK for private room wraps)
  if (method === "POST" && path === "/api/v1/dashboard/members/ecdh-key") {
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const parsed = DashboardMemberEcdhKeySchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_ecdh_key_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const registered = await setMemberEcdhPublicKey(env.DB, {
      familyId: member.familyId,
      accountBlindId: member.accountBlindId,
      memberEcdhPublicJwk: parsed.data.memberEcdhPublicJwk,
      previousPublicKey: parsed.data.previousPublicKey,
      nowMs,
    });
    if (!registered) return dashboardJson({ error: "chat_device_key_exists" }, 409);
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  // 3c. Member Detail Drill-Down (v0.6.0/v0.7.0, Zero-PII): `GET /api/v1/dashboard/members/:blindId/detail`
  const memberDetailMatch = path.match(
    /^\/api\/v1\/dashboard\/members\/([0-9a-f]{64})\/detail$/i,
  );
  if (memberDetailMatch && method === "GET") {
    const targetBlindId = memberDetailMatch[1]!.toLowerCase();
    if (member.role !== "admin" && member.accountBlindId !== targetBlindId) {
      return dashboardJson(
        { error: "admin_or_self_required", serverTimeMs: nowMs },
        403,
      );
    }
    const stub = getFamilyHubStub(env, member.familyId);
    const [d1Detail, forensicsDetail, doLiveResp] = await Promise.all([
      queryMemberDetailFromD1(env.DB, {
        familyId: member.familyId,
        accountBlindId: targetBlindId,
        nowMs,
        includeOwnerSealed: member.role === "admin",
      }),
      queryMemberForensicsDetail(env.DB, member.familyId, targetBlindId, nowMs),
      stub.fetch("https://do.internal/internal/live-state", { method: "GET" }),
    ]);
    if (!d1Detail.memberExists) {
      return dashboardJson(
        { error: "member_not_found", serverTimeMs: nowMs },
        404,
      );
    }
    const liveState = (
      doLiveResp.ok ? await doLiveResp.json() : null
    ) as DoLiveStateOverlay | null;
    const devIntByDev = liveState?.deviceIntegrityByDeviceId ?? {};
    const liveByBucket = new Map<
      string,
      {
        windowResetAtMs: number;
        usedCostMicroUsd: number;
        usedEstimatedPpm: number;
    effectiveCeilingPpm?: number;
    approvedExtraPpm?: number;
        officialRemPpm: number | null;
      }
    >();
    for (const row of liveState?.liveLedger ?? []) {
      if (row.accountBlindId === targetBlindId) {
        liveByBucket.set(row.bucketId, {
          windowResetAtMs: row.windowResetAtMs,
          usedCostMicroUsd: row.usedCostMicroUsd,
          usedEstimatedPpm: row.usedEstimatedPpm,
          approvedExtraPpm: row.approvedExtraPpm,
          officialRemPpm: row.officialRemPpm,
        });
      }
    }
    const bucketIds = new Set<string>([
      ...d1Detail.policies.map((p) => p.bucketId),
      ...liveByBucket.keys(),
    ]);
    type MemberDetailPolicyItem = (typeof d1Detail.policies)[number] & {
      tailBurstMaxPpm?: number;
      tailPoolFloorPpm?: number;
      tailWindowMinutes?: number;
    };
    const policyByBucket = new Map<string, MemberDetailPolicyItem>(
      (d1Detail.policies as MemberDetailPolicyItem[]).map((p) => [p.bucketId, p]),
    );
    const budgetViews = Array.from(bucketIds)
      .sort()
      .map((bucketId) => {
        const pol = policyByBucket.get(bucketId);
        const live = liveByBucket.get(bucketId);
        const windowResetAtMs = live?.windowResetAtMs ?? 0;
        const approvedExtraPpm = live?.approvedExtraPpm ?? 0;
        const officialRemPpm = live?.officialRemPpm ?? null;
        const dyn = computeDynamicBucketBurstPpm({
          bucketId,
          allocatedPpm:
            d1Detail.accessPolicy === "restricted"
              ? 0
              : (pol?.allocatedPpm ?? DEFAULT_ALLOCATED_PPM),
          burstMaxPpm: pol?.burstMaxPpm ?? DEFAULT_BURST_MAX_PPM,
          elasticFreezeFloorPpm:
            pol?.elasticFreezeFloorPpm ?? DEFAULT_ELASTIC_FREEZE_FLOOR_PPM,
          tailBurstMaxPpm: pol?.tailBurstMaxPpm,
          tailPoolFloorPpm: pol?.tailPoolFloorPpm,
          tailWindowMinutes: pol?.tailWindowMinutes,
          poolOfficialRemainingPpm: officialRemPpm,
          windowResetAtMs,
          nowMs,
          approvedExtraPpm,
          accessPolicy: d1Detail.accessPolicy ?? "restricted",
        });
        return {
          bucketId,
          windowResetAtMs,
          allocatedPpm: dyn.allocatedPpm,
          configuredBurstMaxPpm: dyn.configuredBurstMaxPpm,
          burstMaxPpm: dyn.burstMaxPpm,
          elasticFreezeFloorPpm: dyn.elasticFreezeFloorPpm,
          tailBurstMaxPpm: dyn.tailBurstMaxPpm,
          tailPoolFloorPpm: dyn.tailPoolFloorPpm,
          tailWindowMinutes: dyn.tailWindowMinutes,
          tailReleaseActive: dyn.tailReleaseActive,
          approvedExtraPpm,
          myUsedPpm: live?.usedEstimatedPpm ?? 0,
          poolOfficialRemainingPpm: officialRemPpm,
          elasticFrozen: dyn.elasticFrozen,
          effectiveCeilingPpm: dyn.effectiveCeilingPpm,
          hardBlockEnabled: pol?.hardBlockEnabled ?? true,
        };
      });
    const lockedBuckets = computeMemberLockedBuckets(
      d1Detail.accessPolicy ?? "restricted",
      budgetViews,
    );
    const lockedSet = new Set(lockedBuckets);
    const buckets = budgetViews.map((bv) => {
      const live = liveByBucket.get(bv.bucketId);
      return {
        bucketId: bv.bucketId,
        windowResetAtMs: bv.windowResetAtMs,
        allocatedPpm: bv.allocatedPpm,
        configuredBurstMaxPpm: bv.configuredBurstMaxPpm,
        burstMaxPpm: bv.burstMaxPpm,
        elasticFreezeFloorPpm: bv.elasticFreezeFloorPpm,
        tailBurstMaxPpm: bv.tailBurstMaxPpm,
        tailPoolFloorPpm: bv.tailPoolFloorPpm,
        tailWindowMinutes: bv.tailWindowMinutes,
        tailReleaseActive: bv.tailReleaseActive,
        elasticFrozen: bv.elasticFrozen,
        approvedExtraPpm: bv.approvedExtraPpm,
        effectiveCeilingPpm: bv.effectiveCeilingPpm,
        usedCostMicroUsd: live?.usedCostMicroUsd ?? 0,
        usedEstimatedPpm: bv.myUsedPpm,
        officialRemPpm: live?.officialRemPpm ?? null,
        locked: lockedSet.has(bv.bucketId),
      };
    });
    const devices = d1Detail.devices.map((d) => {
      const live = devIntByDev[d.deviceId];
      const doInfo = live && live.updatedAtMs >= (d.lastIntegrityAtMs ?? 0) ? live : null;
      return {
        ...d,
        integrityStatus: doInfo?.integrityStatus ?? d.integrityStatus,
        lastIntegrityAtMs: doInfo?.updatedAtMs ?? d.lastIntegrityAtMs,
        clientVersion: doInfo?.clientVersion ?? d.clientVersion,
        lastManifestHash: doInfo?.lastManifestHash ?? d.lastManifestHash,
        lastHookSeq: Math.max(d.lastHookSeq, doInfo?.lastHookSeq ?? 0),
        versionRecovery:
          forensicsDetail.versionRecoveryByDeviceId[d.deviceId] ?? null,
      };
    });
    return dashboardJson({
      serverTimeMs: nowMs,
      accountBlindId: targetBlindId,
      buckets,
      lockedBuckets,
      hourly24h: d1Detail.hourly24h,
      daily7d: d1Detail.daily7d,
      devices,
      violations: d1Detail.violations,
      forensics: {
        events: forensicsDetail.events,
        soloRate: forensicsDetail.soloRate,
        dropCorrelation: forensicsDetail.dropCorrelation,
      },
      e2eeDetailBlobs: d1Detail.e2eeDetailBlobs,
      ownerSealedModelBlobs: d1Detail.ownerSealedModelBlobs,
    });
  }

  // 4. `POST|PUT /api/v1/dashboard/members` (Admin upserts blind member slot with last-admin guard)
  if (
    (method === "POST" || method === "PUT") &&
    path === "/api/v1/dashboard/members"
  ) {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardMemberUpsertSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_member_payload", serverTimeMs: nowMs },
        400,
      );
    }

    const d = parsed.data;
    const existingMember = await env.DB.prepare(
      `SELECT account_blind_id, role, access_policy
       FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(member.familyId, d.accountBlindId)
      .first<{
        account_blind_id: string;
        role: "admin" | "member";
        access_policy: "authorized" | "restricted";
      }>();

    if (!existingMember) {
      const cntRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM family_accounts WHERE family_id = ?`,
      )
        .bind(member.familyId)
        .first<{ cnt: number }>();
      if (Number(cntRow?.cnt ?? 0) >= MAX_FAMILY_SEATS) {
        return dashboardJson(
          { error: "family_seat_limit_exceeded", serverTimeMs: nowMs },
          400,
        );
      }
    } else if (
      existingMember.role === "admin" &&
      (d.role !== "admin" || (d.status && d.status !== "active"))
    ) {
      // B-16 + v0.5.0 Fair Admin Decoupling: protect sole active admin from demotion/pause,
      // while allowing an admin to switch themselves to `accessPolicy = 'restricted'`!
      const otherAdmins = await countOtherActiveAdmins(
        env.DB,
        member.familyId,
        d.accountBlindId,
        nowMs,
      );
      if (otherAdmins < 1) {
        return dashboardJson(
          { error: "last_admin_cannot_be_demoted", serverTimeMs: nowMs },
          409,
        );
      }
    }

    let nextLoginHash: string | null | undefined = undefined;
    if (d.clearWebLogin || (d.accessPolicy === "restricted" && d.role !== "admin")) {
      nextLoginHash = null;
    } else if (d.webLoginEmailForHmacOnly) {
      nextLoginHash = await computeAccessLoginHashHex(
        env.SERVER_ACCESS_PEPPER,
        d.webLoginEmailForHmacOnly,
        member.familyId,
      );
    }

    if (nextLoginHash !== undefined) {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO family_accounts (
             account_blind_id, family_id, role, access_policy,
             access_login_hash, e2ee_profile_blob, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(account_blind_id) DO UPDATE SET
             role = excluded.role,
             access_policy = excluded.access_policy,
             access_login_hash = excluded.access_login_hash,
             e2ee_profile_blob = COALESCE(excluded.e2ee_profile_blob, family_accounts.e2ee_profile_blob),
             updated_at_ms = excluded.updated_at_ms
           WHERE family_accounts.family_id = excluded.family_id`,
        ).bind(
          d.accountBlindId,
          member.familyId,
          d.role,
          d.accessPolicy,
          nextLoginHash,
          d.e2eeProfileBlob ?? null,
          nowMs,
        ),
        env.DB.prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        ).bind(member.familyId),
      ]);
    } else {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO family_accounts (
             account_blind_id, family_id, role, access_policy,
             access_login_hash, e2ee_profile_blob, updated_at_ms
           ) VALUES (?, ?, ?, ?, NULL, ?, ?)
           ON CONFLICT(account_blind_id) DO UPDATE SET
             role = excluded.role,
             access_policy = excluded.access_policy,
             e2ee_profile_blob = COALESCE(excluded.e2ee_profile_blob, family_accounts.e2ee_profile_blob),
             updated_at_ms = excluded.updated_at_ms
           WHERE family_accounts.family_id = excluded.family_id`,
        ).bind(
          d.accountBlindId,
          member.familyId,
          d.role,
          d.accessPolicy,
          d.e2eeProfileBlob ?? null,
          nowMs,
        ),
        env.DB.prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        ).bind(member.familyId),
      ]);
    }

    if (d.status !== undefined || d.expiresAtMs !== undefined) {
      await env.DB.prepare(
        `UPDATE family_accounts
         SET status = COALESCE(?, status),
             expires_at_ms = ?,
             paused_at_ms = CASE WHEN ? = 'paused' THEN ? ELSE NULL END
         WHERE family_id = ? AND account_blind_id = ?`,
      )
        .bind(
          d.status ?? null,
          d.expiresAtMs ?? null,
          d.status ?? "active",
          nowMs,
          member.familyId,
          d.accountBlindId,
        )
        .run()
        .catch(() => {});
    }

    if (d.accessPolicy === "restricted") {
      await zeroMemberQuotaPoliciesForRestricted(
        env.DB,
        member.familyId,
        d.accountBlindId,
        nowMs,
      );
    }

    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();

    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "member_upserted",
      targetId: d.accountBlindId,
      policyRevision: revRow?.policy_revision ?? 1,
      occurredAtMs: nowMs,
    });

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: revRow?.policy_revision ?? 1,
      reason: "member_updated",
      accountBlindId: d.accountBlindId,
    });
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      reloadPolicy: false,
      audience: { kind: "all" },
      frame: {
        type: "ROSTER_UPDATED",
        reason: "member_upserted",
        accountBlindId: d.accountBlindId,
        policyRevision: revRow?.policy_revision ?? 1,
      },
    });

    return dashboardJson({
      ok: true,
      policyRevision: revRow?.policy_revision ?? 1,
      serverTimeMs: nowMs,
    });
  }

  // 4b. `PATCH|DELETE /api/v1/dashboard/members/:blindId` (`B-15`, `B-16`)
  const memberPathMatch = path.match(/^\/api\/v1\/dashboard\/members\/([0-9a-f]{64})$/i);
  if (memberPathMatch && method === "PATCH") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const targetBlindId = memberPathMatch[1]!.toLowerCase();
    const parsed = DashboardMemberPatchSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_member_patch_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const patchRes = await patchFamilyMember(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: member.familyId,
      accountBlindId: targetBlindId,
      patch: parsed.data,
      nowMs,
    });
    if (!patchRes.ok) {
      return dashboardJson(
        { error: patchRes.errorCode, serverTimeMs: nowMs },
        patchRes.status,
      );
    }

    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "member_updated",
      targetId: targetBlindId,
      policyRevision: patchRes.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: patchRes.policyRevision,
      reason: "member_updated",
      accountBlindId: targetBlindId,
    });
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      reloadPolicy: false,
      audience: { kind: "all" },
      frame: {
        type: "ROSTER_UPDATED",
        reason: "member_updated",
        accountBlindId: targetBlindId,
        policyRevision: patchRes.policyRevision,
      },
    });

    return dashboardJson({
      ok: true,
      policyRevision: patchRes.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  if (memberPathMatch && method === "DELETE") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const targetBlindId = memberPathMatch[1]!.toLowerCase();
    const removeRes = await removeFamilyMember(env.DB, {
      familyId: member.familyId,
      accountBlindId: targetBlindId,
      nowMs,
    });
    if (!removeRes.ok) {
      return dashboardJson(
        { error: removeRes.errorCode, serverTimeMs: nowMs },
        removeRes.status,
      );
    }

    const stub = getFamilyHubStub(env, member.familyId);
    for (const devId of removeRes.revokedDeviceIds) {
      await stub.fetch("https://do.internal/internal/erase-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: member.familyId,
          deviceId: devId,
        } satisfies InternalEraseDeviceRequest),
      });
    }

    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "member_removed",
      targetId: targetBlindId,
      policyRevision: removeRes.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: removeRes.policyRevision,
      reason: "member_updated",
      accountBlindId: targetBlindId,
    });
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      reloadPolicy: false,
      audience: { kind: "all" },
      frame: {
        type: "ROSTER_UPDATED",
        reason: "member_removed",
        accountBlindId: targetBlindId,
        policyRevision: removeRes.policyRevision,
      },
    });

    return dashboardJson({
      ok: true,
      removed: true,
      revokedDeviceIds: removeRes.revokedDeviceIds,
      requiresEpochRotation: removeRes.requiresEpochRotation,
      policyRevision: removeRes.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  // 4c. `POST /api/v1/dashboard/owner/transfer` (`B-16`)
  if (method === "POST" && path === "/api/v1/dashboard/owner/transfer") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardOwnerTransferSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_owner_transfer_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const res = await transferFamilyOwner(env.DB, {
      familyId: member.familyId,
      targetAccountBlindId: parsed.data.targetAccountBlindId,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "owner_transferred",
      targetId: parsed.data.targetAccountBlindId,
      policyRevision: res.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: res.policyRevision,
      reason: "member_updated",
      accountBlindId: parsed.data.targetAccountBlindId,
    });
    return dashboardJson({
      ok: true,
      ownerAccountBlindId: parsed.data.targetAccountBlindId,
      policyRevision: res.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  // 4d. `POST /api/v1/dashboard/logout` & `POST /api/v1/dashboard/sessions/revoke-all` (`B-17`)
  if (method === "POST" && path === "/api/v1/dashboard/logout") {
    const sessToken = request.headers.get("X-Agy-Member-Session")?.trim() ?? "";
    const revoked = await revokeWebSessionByToken(
      env.DB,
      env.SERVER_ACCESS_PEPPER,
      member.familyId,
      sessToken,
    );
    if (revoked && member.accountBlindId) await disconnectDashboardSessions(env, member.familyId, member.accountBlindId);
    return dashboardJson({ ok: true, revoked, serverTimeMs: nowMs });
  }

  if (method === "POST" && path === "/api/v1/dashboard/sessions/revoke-all") {
    const parsed = DashboardSessionsRevokeSchema.safeParse(
      parsedMutationData ?? {},
    );
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_revoke_sessions_payload", serverTimeMs: nowMs },
        400,
      );
    }
    let targetAccount: string | null = null;
    if (member.role !== "admin") {
      if (!member.accountBlindId) {
        return dashboardJson(
          { error: "seat_claim_required", serverTimeMs: nowMs },
          403,
        );
      }
      targetAccount = member.accountBlindId;
    } else if (parsed.data.accountBlindId) {
      targetAccount = parsed.data.accountBlindId;
    }
    const revokedCount = await revokeFamilySessions(
      env.DB,
      member.familyId,
      targetAccount,
    );
    await disconnectDashboardSessions(env, member.familyId, targetAccount);
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "sessions_revoked",
      targetId: targetAccount ?? "all",
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, revokedCount, serverTimeMs: nowMs });
  }

  // 5. `POST /api/v1/dashboard/devices` (Admin revokes, relabels, or manages shared-PC bindings)
  if (method === "POST" && path === "/api/v1/dashboard/devices") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardDeviceActionSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_device_action", serverTimeMs: nowMs },
        400,
      );
    }
    const devId = parsed.data.deviceId.toLowerCase();
    if (parsed.data.action === "request_refresh" || parsed.data.action === "refresh_status") {
      const statusOnly = parsed.data.action === "refresh_status";
      if (statusOnly && !parsed.data.requestId) return dashboardJson({ error: "request_id_required" }, 400);
      const device = await lookupEnrolledDevice(env.DB, devId);
      if (
        !device ||
        device.family_id !== member.familyId ||
        (!statusOnly && device.status !== "active")
      ) {
        return dashboardJson({error:"active_device_required",serverTimeMs:nowMs},404);
      }
      const bound = await getDeviceBoundAccounts(env.DB,devId,device.bound_account_blind_id);
      // Section 6 #6: On Node / non-WS deployments (`REALTIME_DISABLED="true"`), run the full durable
      // `device_refresh_jobs` pull/claim/finish lifecycle instead of short-circuiting with `realtime_unavailable`!
      if (env.REALTIME_DISABLED === "true") {
        if (statusOnly) {
          const job = await getDeviceRefreshJob(env.DB, {
            familyId: member.familyId,
            jobId: parsed.data.requestId!,
            deviceId: devId,
            nowMs,
          });
          if (!job) {
            return dashboardJson({ error: "refresh_not_found", serverTimeMs: nowMs }, 404);
          }
          return dashboardJson({
            requestId: job.jobId,
            jobId: job.jobId,
            status: job.status,
            claimId: job.claimId,
            failureReason: job.failureReason,
            completedAtMs: job.completedAtMs,
            sampleObservedAtMs: job.sampleObservedAtMs,
            expiresAtMs: job.expiresAtMs,
            serverTimeMs: nowMs,
          });
        }
        // Verify at least one bound account is active & authorized before enqueueing a refresh job
        if (bound.length > 0) {
          const authAcct = await env.DB.prepare(
            `SELECT account_blind_id FROM family_accounts
             WHERE family_id = ? AND access_policy = 'authorized' AND status = 'active'
               AND (expires_at_ms IS NULL OR expires_at_ms > ?)
               AND account_blind_id IN (${bound.map(() => "?").join(",")})
             LIMIT 1`,
          )
            .bind(member.familyId, nowMs, ...bound)
            .first<{ account_blind_id: string }>()
            .catch(() => null);
          if (!authAcct) {
            return dashboardJson(
              { delivered: false, reason: "account_not_authorized", serverTimeMs: nowMs },
              403,
            );
          }
        }
        const enq = await enqueueDeviceRefreshJob(env.DB, {
          jobId: crypto.randomUUID(),
          familyId: member.familyId,
          deviceId: devId,
          requestedByBlindId: member.accountBlindId || null,
          targetBucketId: parsed.data.targetBucketId ?? null,
          nowMs,
        });
        if (!enq.ok) {
          return dashboardJson({
            delivered: false,
            transport: "pull_job",
            reason: enq.reason,
            ...(enq.existingJob
              ? {
                  requestId: enq.existingJob.jobId,
                  jobId: enq.existingJob.jobId,
                  status: enq.existingJob.status,
                  expiresAtMs: enq.existingJob.expiresAtMs,
                }
              : {}),
            serverTimeMs: nowMs,
          });
        }
        return dashboardJson({
          delivered: true,
          transport: "pull_job",
          requestId: enq.job.jobId,
          jobId: enq.job.jobId,
          status: enq.job.status,
          expiresAtMs: enq.job.expiresAtMs,
          serverTimeMs: nowMs,
        });
      }
      const result = await getFamilyHubStub(env,member.familyId).fetch("https://do.internal/internal/request-refresh",{
        method: "POST", body: JSON.stringify({
          familyId: member.familyId, deviceId: devId, bound,
          ...(statusOnly ? { requestId: parsed.data.requestId } : {}),
        }),
      });
      return dashboardJson(await result.json() as Record<string,unknown>,result.status);
    }
    if (parsed.data.action === "revoke") {
      await env.DB.prepare(
        `UPDATE devices SET status = 'revoked' WHERE family_id = ? AND device_id = ?`,
      )
        .bind(member.familyId, devId)
        .run();
      await failOpenRefreshJobsForDevice(env.DB, {
        familyId: member.familyId,
        deviceId: devId,
        failureReason: "device_revoked",
        nowMs,
      });
      const stub = getFamilyHubStub(env, member.familyId);
      await stub.fetch("https://do.internal/internal/erase-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: member.familyId,
          deviceId: devId,
        } satisfies InternalEraseDeviceRequest),
      });
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "device_revoked",
        targetId: devId,
        occurredAtMs: nowMs,
      });
    } else if (parsed.data.action === "retire") {
      // Section 4: Manual offline-device retire excludes the device from pool sync verification
      // expectations WITHOUT auto-wiping historical usage ledger!
      await retireDeviceInD1(env.DB, {
        familyId: member.familyId,
        deviceId: devId,
        nowMs,
      });
      await failOpenRefreshJobsForDevice(env.DB, {
        familyId: member.familyId,
        deviceId: devId,
        failureReason: "device_revoked",
        nowMs,
      });
      await getFamilyHubStub(env, member.familyId).fetch(
        "https://do.internal/internal/retire-device",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ familyId: member.familyId, deviceId: devId }),
        },
      );
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "device_retired",
        targetId: devId,
        occurredAtMs: nowMs,
      });
    } else if (parsed.data.action === "update_label") {
      await env.DB.prepare(
        `UPDATE devices SET e2ee_device_label = ? WHERE family_id = ? AND device_id = ?`,
      )
        .bind(parsed.data.e2eeDeviceLabel ?? null, member.familyId, devId)
        .run();
    } else if (parsed.data.action === "bind_account") {
      if (!parsed.data.accountBlindId) {
        return dashboardJson(
          { error: "account_blind_id_required", serverTimeMs: nowMs },
          400,
        );
      }
      const acct = await env.DB.prepare(
        `SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
      )
        .bind(member.familyId, parsed.data.accountBlindId)
        .first<{ account_blind_id: string }>();
      if (!acct) {
        return dashboardJson(
          { error: "member_not_found", serverTimeMs: nowMs },
          404,
        );
      }
      await bindDeviceToAccount(env.DB, {
        familyId: member.familyId,
        deviceId: devId,
        accountBlindId: parsed.data.accountBlindId,
        nowMs,
      });
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "device_binding_updated",
        targetId: devId,
        occurredAtMs: nowMs,
      });
    } else if (parsed.data.action === "unbind_account") {
      if (!parsed.data.accountBlindId) {
        return dashboardJson(
          { error: "account_blind_id_required", serverTimeMs: nowMs },
          400,
        );
      }
      await unbindDeviceFromAccount(env.DB, {
        familyId: member.familyId,
        deviceId: devId,
        accountBlindId: parsed.data.accountBlindId,
      });
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "device_binding_updated",
        targetId: devId,
        occurredAtMs: nowMs,
      });
    }
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  // 5b. `POST /api/v1/dashboard/policies/preview` (Q38 + Section 3: dry-run 5-6 seat integer ppm preview)
  if (method === "POST" && path === "/api/v1/dashboard/policies/preview") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardPoliciesPreviewRequestSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_policies_preview_payload", serverTimeMs: nowMs },
        400,
      );
    }

    const [membersPayload, doLiveResp, famRow] = await Promise.all([
      queryDashboardMembers(env.DB, member.familyId, nowMs),
      getFamilyHubStub(env, member.familyId).fetch("https://do.internal/internal/live-state", {
        method: "GET",
      }),
      env.DB.prepare(`SELECT policy_revision FROM families WHERE family_id = ?`)
        .bind(member.familyId)
        .first<{ policy_revision: number }>(),
    ]);
    const liveState = (doLiveResp.ok ? await doLiveResp.json() : null) as {
      liveLedger?: Array<{
        accountBlindId: string;
        bucketId: string;
        usedEstimatedPpm: number;
        effectiveCeilingPpm: number;
        officialRemPpm: number | null;
        windowResetAtMs: number;
      }>;
    } | null;

    const liveByKey = new Map<
      string,
      { usedPpm: number; ceilingPpm: number; officialRemPpm: number | null; windowResetAtMs: number }
    >();
    const officialByBucket = new Map<string, { remPpm: number | null; resetAtMs: number }>();
    for (const r of liveState?.liveLedger ?? []) {
      liveByKey.set(`${r.accountBlindId}|${r.bucketId}`, {
        usedPpm: r.usedEstimatedPpm,
        ceilingPpm: r.effectiveCeilingPpm,
        officialRemPpm: r.officialRemPpm,
        windowResetAtMs: r.windowResetAtMs,
      });
      if (r.officialRemPpm !== null) {
        officialByBucket.set(r.bucketId, {
          remPpm: r.officialRemPpm,
          resetAtMs: r.windowResetAtMs,
        });
      }
    }

    const activeEligibleIds = membersPayload.members
      .filter((m) => m.status === "active" && m.accessPolicy === "authorized")
      .map((m) => m.accountBlindId);
    const activeSet = new Set(activeEligibleIds);

    const existingPolByKey = new Map<
      string,
      {
        allocatedPpm: number;
        allocationMode: "auto" | "fixed" | "excluded";
        burstMaxPpm: number;
        elasticFreezeFloorPpm: number;
        tailBurstMaxPpm: number;
        tailPoolFloorPpm: number;
        tailWindowMinutes: number;
      }
    >();
    for (const m of membersPayload.members) {
      for (const p of m.policies) {
        existingPolByKey.set(`${m.accountBlindId}|${p.bucketId}`, {
          allocatedPpm: p.allocatedPpm,
          allocationMode:
            p.allocatedPpm <= 0 && p.burstMaxPpm <= 0
              ? "excluded"
              : p.allocationMode,
          burstMaxPpm: p.burstMaxPpm,
          elasticFreezeFloorPpm: p.elasticFreezeFloorPpm,
          tailBurstMaxPpm: p.tailBurstMaxPpm,
          tailPoolFloorPpm: p.tailPoolFloorPpm,
          tailWindowMinutes: p.tailWindowMinutes,
        });
      }
    }

    const bucketsTouched = Array.from(
      new Set(parsed.data.policies.map((p) => p.bucketId)),
    ).sort();
    const submittedByKey = new Map<string, (typeof parsed.data.policies)[number]>();
    for (const p of parsed.data.policies) {
      submittedByKey.set(`${p.accountBlindId}|${p.bucketId}`, p);
    }

    const bucketTotalsPpm: Record<string, number> = {};
    const items: DashboardPolicyPreviewDiffItem[] = [];
    const warnings: Array<{
      bucketId: string;
      accountBlindId?: string;
      reason:
        | "fixed_sum_exceeds_pool"
        | "no_auto_headroom"
        | "immediate_over_limit"
        | "fixed_share_reduced";
    }> = [];
    let hasReductionOrRisk = false;

    for (const bucketId of bucketsTouched) {
      const tpl = parsed.data.applyToAllAuthorized
        ? parsed.data.policies.find((p) => p.bucketId === bucketId)
        : undefined;
      const seats: SeatAllocationInput[] = activeEligibleIds.map((acctId) => {
        const sub = submittedByKey.get(`${acctId}|${bucketId}`) ?? tpl;
        const ex = existingPolByKey.get(`${acctId}|${bucketId}`);
        if (parsed.data.applyToAllAuthorized && tpl) {
          const directSub = submittedByKey.get(`${acctId}|${bucketId}`);
          if (directSub && directSub.allocationMode) {
            return {
              accountBlindId: acctId,
              mode: directSub.allocationMode,
              requestedAllocatedPpm: directSub.allocatedPpm,
              isActiveEligible: true,
            };
          }
          if (ex && (ex.allocationMode === "fixed" || ex.allocationMode === "excluded")) {
            return {
              accountBlindId: acctId,
              mode: ex.allocationMode,
              requestedAllocatedPpm: ex.allocatedPpm,
              isActiveEligible: true,
            };
          }
          return {
            accountBlindId: acctId,
            mode: tpl.allocationMode ?? "auto",
            requestedAllocatedPpm: tpl.allocatedPpm,
            isActiveEligible: true,
          };
        }
        if (sub) {
          const mode =
            sub.allocationMode ??
            (sub.allocatedPpm === 0 ? "excluded" : "fixed");
          return {
            accountBlindId: acctId,
            mode,
            requestedAllocatedPpm: sub.allocatedPpm,
            isActiveEligible: activeSet.has(acctId),
          };
        }
        if (ex) {
          return {
            accountBlindId: acctId,
            mode: ex.allocationMode === "excluded" ? "excluded" : ex.allocationMode === "fixed" ? "fixed" : "auto",
            requestedAllocatedPpm: ex.allocatedPpm,
            isActiveEligible: true,
          };
        }
        return {
          accountBlindId: acctId,
          mode: "auto",
          isActiveEligible: true,
        };
      });

      const solved = resolveSeatAllocationsPpm({ bucketId, seats });
      bucketTotalsPpm[bucketId] = solved.totalAllocatedPpm;
      if (solved.fixedExceedsPool) {
        warnings.push({ bucketId, reason: "fixed_sum_exceeds_pool" });
      }
      if (solved.noAutoHeadroom) {
        warnings.push({ bucketId, reason: "no_auto_headroom" });
      }

      const official = officialByBucket.get(bucketId);
      for (const solvedSeat of solved.items) {
        const acctId = solvedSeat.accountBlindId;
        const ex = existingPolByKey.get(`${acctId}|${bucketId}`);
        const sub = submittedByKey.get(`${acctId}|${bucketId}`) ?? tpl;
        const curAlloc = ex?.allocatedPpm ?? Math.floor(1_000_000 / Math.max(4, activeEligibleIds.length));
        const curBurst = ex?.burstMaxPpm ?? Math.max(curAlloc, 350_000);
        const propAlloc = solvedSeat.allocatedPpm;
        const propBurst = Math.max(
          propAlloc,
          sub?.burstMaxPpm ?? ex?.burstMaxPpm ?? Math.max(propAlloc, 350_000),
        );
        const propFreeze = sub?.elasticFreezeFloorPpm ?? ex?.elasticFreezeFloorPpm ?? 600_000;
        const propTailBurst =
          sub?.tailBurstMaxPpm ??
          ex?.tailBurstMaxPpm ??
          (propAlloc <= 0 ? 0 : Math.max(propBurst, DEFAULT_TAIL_BURST_MAX_PPM));
        const propTailFloor =
          sub?.tailPoolFloorPpm ?? ex?.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM;
        const propTailMins =
          sub?.tailWindowMinutes ?? ex?.tailWindowMinutes ?? defaultTailWindowMinutes(bucketId);

        const dynBefore = computeDynamicBucketBurstPpm({
          bucketId,
          allocatedPpm: curAlloc,
          burstMaxPpm: curBurst,
          elasticFreezeFloorPpm: ex?.elasticFreezeFloorPpm ?? 600_000,
          tailBurstMaxPpm: ex?.tailBurstMaxPpm ?? Math.max(curBurst, DEFAULT_TAIL_BURST_MAX_PPM),
          tailPoolFloorPpm: ex?.tailPoolFloorPpm ?? DEFAULT_TAIL_POOL_FLOOR_PPM,
          tailWindowMinutes: ex?.tailWindowMinutes ?? defaultTailWindowMinutes(bucketId),
          poolOfficialRemainingPpm: official?.remPpm ?? null,
          windowResetAtMs: official?.resetAtMs ?? 0,
          nowMs,
          approvedExtraPpm: 0,
          accessPolicy: "authorized",
        });
        const dynAfter = computeDynamicBucketBurstPpm({
          bucketId,
          allocatedPpm: propAlloc,
          burstMaxPpm: propBurst,
          elasticFreezeFloorPpm: propFreeze,
          tailBurstMaxPpm: propTailBurst,
          tailPoolFloorPpm: propTailFloor,
          tailWindowMinutes: propTailMins,
          poolOfficialRemainingPpm: official?.remPpm ?? null,
          windowResetAtMs: official?.resetAtMs ?? 0,
          nowMs,
          approvedExtraPpm: 0,
          accessPolicy: "authorized",
        });

        const live = liveByKey.get(`${acctId}|${bucketId}`);
        const curUsedPpm = live?.usedPpm ?? 0;
        const wouldImmediatelyRestrict =
          curUsedPpm > 0 && curUsedPpm >= dynAfter.effectiveCeilingPpm;
        if (wouldImmediatelyRestrict) {
          hasReductionOrRisk = true;
          warnings.push({
            bucketId,
            accountBlindId: acctId,
            reason: "immediate_over_limit",
          });
        }
        if (ex?.allocationMode === "fixed" && propAlloc < ex.allocatedPpm) {
          hasReductionOrRisk = true;
          warnings.push({
            bucketId,
            accountBlindId: acctId,
            reason: "fixed_share_reduced",
          });
        }
        if (propAlloc < curAlloc) {
          hasReductionOrRisk = true;
        }

        items.push({
          accountBlindId: acctId,
          bucketId,
          allocationMode: solvedSeat.mode,
          currentAllocatedPpm: curAlloc,
          proposedAllocatedPpm: propAlloc,
          currentEffectiveCeilingPpm: dynBefore.effectiveCeilingPpm,
          proposedEffectiveCeilingPpm: dynAfter.effectiveCeilingPpm,
          currentUsedPpm: curUsedPpm,
          wouldImmediatelyRestrict,
        });
      }
    }

    const recommendedEffectiveMode = hasReductionOrRisk ? "next_window" : "immediate";
    const effectiveMode = parsed.data.effectiveMode ?? recommendedEffectiveMode;
    const syncReceipt = await queryPolicySyncReceipt(
      env.DB,
      member.familyId,
      famRow?.policy_revision ?? 1,
    );

    return dashboardJson({
      ok: !warnings.some((w) => w.reason === "fixed_sum_exceeds_pool"),
      effectiveMode,
      recommendedEffectiveMode,
      bucketTotalsPpm,
      items,
      warnings,
      syncReceipt,
      serverTimeMs: nowMs,
    });
  }

  // 6. `POST|PUT /api/v1/dashboard/policies` (Admin updates 6-choose-N quota policies with B-34 + Q38 integer ppm & effectiveMode!)
  if (
    (method === "POST" || method === "PUT") &&
    path === "/api/v1/dashboard/policies"
  ) {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardPoliciesUpsertSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_policies_payload", serverTimeMs: nowMs },
        400,
      );
    }

    let authBlindIds: string[] = [];
    try {
      const authRes = await env.DB.prepare(
        `SELECT account_blind_id, status, expires_at_ms
         FROM family_accounts
         WHERE family_id = ? AND access_policy = 'authorized'`,
      )
        .bind(member.familyId)
        .all<{
          account_blind_id: string;
          status?: string;
          expires_at_ms?: number | null;
        }>();
      authBlindIds = (authRes.results ?? [])
        .filter(
          (r) =>
            (!r.status || r.status === "active") &&
            (r.expires_at_ms == null || r.expires_at_ms > nowMs),
        )
        .map((r) => r.account_blind_id);
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const authRes = await env.DB.prepare(
        `SELECT account_blind_id
         FROM family_accounts
         WHERE family_id = ? AND access_policy = 'authorized'`,
      )
        .bind(member.familyId)
        .all<{ account_blind_id: string }>();
      authBlindIds = (authRes.results ?? []).map((r) => r.account_blind_id);
    }
    const activeAuthSet = new Set(authBlindIds);

    const existingPolRows = await (async () => {
      try {
        return await env.DB.prepare(
          `SELECT account_blind_id, bucket_id, allocated_ppm, allocation_mode, burst_max_ppm
           FROM member_quota_policies
           WHERE family_id = ?`,
        )
          .bind(member.familyId)
          .all<{
            account_blind_id: string;
            bucket_id: string;
            allocated_ppm: number;
            allocation_mode?: "auto" | "fixed" | "excluded" | null;
            burst_max_ppm?: number;
          }>();
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        return await env.DB.prepare(
          `SELECT account_blind_id, bucket_id, allocated_ppm, burst_max_ppm
           FROM member_quota_policies
           WHERE family_id = ?`,
        )
          .bind(member.familyId)
          .all<{
            account_blind_id: string;
            bucket_id: string;
            allocated_ppm: number;
            allocation_mode?: "auto" | "fixed" | "excluded" | null;
            burst_max_ppm?: number;
          }>();
      }
    })();
    const existingByAcctBucket = new Map<
      string,
      { allocatedPpm: number; allocationMode: "auto" | "fixed" | "excluded"; burstMaxPpm: number }
    >();
    for (const r of existingPolRows.results ?? []) {
      const burstPpm = r.burst_max_ppm ?? r.allocated_ppm;
      existingByAcctBucket.set(`${r.account_blind_id}|${r.bucket_id}`, {
        allocatedPpm: r.allocated_ppm,
        allocationMode:
          r.allocated_ppm <= 0 && burstPpm <= 0
            ? "excluded"
            : inferSeatAllocationMode(r.allocated_ppm, r.allocation_mode),
        burstMaxPpm: burstPpm,
      });
    }

    let effectivePolicies = parsed.data.policies.map((p) => ({ ...p }));
    if (parsed.data.applyToAllAuthorized) {
      if (authBlindIds.length === 0) {
        return dashboardJson(
          { error: "no_authorized_members", serverTimeMs: nowMs },
          400,
        );
      }
      const templateByBucket = new Map<string, (typeof parsed.data.policies)[number]>();
      for (const p of parsed.data.policies) {
        templateByBucket.set(p.bucketId, p);
      }
      effectivePolicies = [];
      for (const [bucketId, tpl] of templateByBucket.entries()) {
        if (tpl.allocationMode === "auto") {
          const seats: SeatAllocationInput[] = authBlindIds.map((blindId) => {
            const ex = existingByAcctBucket.get(`${blindId}|${bucketId}`);
            if (ex && (ex.allocationMode === "fixed" || ex.allocationMode === "excluded")) {
              return {
                accountBlindId: blindId,
                mode: ex.allocationMode,
                requestedAllocatedPpm: ex.allocatedPpm,
                isActiveEligible: true,
              };
            }
            return {
              accountBlindId: blindId,
              mode: "auto",
              requestedAllocatedPpm: tpl.allocatedPpm,
              isActiveEligible: true,
            };
          });
          const solved = resolveSeatAllocationsPpm({ bucketId, seats });
          if (solved.fixedExceedsPool) {
            return dashboardJson(
              {
                error: "allocated_sum_exceeds_pool",
                bucketId,
                totalAllocatedPpm: solved.fixedSumPpm,
                serverTimeMs: nowMs,
              },
              400,
            );
          }
          for (const blindId of authBlindIds) {
            const seatRes = solved.byAccount.get(blindId)!;
            const allocPpm = seatRes.allocatedPpm;
            effectivePolicies.push({
              ...tpl,
              accountBlindId: blindId,
              allocatedPpm: allocPpm,
              allocationMode: seatRes.mode,
              burstMaxPpm:
                seatRes.mode === "excluded"
                  ? 0
                  : Math.max(allocPpm, tpl.burstMaxPpm),
              ...(tpl.tailBurstMaxPpm !== undefined
                ? {
                    tailBurstMaxPpm:
                      seatRes.mode === "excluded"
                        ? 0
                        : Math.max(allocPpm, tpl.tailBurstMaxPpm),
                  }
                : {}),
            });
          }
        } else {
          for (const blindId of authBlindIds) {
            effectivePolicies.push({ ...tpl, accountBlindId: blindId });
          }
        }
      }
    } else if (effectivePolicies.some((p) => p.allocationMode === "auto")) {
      const byBucket = new Map<string, typeof effectivePolicies>();
      for (const p of effectivePolicies) {
        const list = byBucket.get(p.bucketId) ?? [];
        list.push(p);
        byBucket.set(p.bucketId, list);
      }
      const resolvedList: typeof effectivePolicies = [];
      for (const [bucketId, bucketPolicies] of byBucket.entries()) {
        if (!bucketPolicies.some((p) => p.allocationMode === "auto")) {
          resolvedList.push(...bucketPolicies);
          continue;
        }
        const byAcct = new Map(bucketPolicies.map((p) => [p.accountBlindId, p]));
        const allSeatIds = Array.from(
          new Set([...authBlindIds, ...byAcct.keys()]),
        );
        const seats: SeatAllocationInput[] = allSeatIds.map((acctId) => {
          const sub = byAcct.get(acctId);
          const ex = existingByAcctBucket.get(`${acctId}|${bucketId}`);
          const isElig = activeAuthSet.has(acctId);
          if (sub) {
            return {
              accountBlindId: acctId,
              mode:
                sub.allocationMode ??
                (sub.allocatedPpm === 0 ? "excluded" : "fixed"),
              requestedAllocatedPpm: sub.allocatedPpm,
              isActiveEligible: isElig,
            };
          }
          if (ex) {
            return {
              accountBlindId: acctId,
              mode: ex.allocationMode,
              requestedAllocatedPpm: ex.allocatedPpm,
              isActiveEligible: isElig,
            };
          }
          return {
            accountBlindId: acctId,
            mode: "auto",
            isActiveEligible: isElig,
          };
        });
        const solved = resolveSeatAllocationsPpm({ bucketId, seats });
        if (solved.fixedExceedsPool) {
          return dashboardJson(
            {
              error: "allocated_sum_exceeds_pool",
              bucketId,
              totalAllocatedPpm: solved.fixedSumPpm,
              serverTimeMs: nowMs,
            },
            400,
          );
        }
        for (const p of bucketPolicies) {
          const s = solved.byAccount.get(p.accountBlindId);
          const allocPpm = s ? s.allocatedPpm : p.allocatedPpm;
          resolvedList.push({
            ...p,
            allocatedPpm: allocPpm,
            allocationMode: s?.mode ?? p.allocationMode,
            burstMaxPpm:
              allocPpm === 0 && (s?.mode === "excluded" || p.allocationMode === "excluded")
                ? 0
                : Math.max(allocPpm, p.burstMaxPpm),
          });
        }
      }
      effectivePolicies = resolvedList;
    }

    // B-34 + v0.8.1 Validation 1: `burstMaxPpm >= allocatedPpm` & dynamic tail bounds
    for (const p of effectivePolicies) {
      if (p.burstMaxPpm < p.allocatedPpm) {
        return dashboardJson(
          {
            error: "burst_below_allocated",
            bucketId: p.bucketId,
            serverTimeMs: nowMs,
          },
          400,
        );
      }
      if (p.tailBurstMaxPpm !== undefined) {
        if (p.tailBurstMaxPpm < p.allocatedPpm) {
          return dashboardJson(
            {
              error: "tail_burst_below_allocated",
              bucketId: p.bucketId,
              serverTimeMs: nowMs,
            },
            400,
          );
        }
        const effTailMins =
          p.tailWindowMinutes ?? defaultTailWindowMinutes(p.bucketId);
        if (effTailMins > 0 && p.tailBurstMaxPpm < p.burstMaxPpm) {
          return dashboardJson(
            {
              error: "tail_burst_below_burst",
              bucketId: p.bucketId,
              serverTimeMs: nowMs,
            },
            400,
          );
        }
      }
    }

    // B-34 + Q38 Validation 2: `SUM(allocatedPpm) <= 1_000_000` per bucket across ACTIVE authorized members
    const mergedByBucket = new Map<string, Map<string, number>>();
    for (const row of existingPolRows.results ?? []) {
      if (activeAuthSet.size > 0 && !activeAuthSet.has(row.account_blind_id)) {
        continue;
      }
      const m = mergedByBucket.get(row.bucket_id) ?? new Map<string, number>();
      m.set(row.account_blind_id, row.allocated_ppm);
      mergedByBucket.set(row.bucket_id, m);
    }
    const touchedBuckets = new Set<string>();
    for (const p of effectivePolicies) {
      if (activeAuthSet.size > 0 && !activeAuthSet.has(p.accountBlindId)) {
        continue;
      }
      const m = mergedByBucket.get(p.bucketId) ?? new Map<string, number>();
      m.set(p.accountBlindId, p.allocatedPpm);
      mergedByBucket.set(p.bucketId, m);
      touchedBuckets.add(p.bucketId);
    }
    for (const bucketId of touchedBuckets) {
      const m = mergedByBucket.get(bucketId);
      if (!m) continue;
      let totalAllocated = 0;
      for (const v of m.values()) {
        totalAllocated += v;
      }
      if (totalAllocated > 1_000_000) {
        return dashboardJson(
          {
            error: "allocated_sum_exceeds_pool",
            bucketId,
            totalAllocatedPpm: totalAllocated,
            serverTimeMs: nowMs,
          },
          400,
        );
      }
    }

    const effectiveMode = parsed.data.effectiveMode ?? "immediate";
    const currentResetByBucket = new Map<string, number>();
    if (effectiveMode === "next_window") {
      const doLiveResp = await getFamilyHubStub(env, member.familyId)
        .fetch("https://do.internal/internal/live-state", { method: "GET" })
        .catch(() => null);
      if (doLiveResp?.ok) {
        const live = (await doLiveResp.json()) as {
          liveLedger?: Array<{ bucketId: string; windowResetAtMs: number }>;
        };
        for (const r of live.liveLedger ?? []) {
          const prev = currentResetByBucket.get(r.bucketId) ?? 0;
          if (r.windowResetAtMs > prev) {
            currentResetByBucket.set(r.bucketId, r.windowResetAtMs);
          }
        }
      }
    }

    const buildV82PolicyStmts = (): D1PreparedStatement[] => {
      const stmts: D1PreparedStatement[] = effectivePolicies.map((p) => {
        const effTailBurst =
          p.tailBurstMaxPpm !== undefined
            ? p.tailBurstMaxPpm
            : p.allocatedPpm <= 0
              ? 0
              : Math.max(p.burstMaxPpm, DEFAULT_TAIL_BURST_MAX_PPM);
        const effTailFloor =
          p.tailPoolFloorPpm !== undefined
            ? p.tailPoolFloorPpm
            : DEFAULT_TAIL_POOL_FLOOR_PPM;
        const effTailMins =
          p.tailWindowMinutes !== undefined
            ? p.tailWindowMinutes
            : defaultTailWindowMinutes(p.bucketId);
        const mode = inferSeatAllocationMode(p.allocatedPpm, p.allocationMode);
        const ex = existingByAcctBucket.get(`${p.accountBlindId}|${p.bucketId}`);
        const bucketResetMs = currentResetByBucket.get(p.bucketId) ?? 0;
        const shouldStageNextWindow =
          effectiveMode === "next_window" &&
          ex !== undefined &&
          p.allocatedPpm < ex.allocatedPpm &&
          bucketResetMs > nowMs;

        if (shouldStageNextWindow) {
          return env.DB.prepare(
            `UPDATE member_quota_policies
             SET pending_allocated_ppm = ?,
                 pending_burst_max_ppm = ?,
                 pending_allocation_mode = ?,
                 pending_effective_after_reset_ms = ?,
                 updated_at_ms = ?
             WHERE family_id = ? AND account_blind_id = ? AND bucket_id = ?`,
          ).bind(
            p.allocatedPpm,
            p.burstMaxPpm,
            mode,
            bucketResetMs,
            nowMs,
            member.familyId,
            p.accountBlindId,
            p.bucketId,
          );
        }

        return env.DB.prepare(
          `INSERT INTO member_quota_policies (
             family_id, account_blind_id, bucket_id, allocated_ppm, allocation_mode,
             burst_max_ppm, elastic_freeze_floor_ppm,
             tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes,
             pending_allocated_ppm, pending_burst_max_ppm,
             pending_allocation_mode, pending_effective_after_reset_ms,
             hard_block_enabled, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?)
           ON CONFLICT(family_id, account_blind_id, bucket_id) DO UPDATE SET
             allocated_ppm = excluded.allocated_ppm,
             allocation_mode = excluded.allocation_mode,
             burst_max_ppm = excluded.burst_max_ppm,
             elastic_freeze_floor_ppm = excluded.elastic_freeze_floor_ppm,
             tail_burst_max_ppm = excluded.tail_burst_max_ppm,
             tail_pool_floor_ppm = excluded.tail_pool_floor_ppm,
             tail_window_minutes = excluded.tail_window_minutes,
             pending_allocated_ppm = NULL,
             pending_burst_max_ppm = NULL,
             pending_allocation_mode = NULL,
             pending_effective_after_reset_ms = NULL,
             hard_block_enabled = excluded.hard_block_enabled,
             updated_at_ms = excluded.updated_at_ms`,
        ).bind(
          member.familyId,
          p.accountBlindId,
          p.bucketId,
          p.allocatedPpm,
          mode,
          p.burstMaxPpm,
          p.elasticFreezeFloorPpm,
          effTailBurst,
          effTailFloor,
          effTailMins,
          p.hardBlockEnabled ? 1 : 0,
          nowMs,
        );
      });
      stmts.push(
        env.DB.prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        ).bind(member.familyId),
      );
      return stmts;
    };

    const buildV8PolicyStmts = (): D1PreparedStatement[] => {
      const stmts: D1PreparedStatement[] = effectivePolicies.map((p) => {
        const effTailBurst =
          p.tailBurstMaxPpm !== undefined
            ? p.tailBurstMaxPpm
            : p.allocatedPpm <= 0
              ? 0
              : Math.max(p.burstMaxPpm, DEFAULT_TAIL_BURST_MAX_PPM);
        const effTailFloor =
          p.tailPoolFloorPpm !== undefined
            ? p.tailPoolFloorPpm
            : DEFAULT_TAIL_POOL_FLOOR_PPM;
        const effTailMins =
          p.tailWindowMinutes !== undefined
            ? p.tailWindowMinutes
            : defaultTailWindowMinutes(p.bucketId);
        return env.DB.prepare(
          `INSERT INTO member_quota_policies (
             family_id, account_blind_id, bucket_id, allocated_ppm,
             burst_max_ppm, elastic_freeze_floor_ppm,
             tail_burst_max_ppm, tail_pool_floor_ppm, tail_window_minutes,
             hard_block_enabled, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(family_id, account_blind_id, bucket_id) DO UPDATE SET
             allocated_ppm = excluded.allocated_ppm,
             burst_max_ppm = excluded.burst_max_ppm,
             elastic_freeze_floor_ppm = excluded.elastic_freeze_floor_ppm,
             tail_burst_max_ppm = excluded.tail_burst_max_ppm,
             tail_pool_floor_ppm = excluded.tail_pool_floor_ppm,
             tail_window_minutes = excluded.tail_window_minutes,
             hard_block_enabled = excluded.hard_block_enabled,
             updated_at_ms = excluded.updated_at_ms`,
        ).bind(
          member.familyId,
          p.accountBlindId,
          p.bucketId,
          p.allocatedPpm,
          p.burstMaxPpm,
          p.elasticFreezeFloorPpm,
          effTailBurst,
          effTailFloor,
          effTailMins,
          p.hardBlockEnabled ? 1 : 0,
          nowMs,
        );
      });
      stmts.push(
        env.DB.prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        ).bind(member.familyId),
      );
      return stmts;
    };

    try {
      await env.DB.batch(buildV82PolicyStmts());
    } catch (err0) {
      if (!isMissingSchemaError(err0)) throw err0;
      try {
        await env.DB.batch(buildV8PolicyStmts());
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        const legacyStmts: D1PreparedStatement[] = effectivePolicies.map((p) =>
          env.DB.prepare(
            `INSERT INTO member_quota_policies (
               family_id, account_blind_id, bucket_id, allocated_ppm,
               burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(family_id, account_blind_id, bucket_id) DO UPDATE SET
               allocated_ppm = excluded.allocated_ppm,
               burst_max_ppm = excluded.burst_max_ppm,
               elastic_freeze_floor_ppm = excluded.elastic_freeze_floor_ppm,
               hard_block_enabled = excluded.hard_block_enabled,
               updated_at_ms = excluded.updated_at_ms`,
          ).bind(
            member.familyId,
            p.accountBlindId,
            p.bucketId,
            p.allocatedPpm,
            p.burstMaxPpm,
            p.elasticFreezeFloorPpm,
            p.hardBlockEnabled ? 1 : 0,
            nowMs,
          ),
        );
        legacyStmts.push(
          env.DB.prepare(
            `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
          ).bind(member.familyId),
        );
        await env.DB.batch(legacyStmts);
      }
    }
    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();
    const newRevision = revRow?.policy_revision ?? 1;

    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "policies_updated",
      targetId: Array.from(touchedBuckets).join(","),
      policyRevision: newRevision,
      occurredAtMs: nowMs,
    });

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: newRevision,
      reason: "policy_updated",
    });

    const syncReceipt = await queryPolicySyncReceipt(
      env.DB,
      member.familyId,
      newRevision,
    );

    return dashboardJson({
      ok: true,
      policyRevision: newRevision,
      effectiveMode,
      syncReceipt,
      serverTimeMs: nowMs,
    });
  }

  // 6b. Historical Adjustment Dry-Run Preview & Idempotent Batch Apply (Section 5)
  if (method === "POST" && path === "/api/v1/dashboard/adjustments/preview") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = HistoricalAdjustmentPreviewRequestSchema.safeParse(
      parsedMutationData ?? {},
    );
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_adjustment_preview_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const preview = await previewHistoricalAdjustments(env.DB, {
      familyId: member.familyId,
      reasonKind: parsed.data.reasonKind,
      bucketIds: parsed.data.bucketIds,
      fromMs: parsed.data.fromMs,
      toMs: parsed.data.toMs,
    });
    return dashboardJson({
      ok: true,
      ...preview,
      serverTimeMs: nowMs,
    });
  }

  if (method === "POST" && path === "/api/v1/dashboard/adjustments/apply") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = HistoricalAdjustmentApplyRequestSchema.safeParse(
      parsedMutationData,
    );
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_adjustment_apply_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const applied = await applyHistoricalAdjustments(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      adjustmentBatchId: parsed.data.adjustmentBatchId.trim().toLowerCase(),
      previewHash: parsed.data.previewHash.trim().toLowerCase(),
      reasonKind: parsed.data.reasonKind,
      bucketIds: parsed.data.bucketIds,
      fromMs: parsed.data.fromMs,
      toMs: parsed.data.toMs,
      nowMs,
    });
    if (!applied.ok) {
      return dashboardJson(
        { error: applied.error, serverTimeMs: nowMs },
        applied.status,
      );
    }
    if (!applied.alreadyApplied) {
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "historical_adjustment_applied",
        targetId: applied.adjustmentBatchId,
        occurredAtMs: nowMs,
      });
    }
    return dashboardJson({
      ...applied,
      serverTimeMs: nowMs,
    });
  }

  // 7. Enrollment Code Management (`U32`): `POST /api/v1/dashboard/enroll-code`,
  //    `GET /api/v1/dashboard/enrollment-codes`, `DELETE /api/v1/dashboard/enrollment-codes/:codeHash`
  if (method === "POST" && path === "/api/v1/dashboard/enroll-code") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardEnrollCodeCreateSchema.safeParse(
      parsedMutationData ?? {},
    );
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_enroll_code_options", serverTimeMs: nowMs },
        400,
      );
    }
    if (parsed.data.boundAccountBlindId) {
      const acct = await env.DB.prepare(
        `SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
      )
        .bind(member.familyId, parsed.data.boundAccountBlindId)
        .first<{ account_blind_id: string }>();
      if (!acct) {
        return dashboardJson(
          { error: "member_not_found", serverTimeMs: nowMs },
          404,
        );
      }
    }
    const codes = await issueOneTimeEnrollmentCodes(
      env.DB,
      member.familyId,
      nowMs,
      parsed.data,
    );
    const first = codes[0]!;
    return dashboardJson({
      enrollmentCode: first.enrollmentCode,
      codeHash: first.codeHash,
      expiresAtMs: first.expiresAtMs,
      boundAccountBlindId: first.boundAccountBlindId,
      codes,
      serverTimeMs: nowMs,
    });
  }

  if (method === "GET" && path === "/api/v1/dashboard/enrollment-codes") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const codes = await listEnrollmentCodes(env.DB, member.familyId, nowMs);
    return dashboardJson({ serverTimeMs: nowMs, codes });
  }

  const enrollCodeMatch = path.match(
    /^\/api\/v1\/dashboard\/enrollment-codes\/([0-9a-f]{64})$/i,
  );
  if (enrollCodeMatch && method === "DELETE") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const codeHash = enrollCodeMatch[1]!.toLowerCase();
    const res = await revokeEnrollmentCode(env.DB, member.familyId, codeHash, nowMs);
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "enroll_code_revoked",
      targetId: codeHash.slice(0, 16),
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, revoked: true, serverTimeMs: nowMs });
  }

  // 8. Voting Settings: `GET|PUT /api/v1/dashboard/voting-settings` (`B-23`)
  if (method === "GET" && path === "/api/v1/dashboard/voting-settings") {
    const settings = await getFamilyVotingSettings(env.DB, member.familyId);
    return dashboardJson({ serverTimeMs: nowMs, ...settings });
  }

  if (method === "PUT" && path === "/api/v1/dashboard/voting-settings") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardVotingSettingsSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_voting_settings", serverTimeMs: nowMs },
        400,
      );
    }
    const updated = await updateFamilyVotingSettings(
      env.DB,
      member.familyId,
      parsed.data,
    );
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "voting_settings_updated",
      targetId: `${updated.votingQuorumMode}:${updated.votingTtlMinutes}m`,
      policyRevision: updated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: updated.policyRevision,
      reason: "policy_updated",
    });
    return dashboardJson({ ok: true, ...updated, serverTimeMs: nowMs });
  }

  // 9. `GET|POST /api/v1/dashboard/grants` + `POST /api/v1/dashboard/grants/:grantId/withdraw`
  if (method === "GET" && path === "/api/v1/dashboard/grants") {
    if (member.role !== "admin") {
      if (member.accessPolicy === "restricted") {
        return dashboardJson(
          { error: "account_not_authorized", serverTimeMs: nowMs },
          403,
        );
      }
      if (!member.accountBlindId || member.accessPolicy !== "authorized") {
        return dashboardJson({
          serverTimeMs: nowMs,
          requiresAuthorizedSeatClaim: true,
          grants: [],
        });
      }
    }
    const grants = await listGrantsWithVotes(env.DB, {
      familyId: member.familyId,
      viewerAccountBlindId: member.accountBlindId || null,
      pendingOnly: false,
      nowMs,
    });
    return dashboardJson({
      serverTimeMs: nowMs,
      requiresAuthorizedSeatClaim: false,
      grants,
    });
  }

  const grantWithdrawMatch = path.match(
    /^\/api\/v1\/dashboard\/grants\/([0-9a-f-]{36})\/withdraw$/i,
  );
  if (grantWithdrawMatch && method === "POST") {
    if (
      member.role !== "admin" &&
      (member.accessPolicy !== "authorized" || !member.accountBlindId)
    ) {
      return dashboardJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }
    const grantId = grantWithdrawMatch[1]!.toLowerCase();
    const withdrawRes = await withdrawMajorityGrant(env.DB, {
      familyId: member.familyId,
      grantId,
      allowedAccountBlindIds: member.accountBlindId
        ? [member.accountBlindId]
        : [],
      isAdmin: member.role === "admin",
      nowMs,
    });
    if (!withdrawRes.ok) {
      return dashboardJson(
        { error: withdrawRes.errorCode, serverTimeMs: nowMs },
        withdrawRes.status,
      );
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "grant_withdrawn",
      targetId: grantId,
      occurredAtMs: nowMs,
    });
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      reloadPolicy: true,
      audience: { kind: "authorized_or_admin" },
      frame: { type: "GRANT_DECIDED", grant: withdrawRes.grant },
    });
    await dispatchWebhookWithContext(env, ctx, {
      eventType: "grant_decided",
      severity: "info",
      familyId: member.familyId,
      bucketId: withdrawRes.grant.bucketId,
      grantStatus: "withdrawn",
      extraPct: Math.round(withdrawRes.grant.extraPpm / 10_000),
      occurredAtMs: nowMs,
    });
    return dashboardJson({
      ok: true,
      grant: withdrawRes.grant,
      serverTimeMs: nowMs,
    });
  }

  if (method === "POST" && path === "/api/v1/dashboard/grants") {
    const parsed = DashboardGrantActionSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_grant_payload", serverTimeMs: nowMs },
        400,
      );
    }

    if (parsed.data.op === "request") {
      if (member.role !== "admin") {
        if (member.accessPolicy !== "authorized" || !member.accountBlindId) {
          return dashboardJson(
            { error: "account_not_authorized", serverTimeMs: nowMs },
            403,
          );
        }
        if (parsed.data.accountBlindId !== member.accountBlindId) {
          return dashboardJson(
            {
              error: "cannot_request_grant_for_other_member",
              serverTimeMs: nowMs,
            },
            403,
          );
        }
      }
      const onlineMembers = await fetchOnlineMembersFromDo(env, member.familyId);
      const grantId = (parsed.data.grantId ?? crypto.randomUUID()).toLowerCase();
      const createRes = await createMajorityGrant(env.DB, {
        grantId,
        familyId: member.familyId,
        accountBlindId: parsed.data.accountBlindId,
        bucketId: parsed.data.bucketId,
        windowResetAtMs: parsed.data.windowResetAtMs,
        extraPpm: parsed.data.extraPpm,
        e2eeReasonBlob: parsed.data.e2eeReasonBlob ?? null,
        nowMs,
        onlineAccountBlindIds: onlineMembers,
      });
      if (!createRes.ok) {
        return dashboardJson(
          { error: createRes.errorCode, serverTimeMs: nowMs },
          createRes.status,
        );
      }

      const created = createRes.grant;
      if (createRes.autoApproved) {
        await broadcastDoEvent(env, {
          familyId: member.familyId,
          reloadPolicy: true,
          audience: { kind: "authorized_or_admin" },
          frame: { type: "GRANT_DECIDED", grant: created },
        });
        if (createRes.policyRevision !== null) {
          await notifyDoPolicyUpdated(env, {
            familyId: member.familyId,
            policyRevision: createRes.policyRevision,
            reason: "grant_decided",
            grantId,
            accountBlindId: created.accountBlindId,
            bucketId: created.bucketId,
            extraPpm: created.extraPpm,
          });
        }
        await dispatchWebhookWithContext(env, ctx, {
          eventType: "grant_decided",
          severity: "info",
          familyId: member.familyId,
          bucketId: created.bucketId,
          grantStatus: "approved",
          extraPct: Math.round(created.extraPpm / 10_000),
          occurredAtMs: nowMs,
        });
      } else {
        await broadcastDoEvent(env, {
          familyId: member.familyId,
          reloadPolicy: true,
          audience: { kind: "authorized_or_admin" },
          frame: { type: "GRANT_REQUEST_CREATED", grant: created },
        });
        await dispatchWebhookWithContext(env, ctx, {
          eventType: "grant_created",
          severity: "info",
          familyId: member.familyId,
          bucketId: created.bucketId,
          extraPct: Math.round(created.extraPpm / 10_000),
          approveCount: created.approveCount,
          requiredApprovals: created.requiredApprovals,
          occurredAtMs: nowMs,
        });
      }

      return dashboardJson(
        {
          ok: true,
          grantId,
          status: created.status,
          approveCount: created.approveCount,
          requiredApprovals: created.requiredApprovals,
          eligibleVoterCount: created.eligibleVoterCount,
          serverTimeMs: nowMs,
        },
        201,
      );
    }

    if (parsed.data.op === "vote") {
      if (
        member.role !== "admin" &&
        (member.accessPolicy !== "authorized" || !member.accountBlindId)
      ) {
        return dashboardJson(
          { error: "account_not_authorized", serverTimeMs: nowMs },
          403,
        );
      }
      if (!member.accountBlindId) {
        return dashboardJson(
          { error: "seat_claim_required", serverTimeMs: nowMs },
          403,
        );
      }
      const voteRes = await castMajorityGrantVote(env.DB, {
        familyId: member.familyId,
        grantId: parsed.data.grantId.toLowerCase(),
        voterAccountBlindId: member.accountBlindId,
        vote: parsed.data.vote,
        nowMs,
      });
      if (!voteRes.ok) {
        return dashboardJson(
          { error: voteRes.errorCode, serverTimeMs: nowMs },
          voteRes.status,
        );
      }
      if (voteRes.newlyDecided) {
        await broadcastDoEvent(env, {
          familyId: member.familyId,
          reloadPolicy: true,
          audience: { kind: "authorized_or_admin" },
          frame: { type: "GRANT_DECIDED", grant: voteRes.grant },
        });
        if (
          voteRes.newlyDecided === "approved" &&
          voteRes.policyRevision !== null
        ) {
          await notifyDoPolicyUpdated(env, {
            familyId: member.familyId,
            policyRevision: voteRes.policyRevision,
            reason: "grant_decided",
            grantId: voteRes.grant.grantId,
            accountBlindId: voteRes.grant.accountBlindId,
            bucketId: voteRes.grant.bucketId,
            extraPpm: voteRes.grant.extraPpm,
          });
        }
        await dispatchWebhookWithContext(env, ctx, {
          eventType: "grant_decided",
          severity: "info",
          familyId: member.familyId,
          bucketId: voteRes.grant.bucketId,
          grantStatus: voteRes.newlyDecided,
          extraPct: Math.round(voteRes.grant.extraPpm / 10_000),
          occurredAtMs: nowMs,
        });
      } else {
        await broadcastDoEvent(env, {
          familyId: member.familyId,
          reloadPolicy: true,
          audience: { kind: "authorized_or_admin" },
          frame: { type: "GRANT_VOTE_UPDATED", grant: voteRes.grant },
        });
      }
      return dashboardJson({
        ok: true,
        grant: voteRes.grant,
        policyRevision: voteRes.policyRevision,
        serverTimeMs: nowMs,
      });
    }

    if (parsed.data.op === "withdraw") {
      if (
        member.role !== "admin" &&
        (member.accessPolicy !== "authorized" || !member.accountBlindId)
      ) {
        return dashboardJson(
          { error: "account_not_authorized", serverTimeMs: nowMs },
          403,
        );
      }
      const withdrawRes = await withdrawMajorityGrant(env.DB, {
        familyId: member.familyId,
        grantId: parsed.data.grantId.toLowerCase(),
        allowedAccountBlindIds: member.accountBlindId
          ? [member.accountBlindId]
          : [],
        isAdmin: member.role === "admin",
        nowMs,
      });
      if (!withdrawRes.ok) {
        return dashboardJson(
          { error: withdrawRes.errorCode, serverTimeMs: nowMs },
          withdrawRes.status,
        );
      }
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "grant_withdrawn",
        targetId: withdrawRes.grant.grantId,
        occurredAtMs: nowMs,
      });
      await broadcastDoEvent(env, {
        familyId: member.familyId,
        reloadPolicy: true,
        audience: { kind: "authorized_or_admin" },
        frame: { type: "GRANT_DECIDED", grant: withdrawRes.grant },
      });
      return dashboardJson({
        ok: true,
        grant: withdrawRes.grant,
        serverTimeMs: nowMs,
      });
    }

    // `op === "decide"` -> Admin direct override with B-23 `.toLowerCase()`, terminal-state guard,
    // `GRANT_DECIDED` broadcast, audit event, and webhook trigger!
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }

    const decideRes = await adminDecideGrant(env.DB, {
      familyId: member.familyId,
      grantId: parsed.data.grantId.toLowerCase(),
      decision: parsed.data.decision,
      nowMs,
    });
    if (!decideRes.ok) {
      return dashboardJson(
        { error: decideRes.errorCode, serverTimeMs: nowMs },
        decideRes.status,
      );
    }

    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "grant_admin_decided",
      targetId: decideRes.grant.grantId,
      policyRevision: decideRes.policyRevision,
      occurredAtMs: nowMs,
    });

    await broadcastDoEvent(env, {
      familyId: member.familyId,
      reloadPolicy: true,
      audience: { kind: "authorized_or_admin" },
      frame: { type: "GRANT_DECIDED", grant: decideRes.grant },
    });

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: decideRes.policyRevision,
      reason: "grant_decided",
      grantId: decideRes.grant.grantId,
      accountBlindId: decideRes.grant.accountBlindId,
      bucketId: decideRes.grant.bucketId,
      extraPpm:
        parsed.data.decision === "approved" ? decideRes.grant.extraPpm : 0,
    });

    await dispatchWebhookWithContext(env, ctx, {
      eventType: "grant_decided",
      severity: "info",
      familyId: member.familyId,
      bucketId: decideRes.grant.bucketId,
      grantStatus: parsed.data.decision,
      extraPct: Math.round(decideRes.grant.extraPpm / 10_000),
      occurredAtMs: nowMs,
    });

    return dashboardJson({
      ok: true,
      grantId: decideRes.grant.grantId,
      decision: parsed.data.decision,
      policyRevision: decideRes.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  // 10. Cooperative Slot Queue (Dashboard API): `GET|POST /api/v1/dashboard/slot-queue` (`B-35`)
  if (method === "GET" && path === "/api/v1/dashboard/slot-queue") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }
    const stub = getFamilyHubStub(env, member.familyId);
    const qs = member.accountBlindId
      ? `?viewerAccountBlindId=${encodeURIComponent(member.accountBlindId)}`
      : "";
    const doResp = await stub.fetch(
      `https://do.internal/internal/slot-queue${qs}`,
      { method: "GET" },
    );
    const data = await doResp.json();
    return dashboardJson(data, doResp.status);
  }

  if (method === "POST" && path === "/api/v1/dashboard/slot-queue") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const parsed = SlotQueueActionSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_slot_queue_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const stub = getFamilyHubStub(env, member.familyId);
    const doResp = await stub.fetch("https://do.internal/internal/slot-queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familyId: member.familyId,
        actorAccountBlindId: member.accountBlindId,
        actorIsAdmin: member.role === "admin",
        action: parsed.data,
      } satisfies InternalSlotQueueRequest),
    });
    const data = await doResp.json();
    return dashboardJson(data, doResp.status);
  }

  // 11. `GET /api/v1/dashboard/events` (Owner / Admin ONLY, composite cursor + filters `B-26`)
  if (method === "GET" && path === "/api/v1/dashboard/events") {
    if (member.role !== "admin") {
      return dashboardJson(
        { error: "owner_key_required", serverTimeMs: nowMs },
        403,
      );
    }
    const beforeParam = url.searchParams.get("beforeMinuteMs");
    const beforeEventId = url.searchParams.get("beforeEventId")?.trim() || null;
    const accountBlindId =
      url.searchParams.get("accountBlindId")?.trim().toLowerCase() || null;
    const bucketId = url.searchParams.get("bucketId")?.trim() || null;
    const fromParam = url.searchParams.get("fromMs");
    const toParam = url.searchParams.get("toMs");
    const limitParam = Number(url.searchParams.get("limit") ?? "25");

    const beforeMs =
      beforeParam !== null && /^\d+$/.test(beforeParam)
        ? Number(beforeParam)
        : null;
    const fromMs =
      fromParam !== null && /^\d+$/.test(fromParam) ? Number(fromParam) : null;
    const toMs =
      toParam !== null && /^\d+$/.test(toParam) ? Number(toParam) : null;

    const page = await queryDashboardEventsPage(
      env.DB,
      member.familyId,
      beforeMs,
      Number.isFinite(limitParam) ? limitParam : 25,
      {
        beforeEventId:
          beforeEventId && /^[0-9a-f]{64}$/.test(beforeEventId)
            ? beforeEventId
            : null,
        accountBlindId:
          accountBlindId && /^[0-9a-f]{64}$/.test(accountBlindId)
            ? accountBlindId
            : null,
        bucketId,
        fromMs,
        toMs,
      },
    );
    return dashboardJson({
      serverTimeMs: nowMs,
      ...page,
    });
  }

  // 12. Dual-Key Setup & Rotation (`B-17`): `POST /api/v1/dashboard/v2-keys`,
  //     `POST /api/v1/dashboard/keys/rotate`, `GET /api/v1/dashboard/keys/versions`
  if (method === "POST" && path === "/api/v1/dashboard/v2-keys") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardV2KeysSetupSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_v2_keys_payload", serverTimeMs: nowMs },
        400,
      );
    }
    if (await getFamilyV2Keys(env.DB, member.familyId)) return dashboardJson({ error: "keys_already_configured" }, 409);
    await upsertFamilyV2Keys(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: member.familyId,
      ...parsed.data,
      nowMs,
    });
    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: revRow?.policy_revision ?? 1,
      reason: "v2_keys_updated",
    });
    return dashboardJson({
      ok: true,
      keyVersion: parsed.data.keyVersion,
      serverTimeMs: nowMs,
    });
  }

  if (method === "POST" && path === "/api/v1/dashboard/keys/rotate") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardKeysRotateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_key_rotation_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const prior = await getFamilyV2Keys(env.DB, member.familyId);
    if (!prior || parsed.data.previousKeyVersion !== prior.key_version ||
        prior.admin_public_key_spki_b64 !== parsed.data.adminPublicKeySpkiB64) {
      return dashboardJson({ error: "key_version_conflict" }, 409);
    }
    const rotated = await rotateFamilyV2Keys(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: member.familyId,
      ...parsed.data,
      nowMs,
    });
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "keys_rotated",
      targetId: `v${rotated.keyVersion}`,
      policyRevision: rotated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: rotated.policyRevision,
      reason: "v2_keys_updated",
    });
    return dashboardJson({
      ok: true,
      keyVersion: rotated.keyVersion,
      revokedSessions: rotated.revokedSessions,
      policyRevision: rotated.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  if (method === "POST" && path === "/api/v1/dashboard/keys/rotate-epoch") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardKeysRotateEpochSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_key_epoch_rotation_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const prior = await getFamilyV2Keys(env.DB, member.familyId);
    if (
      !prior ||
      parsed.data.previousKeyVersion !== prior.key_version ||
      prior.admin_public_key_spki_b64 !== parsed.data.adminPublicKeySpkiB64
    ) {
      return dashboardJson({ error: "key_version_conflict", serverTimeMs: nowMs }, 409);
    }
    const wrappedEpochKeyBlob =
      parsed.data.wrappedEpochKeyBlob ?? parsed.data.wrappedDataKeyBlob!;
    const wrappedPrevEpochKeyBlob =
      parsed.data.wrappedPrevEpochKeyBlob ??
      parsed.data.wrappedPrevEpochBlob ??
      null;
    const rotated = await rotateFamilyKeyEpoch(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: member.familyId,
      rotatedByBlindId: member.accountBlindId || null,
      previousKeyVersion: parsed.data.previousKeyVersion,
      wrappedEpochKeyBlob,
      wrappedPrevEpochKeyBlob,
      memberAuthProofHex: parsed.data.memberAuthProofHex,
      ownerAuthProofHex: parsed.data.ownerAuthProofHex,
      adminPublicKeySpkiB64: parsed.data.adminPublicKeySpkiB64,
      wrappedAdminPrivateKeyBlob: parsed.data.wrappedAdminPrivateKeyBlob,
      wrappedFamilyKeyForOwnerBlob: parsed.data.wrappedFamilyKeyForOwnerBlob,
      ownerEcdhPublicJwk: parsed.data.ownerEcdhPublicJwk,
      reason: parsed.data.reason,
      nowMs,
    });
    if (!rotated.ok) {
      return dashboardJson(
        { error: rotated.errorCode, serverTimeMs: nowMs },
        rotated.status,
      );
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "key_epoch_rotated",
      targetId: `epoch:${rotated.epoch}:v${rotated.keyVersion}`,
      policyRevision: rotated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: rotated.policyRevision,
      reason: "v2_keys_updated",
    });
    return dashboardJson({
      ok: true,
      keyVersion: rotated.keyVersion,
      epoch: rotated.epoch,
      revokedSessions: rotated.revokedSessions,
      policyRevision: rotated.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  if (method === "GET" && path === "/api/v1/dashboard/keys/versions") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const versions = await listFamilyKeyVersions(env.DB, member.familyId);
    return dashboardJson({ serverTimeMs: nowMs, versions });
  }

  // 13. `GET /api/v1/dashboard/owner/models` (STRICT Owner / Admin ONLY, multi-device v2!)
  if (method === "GET" && path === "/api/v1/dashboard/owner/models") {
    if (member.role !== "admin") {
      return dashboardJson(
        { error: "owner_key_required", serverTimeMs: nowMs },
        403,
      );
    }
    const scopeParam = url.searchParams.get("scope");
    const scopeType =
      scopeParam === "window" || scopeParam === "daily" ? scopeParam : undefined;
    const modelsData = await queryOwnerSealedModels(
      env.DB,
      member.familyId,
      scopeType,
    );
    return dashboardJson({
      serverTimeMs: nowMs,
      ...modelsData,
    });
  }

  // 14. `POST /api/v1/dashboard/member-pin` (Admin sets 6-digit personal Web PIN, PBKDF2-SHA256)
  // P1-13 Fix: Writes `admin_audit_events` AND revokes active web sessions & dashboard WSs for that member!
  if (method === "POST" && path === "/api/v1/dashboard/member-pin") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardMemberPinSetSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson({ error: "invalid_pin_payload", serverTimeMs: nowMs }, 400);
    }
    await setMemberPinHash(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: member.familyId,
      accountBlindId: parsed.data.accountBlindId,
      memberPin: parsed.data.memberPin,
      nowMs,
    });
    const revokedSessions = await revokeFamilySessions(
      env.DB,
      member.familyId,
      parsed.data.accountBlindId,
    );
    await disconnectDashboardSessions(
      env,
      member.familyId,
      parsed.data.accountBlindId,
    );
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "member_pin_updated",
      targetId: parsed.data.accountBlindId,
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, revokedSessions, serverTimeMs: nowMs });
  }

  // 15. `POST /api/v1/dashboard/seat-claim` (Member claims seat with 6-digit PIN + 5-fail lockout `B-04`)
  if (method === "POST" && path === "/api/v1/dashboard/seat-claim") {
    const parsed = DashboardSeatClaimSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson({ error: "invalid_claim_payload", serverTimeMs: nowMs }, 400);
    }
    const claimRes = await claimWebMemberSessionWithPin(
      env.DB,
      env,
      {
        familyId: member.familyId,
        accountBlindId: parsed.data.accountBlindId,
        memberPin: parsed.data.memberPin,
        nowMs,
      },
    );
    if (!claimRes.ok) {
      return dashboardJson(
        {
          error: claimRes.errorCode,
          ...(claimRes.retryAfterSec !== undefined
            ? { retryAfterSec: claimRes.retryAfterSec }
            : {}),
          serverTimeMs: nowMs,
        },
        claimRes.status,
        claimRes.retryAfterSec !== undefined
          ? { "Retry-After": String(claimRes.retryAfterSec) }
          : undefined,
      );
    }
    return dashboardJson({ ...claimRes, serverTimeMs: nowMs });
  }

  // 16. `POST /api/v1/dashboard/handoff/redeem`
  if (method === "POST" && path === "/api/v1/dashboard/handoff/redeem") {
    const parsed = DashboardHandoffRedeemSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_handoff_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const redeemRes = await redeemWebHandoffToken(
      env.DB,
      env.SERVER_ACCESS_PEPPER,
      {
        familyId: member.familyId,
        handoffToken: parsed.data.handoffToken,
        nowMs,
      },
    );
    if (!redeemRes.ok) {
      return dashboardJson(
        { error: redeemRes.errorCode, serverTimeMs: nowMs },
        redeemRes.status,
      );
    }
    return dashboardJson({ ...redeemRes, serverTimeMs: nowMs });
  }

  // 17. Standalone <=6-member E2EE Family Group Chat (Dashboard API, B-02/B-03/B-06)
  if (method === "GET" && path === "/api/v1/dashboard/chat/rooms") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    const data = await listChatRoomsForAccount(env.DB, {
      familyId: member.familyId,
      accountBlindId: member.accountBlindId || null,
      isAdmin: member.role === "admin",
    });
    return dashboardJson({ serverTimeMs: nowMs, ...data });
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/rooms") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const parsed = DashboardChatRoomCreateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_chat_room_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const roomId = (parsed.data.roomId ?? crypto.randomUUID()).toLowerCase();
    const res = await createChatRoomInD1(env.DB, {
      familyId: member.familyId,
      roomId,
      creatorAccountBlindId: member.accountBlindId,
      e2eeRoomNameBlob: parsed.data.e2eeRoomNameBlob,
      memberAccountBlindIds: parsed.data.memberAccountBlindIds,
      isDefaultFamilyRoom: parsed.data.isDefaultFamilyRoom,
      roomKeyWraps: parsed.data.roomKeyWraps,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return dashboardJson(
      {
        ok: true,
        roomId: res.roomId,
        keyVersion: res.keyVersion,
        memberAccountBlindIds: res.memberAccountBlindIds,
        serverTimeMs: nowMs,
      },
      201,
    );
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/rooms/members") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const parsed =
      DashboardChatRoomMembersUpdateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_chat_member_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const res = await updateChatRoomMemberInD1(env.DB, {
      familyId: member.familyId,
      roomId: parsed.data.roomId.toLowerCase(),
      op: parsed.data.op,
      accountBlindId: parsed.data.accountBlindId,
      actorAccountBlindId: member.accountBlindId,
      actorIsAdmin: member.role === "admin",
      expectedKeyVersion: parsed.data.expectedKeyVersion,
      roomKeyWraps: parsed.data.roomKeyWraps,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return dashboardJson({
      ok: true,
      keyVersion: res.keyVersion,
      serverTimeMs: nowMs,
    });
  }

  const chatRoomRekeyMatch = path.match(
    /^\/api\/v1\/dashboard\/chat\/rooms\/([0-9a-f-]{36})\/rekey$/i,
  );
  if (chatRoomRekeyMatch && method === "POST") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const roomId = chatRoomRekeyMatch[1]!.toLowerCase();
    const parsed = DashboardChatRoomRekeySchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_chat_rekey_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const res = await rekeyChatRoomInD1(env.DB, {
      familyId: member.familyId,
      roomId,
      actorAccountBlindId: member.accountBlindId,
      actorIsAdmin: member.role === "admin",
      expectedKeyVersion: parsed.data.expectedKeyVersion,
      roomKeyWraps: parsed.data.roomKeyWraps,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      audience: {
        kind: "accounts",
        accountBlindIds: res.memberAccountBlindIds,
      },
      frame: {
        type: "CHAT_ROOM_REKEYED",
        roomId,
        keyVersion: res.keyVersion,
      },
    });
    return dashboardJson({
      ok: true,
      roomId,
      keyVersion: res.keyVersion,
      serverTimeMs: nowMs,
    });
  }

  if (method === "GET" && path === "/api/v1/dashboard/chat/messages") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    const roomId = (url.searchParams.get("roomId") ?? "").trim().toLowerCase();
    const limit = Number(url.searchParams.get("limit") ?? "50");
    if (!roomId) {
      return dashboardJson({ error: "room_id_required", serverTimeMs: nowMs }, 400);
    }
    const res = await listChatMessagesInD1(env.DB, {
      familyId: member.familyId,
      roomId,
      viewerAccountBlindId: member.accountBlindId || null,
      isAdmin: member.role === "admin",
      limit: Number.isFinite(limit) ? limit : 50,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return dashboardJson({
      serverTimeMs: nowMs,
      keyVersion: res.keyVersion,
      messages: res.messages,
    });
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/messages") {
    if (member.role !== "admin" && member.accessPolicy !== "authorized") {
      return dashboardJson(
        { error: "member_restricted", serverTimeMs: nowMs },
        403,
      );
    }
    if (!member.accountBlindId) {
      return dashboardJson(
        { error: "seat_claim_required", serverTimeMs: nowMs },
        403,
      );
    }
    const parsed =
      DashboardChatMessageCreateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_chat_message_payload", serverTimeMs: nowMs },
        400,
      );
    }
    // B-06: Accept optional `clientSentAtMs` within ±60s (and seamlessly support fixed `timeScope: "0"`)
    if (
      parsed.data.clientSentAtMs !== undefined &&
      Math.abs(nowMs - parsed.data.clientSentAtMs) > CLOCK_SKEW_MAX_MS
    ) {
      return dashboardJson(
        { error: "invalid_timestamp_drift", serverTimeMs: nowMs },
        400,
      );
    }
    const effectiveSentAtMs = parsed.data.clientSentAtMs ?? nowMs;
    const msgId = (parsed.data.msgId ?? crypto.randomUUID()).toLowerCase();
    const roomId = parsed.data.roomId.toLowerCase();
    const res = await insertChatMessageAndPrune(env.DB, {
      familyId: member.familyId,
      roomId,
      msgId,
      senderAccountBlindId: member.accountBlindId,
      keyVersion: parsed.data.keyVersion,
      msgKind: parsed.data.msgKind,
      e2eeBodyBlob: parsed.data.e2eeBodyBlob,
      sentAtMs: effectiveSentAtMs,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    // B-03: Deliver CHAT_MESSAGE_CREATED ONLY to room member sockets!
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      audience: {
        kind: "accounts",
        accountBlindIds: res.memberAccountBlindIds,
      },
      frame: {
        type: "CHAT_MESSAGE_CREATED",
        roomId,
        message: {
          msgId,
          roomId,
          senderAccountBlindId: member.accountBlindId,
          keyVersion: parsed.data.keyVersion,
          msgKind: parsed.data.msgKind,
          e2eeBodyBlob: parsed.data.e2eeBodyBlob,
          sentAtMs: effectiveSentAtMs,
        },
      },
    });
    return dashboardJson(
      { ok: true, msgId, sentAtMs: effectiveSentAtMs, serverTimeMs: nowMs },
      201,
    );
  }

  // 18. E2EE Family Lifecycle Ledger & Covenant: `GET|PUT /api/v1/dashboard/family-ledger`
  if (method === "GET" && path === "/api/v1/dashboard/family-ledger") {
    const blobs = await getFamilyLedgerBlobs(env.DB, member.familyId);
    return dashboardJson({
      familyId: member.familyId,
      ...blobs,
      serverTimeMs: nowMs,
    });
  }

  if (method === "PUT" && path === "/api/v1/dashboard/family-ledger") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardFamilyLedgerUpdateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_family_ledger_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const res = await updateFamilyLedgerBlobs(
      env.DB,
      member.familyId,
      parsed.data,
    );
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, 400);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "family_ledger_updated",
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  // 19. Dynamic Versioned Price Catalog (`B-44`): `GET|PUT /api/v1/dashboard/price-catalog`
  if (method === "GET" && path === "/api/v1/dashboard/price-catalog") {
    const data = await getPriceCatalogForFamily(env.DB, member.familyId);
    return dashboardJson({
      priceCatalogVersion: data.priceCatalogVersion,
      entries: data.entries,
      serverTimeMs: nowMs,
    });
  }

  if (method === "PUT" && path === "/api/v1/dashboard/price-catalog") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const famCountRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM families`,
    ).first<{ cnt: number }>();
    if (
      Number(famCountRow?.cnt ?? 0) > 1 &&
      accessAuth.authMode !== "admin_token"
    ) {
      return dashboardJson(
        {
          error: "site_admin_required_on_multi_family_hub",
          serverTimeMs: nowMs,
        },
        403,
      );
    }
    const parsed = DashboardPriceCatalogUpdateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_price_catalog_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const updated = await upsertPriceCatalogEntries(
      env.DB,
      member.familyId,
      parsed.data.entries,
    );
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "price_catalog_updated",
      targetId: `v${updated.priceCatalogVersion}`,
      policyRevision: updated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyAllFamiliesPolicyUpdated(env, "price_catalog_updated");
    return dashboardJson({
      ok: true,
      priceCatalogVersion: updated.priceCatalogVersion,
      policyRevision: updated.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  // 19b. 3-Tier ETag Live Pricing Sync (v0.6.0/v0.7.0): `POST /api/v1/dashboard/pricing-sync`
  if (method === "POST" && path === "/api/v1/dashboard/pricing-sync") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const famCountRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM families`,
    ).first<{ cnt: number }>();
    if (
      Number(famCountRow?.cnt ?? 0) > 1 &&
      accessAuth.authMode !== "admin_token"
    ) {
      return dashboardJson(
        {
          error: "site_admin_required_on_multi_family_hub",
          serverTimeMs: nowMs,
        },
        403,
      );
    }
    const parsed = DashboardPricingSyncSchema.safeParse(parsedMutationData ?? {});
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_pricing_sync_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const syncRes = await syncPricingCatalogWithD1(env, {
      force: parsed.data.force ?? true,
      source: parsed.data.source ?? "auto",
      familyId: member.familyId,
      nowMs,
    });
    if (syncRes.updated) {
      const revRow = await env.DB.prepare(
        `SELECT policy_revision FROM families WHERE family_id = ?`,
      )
        .bind(member.familyId)
        .first<{ policy_revision: number }>();
      await recordAdminAuditEvent(env.DB, {
        familyId: member.familyId,
        actorBlindId: member.accountBlindId || null,
        actionEnum: "price_catalog_synced",
        targetId: `${syncRes.source ?? "auto"}:${syncRes.syncedModelsCount}`,
        policyRevision: revRow?.policy_revision ?? 1,
        occurredAtMs: nowMs,
      });
      await notifyAllFamiliesPolicyUpdated(env, "price_catalog_updated");
    }
    return dashboardJson({
      ...syncRes,
      serverTimeMs: nowMs,
    });
  }

  // 19c. Dynamic Full-Pool USD Reference Baseline Calibration (v0.8.1):
  //      `GET|POST|PUT /api/v1/dashboard/pool-calibration`
  if (method === "GET" && path === "/api/v1/dashboard/pool-calibration") {
    const d1Summary = await queryDashboardSummary(env.DB, member.familyId, nowMs);
    return dashboardJson({
      ok: true,
      calibrations: d1Summary.calibrations,
      policyRevision: d1Summary.family?.policyRevision ?? 1,
      serverTimeMs: nowMs,
    });
  }

  if (
    (method === "POST" || method === "PUT") &&
    path === "/api/v1/dashboard/pool-calibration"
  ) {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardPoolCalibrationSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_calibration_payload", serverTimeMs: nowMs },
        400,
      );
    }

    const stub = getFamilyHubStub(env, member.familyId);
    const doResp = await stub.fetch("https://do.internal/internal/calibrate-pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familyId: member.familyId,
        op: parsed.data.op,
        bucketId: parsed.data.bucketId,
        fullPoolMicroUsd: parsed.data.fullPoolMicroUsd,
        preserveSamples: parsed.data.preserveSamples,
        actorBlindId: member.accountBlindId || null,
      }),
    });
    if (doResp.ok) {
      const payload = (await doResp.json()) as Record<string, unknown>;
      return dashboardJson({
        ...payload,
        serverTimeMs: nowMs,
      });
    }

    if (doResp.status !== 404) {
      const errJson = (await doResp.json().catch(() => null)) as
        | { error?: string }
        | null;
      return dashboardJson(
        {
          error: errJson?.error ?? "pool_calibration_failed",
          serverTimeMs: nowMs,
        },
        doResp.status >= 400 && doResp.status < 600 ? doResp.status : 500,
      );
    }

    // Fallback D1 path if DO stub does not implement `/internal/calibrate-pool`
    const defMicro = defaultFullPoolMicroUsd(parsed.data.bucketId);
    const targetMicro =
      parsed.data.op === "set"
        ? (parsed.data.fullPoolMicroUsd ?? defMicro)
        : defMicro;
    if (parsed.data.op === "set") {
      try {
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO pool_calibrations (
               family_id, bucket_id, median_full_pool_micro_usd,
               sample_count, unattributed_drift_streak, manual_override, updated_at_ms
             ) VALUES (?, ?, ?, 0, 0, 1, ?)
             ON CONFLICT(family_id, bucket_id) DO UPDATE SET
               median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
               manual_override = 1,
               updated_at_ms = excluded.updated_at_ms`,
          ).bind(member.familyId, parsed.data.bucketId, targetMicro, nowMs),
          env.DB.prepare(
            `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
          ).bind(member.familyId),
        ]);
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO pool_calibrations (
               family_id, bucket_id, median_full_pool_micro_usd,
               sample_count, unattributed_drift_streak, updated_at_ms
             ) VALUES (?, ?, ?, 6, 0, ?)
             ON CONFLICT(family_id, bucket_id) DO UPDATE SET
               median_full_pool_micro_usd = excluded.median_full_pool_micro_usd,
               sample_count = MAX(pool_calibrations.sample_count, 6),
               updated_at_ms = excluded.updated_at_ms`,
          ).bind(member.familyId, parsed.data.bucketId, targetMicro, nowMs),
          env.DB.prepare(
            `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
          ).bind(member.familyId),
        ]);
      }
    } else {
      await env.DB.batch([
        env.DB.prepare(
          `DELETE FROM pool_calibrations WHERE family_id = ? AND bucket_id = ?`,
        ).bind(member.familyId, parsed.data.bucketId),
        env.DB.prepare(
          `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
        ).bind(member.familyId),
      ]);
    }
    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();
    const nextRev = revRow?.policy_revision ?? 1;
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum:
        parsed.data.op === "set"
          ? "pool_calibration_updated"
          : "pool_calibration_reset",
      targetId: parsed.data.bucketId,
      policyRevision: nextRev,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: nextRev,
      reason: "policy_updated",
      bucketId: parsed.data.bucketId,
    });
    return dashboardJson({
      ok: true,
      bucketId: parsed.data.bucketId,
      medianFullPoolMicroUsd: targetMicro,
      defaultFullPoolMicroUsd: defMicro,
      manualOverride: parsed.data.op === "set",
      calibrated: parsed.data.op === "set",
      sampleCount: 0,
      policyRevision: nextRev,
      serverTimeMs: nowMs,
    });
  }

  // 20. Zero-PII External Notification Webhooks (`B-36` + v0.7.0 6-channel Zero-PII hardened)
  if (method === "GET" && path === "/api/v1/dashboard/webhooks") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const webhooks = await listFamilyWebhooks(env.DB, member.familyId, env);
    return dashboardJson({ serverTimeMs: nowMs, webhooks });
  }

  if (method === "POST" && path === "/api/v1/dashboard/webhooks") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardWebhookCreateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_webhook_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const webhookId = (parsed.data.webhookId ?? crypto.randomUUID()).toLowerCase();
    const res = await createFamilyWebhook(
      env.DB,
      {
        familyId: member.familyId,
        webhookId,
        channelType: parsed.data.channelType,
        label: parsed.data.label,
        targetUrl: parsed.data.targetUrl,
        secretToken: parsed.data.secretToken ?? null,
        events: parsed.data.events,
        enabled: parsed.data.enabled,
        cooldownSec: parsed.data.cooldownSec,
        nowMs,
      },
      env,
    );
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "webhook_created",
      targetId: webhookId,
      occurredAtMs: nowMs,
    });
    return dashboardJson(
      { ok: true, webhookId: res.webhookId, targetUrl: res.targetUrl, serverTimeMs: nowMs },
      201,
    );
  }

  if (method === "POST" && path === "/api/v1/dashboard/webhooks/notify-renewal") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed =
      DashboardWebhookRenewalNotifySchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_renewal_notify_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const deliveries = await dispatchZeroPiiWebhooks(env, {
      eventType: "renewal_reminder",
      severity: parsed.data.daysRemaining <= 1 ? "warning" : "info",
      familyId: member.familyId,
      daysRemaining: parsed.data.daysRemaining,
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, deliveries, serverTimeMs: nowMs });
  }

  const webhookTestMatch = path.match(
    /^\/api\/v1\/dashboard\/webhooks\/([0-9a-f-]{36})\/test$/i,
  );
  if (webhookTestMatch && method === "POST") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const webhookId = webhookTestMatch[1]!.toLowerCase();
    const deliveries = await dispatchZeroPiiWebhooks(
      env,
      {
        eventType: "test_ping",
        severity: "info",
        familyId: member.familyId,
        occurredAtMs: nowMs,
      },
      { webhookId, bypassCooldown: true },
    );
    if (deliveries.length === 0) {
      return dashboardJson(
        { error: "webhook_not_found", serverTimeMs: nowMs },
        404,
      );
    }
    return dashboardJson({
      ok: true,
      delivered: deliveries[0]!.delivered,
      statusCode: deliveries[0]!.statusCode,
      serverTimeMs: nowMs,
    });
  }

  const webhookIdMatch = path.match(
    /^\/api\/v1\/dashboard\/webhooks\/([0-9a-f-]{36})$/i,
  );
  if (webhookIdMatch && (method === "PUT" || method === "PATCH")) {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const webhookId = webhookIdMatch[1]!.toLowerCase();
    const parsed = DashboardWebhookUpdateSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_webhook_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const res = await updateFamilyWebhook(
      env.DB,
      {
        familyId: member.familyId,
        webhookId,
        patch: parsed.data,
        nowMs,
      },
      env,
    );
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "webhook_updated",
      targetId: webhookId,
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  if (webhookIdMatch && method === "DELETE") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const webhookId = webhookIdMatch[1]!.toLowerCase();
    const deleted = await deleteFamilyWebhook(env.DB, member.familyId, webhookId);
    if (!deleted) {
      return dashboardJson(
        { error: "webhook_not_found", serverTimeMs: nowMs },
        404,
      );
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "webhook_deleted",
      targetId: webhookId,
      occurredAtMs: nowMs,
    });
    return dashboardJson({ ok: true, deleted: true, serverTimeMs: nowMs });
  }

  // 21. Zero-PII Admin Audit Log (`B-47`): `GET /api/v1/dashboard/audit-events`
  if (method === "GET" && path === "/api/v1/dashboard/audit-events") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const beforeParam = url.searchParams.get("beforeMs");
    const beforeEventId = url.searchParams.get("beforeEventId")?.trim() || null;
    const limitParam = Number(url.searchParams.get("limit") ?? "25");
    const beforeMs =
      beforeParam !== null && /^\d+$/.test(beforeParam)
        ? Number(beforeParam)
        : null;

    const page = await queryAdminAuditEvents(env.DB, {
      familyId: member.familyId,
      beforeMs,
      beforeEventId,
      limit: Number.isFinite(limitParam) ? limitParam : 25,
    });
    return dashboardJson({ serverTimeMs: nowMs, ...page });
  }

  // 22. Public Family-Wide Fair Policy Violations Ledger (v0.5.0, read-only for ALL members & admins!)
  if (method === "GET" && path === "/api/v1/dashboard/violations") {
    const limitParam = Number(url.searchParams.get("limit") ?? "50");
    const sinceParam = url.searchParams.get("sinceMs");
    const sinceMs =
      sinceParam !== null && /^\d+$/.test(sinceParam)
        ? Number(sinceParam)
        : null;
    const violations = await listPolicyViolationAlerts(env.DB, {
      familyId: member.familyId,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
      sinceMs,
    });
    return dashboardJson({ serverTimeMs: nowMs, violations });
  }

  // 23. Admin Plugin Build Integrity Whitelist (v0.5.0): `GET|PUT /api/v1/dashboard/integrity-hashes`
  if (method === "GET" && path === "/api/v1/dashboard/integrity-hashes") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const expectedClientHashes = await getFamilyExpectedClientHashes(
      env.DB,
      member.familyId,
    );
    return dashboardJson({ serverTimeMs: nowMs, expectedClientHashes });
  }

  if (method === "PUT" && path === "/api/v1/dashboard/integrity-hashes") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardIntegrityHashesUpdateSchema.safeParse(
      parsedMutationData,
    );
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_integrity_hashes_payload", serverTimeMs: nowMs },
        400,
      );
    }
    const updated = await updateFamilyExpectedClientHashes(
      env.DB,
      member.familyId,
      parsed.data.expectedClientHashes,
    );
    if (!updated.ok) {
      return dashboardJson({ error: updated.errorCode, serverTimeMs: nowMs }, 400);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "integrity_hashes_updated",
      targetId: `count:${updated.expectedClientHashes.length}`,
      policyRevision: updated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: updated.policyRevision,
      reason: "policy_updated",
    });
    return dashboardJson({
      ok: true,
      expectedClientHashes: updated.expectedClientHashes,
      policyRevision: updated.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  // 24. Admin Minimum Client Version HTTP 426 Gate (v0.6.0/v0.7.0): `GET|PUT /api/v1/dashboard/min-client-version`
  if (method === "GET" && path === "/api/v1/dashboard/min-client-version") {
    const minClientVersion = await getFamilyMinClientVersion(
      env.DB,
      member.familyId,
    );
    return dashboardJson({
      minClientVersion,
      hubVersion: HUB_VERSION,
      serverTimeMs: nowMs,
    });
  }

  if (method === "PUT" && path === "/api/v1/dashboard/min-client-version") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const parsed = DashboardMinClientVersionSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson(
        { error: "invalid_min_client_version", serverTimeMs: nowMs },
        400,
      );
    }
    const updated = await setFamilyMinClientVersion(
      env.DB,
      member.familyId,
      parsed.data.minClientVersion,
    );
    if (!updated.ok) {
      return dashboardJson({ error: updated.errorCode, serverTimeMs: nowMs }, 400);
    }
    await recordAdminAuditEvent(env.DB, {
      familyId: member.familyId,
      actorBlindId: member.accountBlindId || null,
      actionEnum: "min_client_version_updated",
      targetId: updated.minClientVersion ?? "disabled",
      policyRevision: updated.policyRevision,
      occurredAtMs: nowMs,
    });
    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: updated.policyRevision,
      reason: "policy_updated",
    });
    return dashboardJson({
      ok: true,
      minClientVersion: updated.minClientVersion,
      policyRevision: updated.policyRevision,
      serverTimeMs: nowMs,
    });
  }

  return dashboardJson({ error: "not_found" }, 404);
}

// ============================================================================
// Worker Entrypoint — Strict Physical `Host` Isolation, Optional Single-Origin
// (`workers.dev` / Node 22), HTTPS Enforcement, Error Boundary & 6h Cron
// ============================================================================

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx?: ExecutionContext,
  ): Promise<Response> {
    try {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const path = url.pathname;

      // CF Workers Free Tier #28: Handle OPTIONS preflight ahead of `env.DB` with strict null body (204)
      if (method === "OPTIONS") {
        const headers = new Headers({
          "Cache-Control": "no-store",
          "X-Agy-Release": HUB_VERSION,
          "X-Content-Type-Options": "nosniff",
        });
        return new Response(null, { status: 204, headers });
      }

      const hostname = extractNormalizedHostname(request);
      const agentHost = (env.AGENT_API_HOST ?? "").trim().toLowerCase();
      const dashboardHost = (env.DASHBOARD_HOST ?? "").trim().toLowerCase();
      const singleOrigin = isSingleOriginMode(env);

      const isHealthPath = path === "/health" || path === "/healthz";
      const buildHealthResponse = (mode: string) => {
        const headers = buildAgentHeaders();
        headers.set("X-Agy-Release", HUB_VERSION);
        return new Response(
          JSON.stringify({
            ok: true,
            status: "ok",
            version: HUB_VERSION,
            mode,
            serverTimeMs: getNowMs(env),
          }),
          { status: 200, headers },
        );
      };

      const sanitizeNullBodyResponse = (resp: Response): Response => {
        if (
          resp.status === 101 ||
          resp.status === 204 ||
          resp.status === 205 ||
          resp.status === 304
        ) {
          if (resp.status === 101) return resp;
          const headers = new Headers(resp.headers);
          headers.delete("Content-Type");
          headers.delete("Content-Length");
          return new Response(null, { status: resp.status, headers });
        }
        return resp;
      };

      // Optional single-origin mode (`workers.dev` quick-deploy & Node 22 self-hosting)
      if (singleOrigin) {
        const expectedHost = dashboardHost || agentHost;
        if (expectedHost && hostname !== expectedHost) {
          return new Response(JSON.stringify({ error: "not_found" }), {
            status: 404,
            headers: buildAgentHeaders(),
          });
        }
        if (method === "GET" && isHealthPath) {
          return buildHealthResponse("single_origin");
        }
        const isAgentPath =
          path.startsWith("/api/v1/agent/") || path.startsWith("/api/v1/sync/");
        const httpsBlock = enforceHttpsTransport(
          url,
          env,
          isAgentPath ? "agent" : "dashboard",
        );
        if (httpsBlock) return httpsBlock;
        if (isAgentPath) {
          return sanitizeNullBodyResponse(
            await handleAgentApiHost(request, url, env, ctx),
          );
        }
        return sanitizeNullBodyResponse(
          await handleDashboardHost(request, url, env, ctx),
        );
      }

      // Default production mode: Strict two-subdomain physical Host isolation
      if (agentHost && hostname === agentHost) {
        // #10 Anomaly #2: Unauthenticated `/health` & `/healthz` on AGENT_API_HOST so `ui_health_doctor` passes!
        if (method === "GET" && isHealthPath) {
          return buildHealthResponse("agent_api");
        }
        const httpsBlock = enforceHttpsTransport(url, env, "agent");
        if (httpsBlock) return httpsBlock;
        return sanitizeNullBodyResponse(
          await handleAgentApiHost(request, url, env, ctx),
        );
      }

      if (dashboardHost && hostname === dashboardHost) {
        if (method === "GET" && isHealthPath) {
          return buildHealthResponse("dashboard");
        }
        const httpsBlock = enforceHttpsTransport(url, env, "dashboard");
        if (httpsBlock) return httpsBlock;
        return sanitizeNullBodyResponse(
          await handleDashboardHost(request, url, env, ctx),
        );
      }

      return new Response(JSON.stringify({ error: "not_found" }), {
        status: 404,
        headers: buildAgentHeaders(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTransientDbInit =
        /D1_|SQLITE_BUSY|database is locked|overloaded|internal error.*d1|storage.*temporarily/i.test(
          msg,
        );
      if (isTransientDbInit) {
        const headers = buildAgentHeaders();
        headers.set("Retry-After", "5");
        return new Response(
          JSON.stringify({ error: "service_temporarily_unavailable" }),
          { status: 503, headers },
        );
      }
      return new Response(JSON.stringify({ error: "internal_error" }), {
        status: 500,
        headers: buildAgentHeaders(),
      });
    }
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const task = (async () => {
      const syncRes = await syncPricingCatalogWithD1(env, { force: false });
      if (syncRes.updated) {
        const famRows = await env.DB.prepare(
          `SELECT family_id, policy_revision FROM families`,
        )
          .all<{ family_id: string; policy_revision: number }>()
          .catch(() => ({ results: [] as Array<{ family_id: string; policy_revision: number }> }));
        for (const fam of famRows.results ?? []) {
          await notifyDoPolicyUpdated(env, {
            familyId: fam.family_id,
            policyRevision: fam.policy_revision ?? 1,
            reason: "price_catalog_updated",
          }).catch(() => {});
        }
      }
    })().catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};
