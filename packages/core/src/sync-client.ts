import type { webcrypto } from "node:crypto";
import {
  encryptE2eeBlob,
  signCanonicalRequest,
} from "./crypto-e2ee.ts";
import {
  auditedFetch,
  recordOutboundAudit,
  validateOutboundTargetUrl,
} from "./outbound-auditor.ts";
import {
  ActiveLeaseSchema,
  DeviceEnrollRequestSchema,
  MemberBucketBudgetViewSchema,
  QuotaOverrideRequestOutboundSchema,
  SyncPulseRequestSchema,
  SyncPulseResponseSchema,
  type AccountRuntimeMode,
  type ActiveLease,
  type DeviceEnrollRequest,
  type LeaseAction,
  type LocalQuotaBucketState,
  type MemberBucketBudgetView,
  type QuotaOverrideRequestOutbound,
  type SyncPulseRequest,
  type SyncPulseResponse,
} from "./schemas.ts";
import type { LocalStateDatabase } from "./transcript-scanner.ts";

export interface SyncTransportContext {
  readonly hubApiBaseUrl: string;
  readonly familyId: string;
  readonly deviceId: string;
  readonly ed25519PrivateKey: webcrypto.CryptoKey;
  readonly kE2ee?: webcrypto.CryptoKey | null;
  readonly auditFilePath?: string;
  readonly allowLocalhostHttp?: boolean;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly timeoutMs?: number;
}

function buildApiUrl(baseUrl: string, apiPath: string): {
  fullUrl: string;
  pathAndQuery: string;
} {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const parsed = new URL(`${cleanBase}${cleanPath}`);
  return {
    fullUrl: parsed.toString(),
    pathAndQuery: `${parsed.pathname}${parsed.search}`,
  };
}

/**
 * Enrolls this device's newly generated `Ed25519` public key using a 15-minute one-time enrollment code (`docs/03` §4.2).
 * Private key never leaves Win32 CurrentUser DPAPI!
 */
export async function enrollDeviceWithFamilyHub(params: {
  hubApiBaseUrl: string;
  familyId: string;
  deviceId: string;
  enrollmentCode: string;
  publicKeySpkiB64: string;
  deviceLabel?: string;
  kE2ee?: webcrypto.CryptoKey | null;
  dryRun?: boolean;
  auditFilePath?: string;
  allowLocalhostHttp?: boolean;
  fetchImpl?: typeof globalThis.fetch;
}): Promise<{ enrolled: boolean; statusCode: number | null }> {
  const { fullUrl } = buildApiUrl(
    params.hubApiBaseUrl,
    "/api/v1/agent/enroll",
  );

  const e2eeDeviceLabel =
    params.deviceLabel && params.deviceLabel.trim().length > 0 && params.kE2ee
      ? await encryptE2eeBlob(
          params.kE2ee,
          { label: params.deviceLabel.trim().slice(0, 64) },
          {
            familyId: params.familyId,
            recordType: "device_label",
            deviceId: params.deviceId,
          },
        )
      : null;

  const payload: DeviceEnrollRequest = {
    enrollmentCode: params.enrollmentCode.trim(),
    deviceId: params.deviceId,
    publicKeySpkiB64: params.publicKeySpkiB64,
    ...(e2eeDeviceLabel ? { e2eeDeviceLabel } : {}),
  };

  const res = await auditedFetch({
    url: fullUrl,
    method: "POST",
    payload,
    schema: DeviceEnrollRequestSchema,
    dryRun: params.dryRun,
    auditFilePath: params.auditFilePath,
    allowLocalhostHttp: params.allowLocalhostHttp,
    fetchImpl: params.fetchImpl,
  });

  if (params.dryRun) {
    return { enrolled: false, statusCode: null };
  }
  const ok = Boolean(res.response && res.response.ok);
  if (!ok) {
    const status = res.response?.status ?? 0;
    throw new Error(`Device enrollment rejected by Family Hub (HTTP ${status})`);
  }
  return { enrolled: true, statusCode: res.response!.status };
}

export interface SendSyncPulseResult {
  readonly skippedPhysicalSilent: boolean;
  readonly dryRun: boolean;
  readonly response: SyncPulseResponse | null;
  readonly syncedEventsCount: number;
}

/**
 * Universal Baseline Gear: Stateless Event-Driven `POST /api/v1/sync/pulse` (`docs/03` §5.3):
 * - Hard physical disconnect guard: immediately returns `0` network requests when in `personal_bypass`,
 *   `local_only`, or `signed_out` mode (zero `non_family_bypass` telemetry!).
 * - Piggybacks up to 100 pending/amended events + official quota snapshot + lease action in 1 signed request,
 *   and verifies `inserted + updated + unchanged === sentBatch.length` before advancing `synced_hash`.
 */
export async function sendStatelessSyncPulse(params: {
  ctx: SyncTransportContext | null;
  mode: AccountRuntimeMode;
  activeAccountBlindId: string | null;
  knownPolicyRevision: number;
  buckets: readonly LocalQuotaBucketState[];
  leaseAction?: LeaseAction;
  stateDb: LocalStateDatabase;
  dryRun?: boolean;
  nowMs?: number;
}): Promise<SendSyncPulseResult> {
  const nowMs = params.nowMs ?? Date.now();

  // Physical silence invariant for Personal Non-Family Accounts & Air-Gapped Local Mode!
  if (
    !params.ctx ||
    params.mode === "personal_bypass" ||
    params.mode === "local_only" ||
    params.mode === "signed_out" ||
    !params.activeAccountBlindId ||
    !/^[0-9a-f]{64}$/.test(params.activeAccountBlindId)
  ) {
    return {
      skippedPhysicalSilent: true,
      dryRun: Boolean(params.dryRun),
      response: null,
      syncedEventsCount: 0,
    };
  }

  const queuedBatch = params.stateDb.dequeuePendingOutboundEvents({
    accountBlindId: params.activeAccountBlindId,
    nowMs,
    limit: 100,
  });

  const sampledAtMinuteMs = Math.floor(nowMs / 60_000) * 60_000;
  const quotaSample =
    params.buckets.length > 0
      ? {
          sampledAtMinuteMs,
          buckets: params.buckets.slice(0, 32).map((b) => ({
            bucketId: b.bucketId,
            remainingPpm: b.remainingPpm,
            resetAtMs: b.resetAtMs,
          })),
        }
      : null;

  const pulseBody: SyncPulseRequest = SyncPulseRequestSchema.parse({
    schemaVersion: 2,
    familyId: params.ctx.familyId,
    activeAccountBlindId: params.activeAccountBlindId,
    knownPolicyRevision: params.knownPolicyRevision,
    quotaSample,
    leaseAction: params.leaseAction ?? { op: "none" },
    eventsBatch: queuedBatch.map((q) => q.event),
  });

  const rawBodyJson = JSON.stringify(pulseBody);
  const { fullUrl, pathAndQuery } = buildApiUrl(
    params.ctx.hubApiBaseUrl,
    "/api/v1/sync/pulse",
  );

  const signed = await signCanonicalRequest({
    privateKey: params.ctx.ed25519PrivateKey,
    deviceId: params.ctx.deviceId,
    method: "POST",
    pathAndQuery,
    rawBody: rawBodyJson,
    timestampMs: nowMs,
  });

  try {
    const fetchRes = await auditedFetch({
      url: fullUrl,
      method: "POST",
      payload: pulseBody,
      schema: SyncPulseRequestSchema,
      headers: { ...signed.headers },
      dryRun: params.dryRun,
      auditFilePath: params.ctx.auditFilePath,
      allowLocalhostHttp: params.ctx.allowLocalhostHttp,
      fetchImpl: params.ctx.fetchImpl,
      timeoutMs: params.ctx.timeoutMs ?? 6_000,
    });

    if (params.dryRun || !fetchRes.response) {
      return {
        skippedPhysicalSilent: false,
        dryRun: true,
        response: null,
        syncedEventsCount: 0,
      };
    }

    if (!fetchRes.response.ok) {
      if (
        queuedBatch.length > 0 &&
        fetchRes.response.status >= 500
      ) {
        params.stateDb.markBatchRetryBackoff(queuedBatch, nowMs);
      }
      throw new Error(
        `Sync pulse failed with HTTP ${fetchRes.response.status}`,
      );
    }

    const parsedJson = await fetchRes.response.json();
    const pulseRes = SyncPulseResponseSchema.parse(parsedJson);

    if (!pulseRes.accountMatched) {
      // Unmatched blind ID -> non-family personal account! Purge any queued events for this blind ID immediately.
      params.stateDb.purgeAccountOutboundQueue(params.activeAccountBlindId);
      return {
        skippedPhysicalSilent: false,
        dryRun: false,
        response: pulseRes,
        syncedEventsCount: 0,
      };
    }

    const totalAcked =
      pulseRes.ack.inserted + pulseRes.ack.updated + pulseRes.ack.unchanged;
    if (queuedBatch.length > 0 && totalAcked === queuedBatch.length) {
      params.stateDb.markBatchSynced(queuedBatch);
    } else if (queuedBatch.length > 0) {
      params.stateDb.markBatchRetryBackoff(queuedBatch, nowMs);
    }

    return {
      skippedPhysicalSilent: false,
      dryRun: false,
      response: pulseRes,
      syncedEventsCount:
        totalAcked === queuedBatch.length ? queuedBatch.length : 0,
    };
  } catch (err) {
    if (queuedBatch.length > 0 && !params.dryRun) {
      params.stateDb.markBatchRetryBackoff(queuedBatch, nowMs);
    }
    throw err;
  }
}

/**
 * Submits a 1-click E2EE Temporary Quota Override Request (`POST /api/v1/agent/grant-request`).
 */
export async function sendQuotaOverrideRequest(params: {
  ctx: SyncTransportContext;
  grantId: string;
  accountBlindId: string;
  bucketId: string;
  windowResetAtMs: number;
  requestedExtraPpm: number;
  reason?: string;
  dryRun?: boolean;
  nowMs?: number;
}): Promise<{ requested: boolean; grantId: string }> {
  const nowMs = params.nowMs ?? Date.now();
  const e2eeReasonBlob =
    params.reason && params.reason.trim().length > 0 && params.ctx.kE2ee
      ? await encryptE2eeBlob(
          params.ctx.kE2ee,
          { reason: params.reason.trim().slice(0, 200) },
          {
            familyId: params.ctx.familyId,
            recordType: "grant_note",
            grantId: params.grantId,
            accountBlindId: params.accountBlindId,
            windowResetAtMs: params.windowResetAtMs,
          },
        )
      : null;

  const payload: QuotaOverrideRequestOutbound =
    QuotaOverrideRequestOutboundSchema.parse({
      grantId: params.grantId,
      familyId: params.ctx.familyId,
      accountBlindId: params.accountBlindId,
      bucketId: params.bucketId,
      windowResetAtMs: params.windowResetAtMs,
      requestedExtraPpm: params.requestedExtraPpm,
      e2eeReasonBlob,
    });

  const rawJson = JSON.stringify(payload);
  const { fullUrl, pathAndQuery } = buildApiUrl(
    params.ctx.hubApiBaseUrl,
    "/api/v1/agent/grant-request",
  );
  const signed = await signCanonicalRequest({
    privateKey: params.ctx.ed25519PrivateKey,
    deviceId: params.ctx.deviceId,
    method: "POST",
    pathAndQuery,
    rawBody: rawJson,
    timestampMs: nowMs,
  });

  const res = await auditedFetch({
    url: fullUrl,
    method: "POST",
    payload,
    schema: QuotaOverrideRequestOutboundSchema,
    headers: { ...signed.headers },
    dryRun: params.dryRun,
    auditFilePath: params.ctx.auditFilePath,
    allowLocalhostHttp: params.ctx.allowLocalhostHttp,
    fetchImpl: params.ctx.fetchImpl,
  });

  if (params.dryRun) {
    return { requested: false, grantId: params.grantId };
  }
  if (!res.response || !res.response.ok) {
    throw new Error(
      `Quota override request failed (HTTP ${res.response?.status ?? 0})`,
    );
  }
  return { requested: true, grantId: params.grantId };
}

/**
 * Signed Right-to-Erasure (`DELETE /api/v1/agent/self-erase`, `docs/03` §4.3):
 * Atomically erases this device and its cloud records using empty-body `Ed25519` signature.
 */
export async function sendSignedSelfErase(params: {
  ctx: SyncTransportContext;
  nowMs?: number;
}): Promise<{ remoteErased: boolean; statusCode: number | null }> {
  const nowMs = params.nowMs ?? Date.now();
  const { fullUrl, pathAndQuery } = buildApiUrl(
    params.ctx.hubApiBaseUrl,
    "/api/v1/agent/self-erase",
  );

  const signed = await signCanonicalRequest({
    privateKey: params.ctx.ed25519PrivateKey,
    deviceId: params.ctx.deviceId,
    method: "DELETE",
    pathAndQuery,
    rawBody: null,
    timestampMs: nowMs,
  });

  const res = await auditedFetch({
    url: fullUrl,
    method: "DELETE",
    headers: { ...signed.headers },
    auditFilePath: params.ctx.auditFilePath,
    allowLocalhostHttp: params.ctx.allowLocalhostHttp,
    fetchImpl: params.ctx.fetchImpl,
  });

  const ok = Boolean(res.response && res.response.ok);
  return {
    remoteErased: ok,
    statusCode: res.response?.status ?? null,
  };
}

// ============================================================================
// Turbo Gear: On-Demand Hibernating WebSocket Client (`/api/v1/sync/ws`)
// Activated ONLY while live Family Dashboard is open OR holding `/swarm`/`/goal` lease!
// ============================================================================

export interface HibernatingWsPushCallbacks {
  onLeaseUpdated?: (leases: ActiveLease[]) => void;
  onPolicyUpdated?: (data: {
    policyRevision: number;
    myBucketBudgets?: MemberBucketBudgetView[];
  }) => void;
  onDisconnect?: () => void;
}

export class FamilyHibernatingWsClient {
  private ws: WebSocket | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private closedExplicitly = false;

  public get isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public async connect(
    ctx: SyncTransportContext,
    activeAccountBlindId: string,
    callbacks: HibernatingWsPushCallbacks,
  ): Promise<boolean> {
    this.disconnect();
    this.closedExplicitly = false;

    const wsBase = ctx.hubApiBaseUrl
      .trim()
      .replace(/^https:/i, "wss:")
      .replace(/^http:/i, "ws:")
      .replace(/\/+$/, "");

    const nowMs = Date.now();
    // Pass signed auth query/subprotocol parameters when standard WebSocket constructor doesn't take custom headers,
    // while strictly auditing URL & ensuring zero forbidden PII (only UUID, timestamp, nonce, signature)
    const pathOnly = "/api/v1/sync/ws";
    const signed = await signCanonicalRequest({
      privateKey: ctx.ed25519PrivateKey,
      deviceId: ctx.deviceId,
      method: "GET",
      pathAndQuery: pathOnly,
      rawBody: null,
      timestampMs: nowMs,
    });

    const targetUrl = `${wsBase}${pathOnly}`;
    const { sanitizedOriginAndPath, endpointPath } = validateOutboundTargetUrl(
      targetUrl,
      { allowLocalhostHttp: ctx.allowLocalhostHttp },
    );

    recordOutboundAudit(
      {
        timestampMs: nowMs,
        method: "WS",
        url: sanitizedOriginAndPath,
        endpointPath,
        byteLength: 0,
        dryRun: false,
        statusCode: 101,
        schemaValidated: true,
        payload: {
          event: "ws_hibernation_connect",
          accountBlindId: activeAccountBlindId,
          deviceId: signed.headers["X-Agy-Device-Id"],
        },
      },
      { auditFilePath: ctx.auditFilePath },
    );

    if (typeof globalThis.WebSocket !== "function") {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      try {
        // Encode Ed25519 auth envelope via Sec-WebSocket-Protocol token (`agy-fc-v1.<b64url(headersJson)>`)
        const authTokenB64 = Buffer.from(
          JSON.stringify({
            d: signed.headers["X-Agy-Device-Id"],
            t: signed.headers["X-Agy-Timestamp"],
            n: signed.headers["X-Agy-Nonce"],
            s: signed.headers["X-Agy-Signature"],
            a: activeAccountBlindId,
          }),
          "utf8",
        ).toString("base64url");

        const socket = new WebSocket(sanitizedOriginAndPath, [
          "agy-fc-ws-v1",
          `auth.${authTokenB64}`,
        ]);
        this.ws = socket;

        socket.addEventListener("open", () => {
          // Edge 0-cost auto-response keepalive (`WebSocketRequestResponsePair("ping", "pong")`)
          this.keepaliveTimer = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.send("ping");
            }
          }, 45_000);
          this.keepaliveTimer.unref?.();

          if (!settled) {
            settled = true;
            resolve(true);
          }
        });

        socket.addEventListener("message", (ev) => {
          const text = typeof ev.data === "string" ? ev.data : "";
          if (!text || text === "pong") {
            return;
          }
          try {
            const msg = JSON.parse(text) as {
              type?: string;
              peerActiveLeases?: unknown[];
              policyRevision?: number;
              myBucketBudgets?: unknown[];
            };
            if (
              msg.type === "LEASE_UPDATED" &&
              Array.isArray(msg.peerActiveLeases)
            ) {
              const leases = msg.peerActiveLeases.map((l) =>
                ActiveLeaseSchema.parse(l),
              );
              callbacks.onLeaseUpdated?.(leases);
            } else if (
              msg.type === "POLICY_UPDATED" &&
              typeof msg.policyRevision === "number"
            ) {
              const budgets = Array.isArray(msg.myBucketBudgets)
                ? msg.myBucketBudgets.map((b) =>
                    MemberBucketBudgetViewSchema.parse(b),
                  )
                : undefined;
              callbacks.onPolicyUpdated?.({
                policyRevision: msg.policyRevision,
                myBucketBudgets: budgets,
              });
            }
          } catch {
            // Ignore malformed push frame
          }
        });

        const handleClose = () => {
          this.cleanupTimers();
          this.ws = null;
          if (!settled) {
            settled = true;
            resolve(false);
          }
          if (!this.closedExplicitly) {
            callbacks.onDisconnect?.();
          }
        };

        socket.addEventListener("error", handleClose);
        socket.addEventListener("close", handleClose);
      } catch {
        this.disconnect();
        resolve(false);
      }
    });
  }

  private cleanupTimers(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  public disconnect(): void {
    this.closedExplicitly = true;
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
