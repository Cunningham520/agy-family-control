import {
  type AuthenticatedDashboardMember,
  authenticateDashboardAccessRequest,
  computeAccessLoginHashHex,
} from "./access-jwt.ts";
import {
  importEd25519SpkiPublicKey,
  verifyAgentEd25519Request,
} from "./auth-ed25519.ts";
import {
  castMajorityGrantVote,
  claimWebMemberSessionWithPin,
  consumeEnrollmentCodeAndRegisterDevice,
  createChatRoomInD1,
  createMajorityGrant,
  eraseDeviceFromD1,
  getFamilyV2Keys,
  insertChatMessageAndPrune,
  issueOneTimeEnrollmentCode,
  issueWebHandoffToken,
  listChatMessagesInD1,
  listChatRoomsForAccount,
  listGrantsWithVotes,
  lookupEnrolledDevice,
  queryDashboardEventsPage,
  queryDashboardMembers,
  queryDashboardSummary,
  queryDashboardTrends30d,
  queryOwnerSealedModels,
  redeemWebHandoffToken,
  setMemberPinHash,
  updateChatRoomMemberInD1,
  upsertFamilyV2Keys,
} from "./d1-storage.ts";
import {
  FamilyHubDO,
  type InternalBroadcastRequest,
  type InternalEraseDeviceRequest,
  type InternalPolicyNotifyRequest,
  type InternalPulseEnvelope,
} from "./family-hub-do.ts";
import {
  AgentChatMessageCreateSchema,
  AgentChatRoomCreateSchema,
  AgentEnrollRequestSchema,
  AgentGrantRequestSchema,
  AgentGrantVoteRequestSchema,
  AgentWebHandoffRequestSchema,
  DashboardBootstrapRequestSchema,
  DashboardChatMessageCreateSchema,
  DashboardChatRoomCreateSchema,
  DashboardChatRoomMembersUpdateSchema,
  DashboardDeviceActionSchema,
  DashboardGrantActionSchema,
  DashboardHandoffRedeemSchema,
  DashboardMemberPinSetSchema,
  DashboardMemberUpsertSchema,
  DashboardPoliciesUpsertSchema,
  DashboardSeatClaimSchema,
  DashboardV2KeysSetupSchema,
  type Env,
  MAX_AGENT_BODY_BYTES,
  MAX_FAMILY_SEATS,
  SyncPulseRequestSchema,
  base64OrUrlToBytes,
  findForbiddenWireKey,
  getNowMs,
  hmacSha256Hex,
} from "./types.ts";
import { DASHBOARD_CSS, DASHBOARD_HTML, DASHBOARD_JS } from "./web-assets.ts";

export { FamilyHubDO };

const DASHBOARD_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'";

function buildDashboardSecurityHeaders(contentType: string): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Content-Security-Policy", DASHBOARD_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload",
  );
  headers.set("Cache-Control", "no-store");
  return headers;
}

function buildAgentHeaders(): Headers {
  const headers = new Headers();
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "no-store");
  return headers;
}

function dashboardJson(
  payload: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildDashboardSecurityHeaders("application/json; charset=utf-8"),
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

/**
 * Reads request body enforcing a hard `<= maxBytes` cap against both
 * `Content-Length` headers and chunked streams.
 */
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

function parseStrictJsonBody(bytes: Uint8Array): {
  ok: true;
  data: unknown;
} | {
  ok: false;
  error: string;
} {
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

async function checkEphemeralRateLimit(
  limiter: RateLimit | undefined,
  request: Request,
  env: Env,
  fallbackKey: string,
): Promise<boolean> {
  if (!limiter) return true;
  // Blind CF-Connecting-IP in volatile RAM with EPHEMERAL_RL_SECRET — never logged or persisted!
  const transientIp = request.headers.get("CF-Connecting-IP") ?? "";
  const rlSecret =
    env.EPHEMERAL_RL_SECRET || env.SERVER_ACCESS_PEPPER || "ephemeral-rl";
  const key = transientIp
    ? await hmacSha256Hex(rlSecret, transientIp)
    : fallbackKey;
  const outcome = await limiter.limit({ key });
  return outcome.success;
}

function getFamilyHubStub(env: Env, familyId: string): DurableObjectStub {
  const doId = env.FAMILY_HUB.idFromName(familyId);
  return env.FAMILY_HUB.get(doId);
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

// ============================================================================
// Subdomain 1: `AGENT_API_HOST` Handler (Ed25519 Asymmetric Auth · Zero Browser)
// ============================================================================

async function handleAgentApiHost(
  request: Request,
  url: URL,
  env: Env,
): Promise<Response> {
  const nowMs = getNowMs(env);

  // Hard cross-site browser write protection: reject ANY request carrying an Origin header!
  if (request.headers.get("Origin") !== null) {
    return agentJson(
      { error: "origin_forbidden", serverTimeMs: nowMs },
      403,
    );
  }

  // Strictly expose ONLY the 4 agent routes; everything else (including /api/v1/dashboard/*) -> 404!
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // 1. One-time 15-minute enrollment: `POST /api/v1/agent/enroll`
  if (method === "POST" && path === "/api/v1/agent/enroll") {
    const allowed = await checkEphemeralRateLimit(
      env.ENROLL_RATE_LIMITER,
      request,
      env,
      "enroll-global",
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

    // Verify SPKI public key is valid Ed25519 BEFORE consuming one-time enrollment code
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

    return agentJson(
      {
        enrolled: true,
        familyId: enrollRes.familyId,
        deviceId: validated.data.deviceId,
        serverTimeMs: nowMs,
      },
      200,
    );
  }

  // 2. Stateless baseline sync pulse: `POST /api/v1/sync/pulse`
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

    const allowed = await checkEphemeralRateLimit(
      env.AGENT_RATE_LIMITER,
      request,
      env,
      `dev:${auth.device.device_id}`,
    );
    if (!allowed) {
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

  // 3. On-demand hibernated WebSocket: `GET /api/v1/sync/ws`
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

    const stub = getFamilyHubStub(env, auth.device.family_id);
    return await stub.fetch("https://do.internal/internal/ws", {
      method: "GET",
      headers: {
        Upgrade: "websocket",
        "X-Internal-Family-Id": auth.device.family_id,
        "X-Internal-Device-Id": auth.device.device_id,
        "X-Internal-Nonce": auth.nonce,
        ...(auth.requestedWsSubprotocol
          ? { "X-Internal-Ws-Subprotocol": auth.requestedWsSubprotocol }
          : {}),
      },
    });
  }

  // 4. Signed temporary quota override request: `POST /api/v1/agent/grant-request`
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

    const allowed = await checkEphemeralRateLimit(
      env.AGENT_RATE_LIMITER,
      request,
      env,
      `dev:${auth.device.device_id}`,
    );
    if (!allowed) {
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

    // Atomic 120s Nonce anti-replay check via FamilyHubDO `seen_nonces`
    const stub = getFamilyHubStub(env, auth.device.family_id);
    const nonceResp = await stub.fetch(
      "https://do.internal/internal/check-nonce",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: auth.device.family_id,
          deviceId: auth.device.device_id,
          nonce: auth.nonce,
        }),
      },
    );
    if (!nonceResp.ok) {
      const errBody = await nonceResp.text();
      return new Response(errBody, {
        status: nonceResp.status,
        headers: buildAgentHeaders(),
      });
    }

    // Verify `accountBlindId` is an authorized member of this family
    const memberRow = await env.DB.prepare(
      `SELECT account_blind_id, access_policy
       FROM family_accounts
       WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(auth.device.family_id, validated.data.accountBlindId)
      .first<{
        account_blind_id: string;
        access_policy: "authorized" | "restricted";
      }>();

    if (!memberRow || memberRow.access_policy !== "authorized") {
      return agentJson(
        { error: "account_not_authorized", serverTimeMs: nowMs },
        403,
      );
    }

    const grantId = validated.data.grantId.trim().toLowerCase();
    const createdGrant = await createMajorityGrant(env.DB, {
      grantId,
      familyId: auth.device.family_id,
      accountBlindId: validated.data.accountBlindId,
      bucketId: validated.data.bucketId,
      windowResetAtMs: validated.data.windowResetAtMs,
      extraPpm: validated.data.requestedExtraPpm,
      e2eeReasonBlob: validated.data.e2eeReasonBlob ?? null,
      nowMs,
    });

    await broadcastDoEvent(env, {
      familyId: auth.device.family_id,
      reloadPolicy: true,
      frame: {
        type: "GRANT_REQUEST_CREATED",
        grant: createdGrant,
      },
    });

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

  // 4b. Signed democratic majority vote on grant: `POST /api/v1/agent/grant-vote`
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
    const stub = getFamilyHubStub(env, auth.device.family_id);
    const nonceResp = await stub.fetch("https://do.internal/internal/check-nonce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familyId: auth.device.family_id,
        deviceId: auth.device.device_id,
        nonce: auth.nonce,
      }),
    });
    if (!nonceResp.ok) {
      return new Response(await nonceResp.text(), {
        status: nonceResp.status,
        headers: buildAgentHeaders(),
      });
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
    } else {
      await broadcastDoEvent(env, {
        familyId: auth.device.family_id,
        reloadPolicy: true,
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

  // 4c. Authorized member grants list: `GET /api/v1/agent/grants`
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
    const accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson({ error: "invalid_account_blind_id", serverTimeMs: nowMs }, 400);
    }
    const acct = await env.DB.prepare(
      `SELECT access_policy FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(auth.device.family_id, accountBlindId)
      .first<{ access_policy: "authorized" | "restricted" }>();
    if (!acct || acct.access_policy !== "authorized") {
      return agentJson({ error: "account_not_authorized", serverTimeMs: nowMs }, 403);
    }
    const grants = await listGrantsWithVotes(env.DB, {
      familyId: auth.device.family_id,
      viewerAccountBlindId: accountBlindId,
      pendingOnly: false,
      nowMs,
    });
    return agentJson({ serverTimeMs: nowMs, grants });
  }

  // 4d. Standalone <=6-member E2EE Family Group Chat (Agent API)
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
    const accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson({ error: "invalid_account_blind_id", serverTimeMs: nowMs }, 400);
    }
    const acct = await env.DB.prepare(
      `SELECT role FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(auth.device.family_id, accountBlindId)
      .first<{ role: "admin" | "member" }>();
    if (!acct) {
      return agentJson({ error: "account_not_in_family", serverTimeMs: nowMs }, 403);
    }
    const payload = await listChatRoomsForAccount(env.DB, {
      familyId: auth.device.family_id,
      accountBlindId,
      isAdmin: acct.role === "admin",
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
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentChatRoomCreateSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson({ error: "invalid_chat_room_payload", serverTimeMs: nowMs }, 400);
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const res = await createChatRoomInD1(env.DB, {
      familyId: auth.device.family_id,
      roomId: validated.data.roomId.trim().toLowerCase(),
      creatorAccountBlindId: validated.data.creatorAccountBlindId,
      e2eeRoomNameBlob: validated.data.e2eeRoomNameBlob,
      memberAccountBlindIds: validated.data.memberAccountBlindIds,
      nowMs,
    });
    if (!res.ok) {
      return agentJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return agentJson(
      { ok: true, roomId: res.roomId, serverTimeMs: nowMs },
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
    const roomId = (url.searchParams.get("roomId") ?? "").trim().toLowerCase();
    const accountBlindId = (url.searchParams.get("accountBlindId") ?? "")
      .trim()
      .toLowerCase();
    const limit = Number(url.searchParams.get("limit") ?? "50");
    if (!roomId || !/^[0-9a-f]{64}$/.test(accountBlindId)) {
      return agentJson({ error: "invalid_chat_query", serverTimeMs: nowMs }, 400);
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
    return agentJson({ serverTimeMs: nowMs, messages: res.messages });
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
    const allowed = await checkEphemeralRateLimit(
      env.AGENT_RATE_LIMITER,
      request,
      env,
      `chat:${auth.device.device_id}`,
    );
    if (!allowed) {
      return agentJson({ error: "rate_limited", serverTimeMs: nowMs }, 429);
    }
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentChatMessageCreateSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson({ error: "invalid_chat_message_payload", serverTimeMs: nowMs }, 400);
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const msgId = validated.data.msgId.trim().toLowerCase();
    const roomId = validated.data.roomId.trim().toLowerCase();
    const res = await insertChatMessageAndPrune(env.DB, {
      familyId: auth.device.family_id,
      roomId,
      msgId,
      senderAccountBlindId: validated.data.senderAccountBlindId,
      msgKind: validated.data.msgKind,
      e2eeBodyBlob: validated.data.e2eeBodyBlob,
      sentAtMs: validated.data.sentAtMs,
      nowMs,
    });
    if (!res.ok) {
      return agentJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await broadcastDoEvent(env, {
      familyId: auth.device.family_id,
      frame: {
        type: "CHAT_MESSAGE_CREATED",
        roomId,
        message: {
          msgId,
          roomId,
          senderAccountBlindId: validated.data.senderAccountBlindId,
          msgKind: validated.data.msgKind,
          e2eeBodyBlob: validated.data.e2eeBodyBlob,
          sentAtMs: validated.data.sentAtMs,
        },
      },
    });
    return agentJson({ ok: true, msgId, serverTimeMs: nowMs }, 201);
  }

  // 4e. Single-use 5-min Plugin -> Web handoff token: `POST /api/v1/agent/web-handoff`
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
    const parsedJson = parseStrictJsonBody(bodyRead.bytes);
    if (!parsedJson.ok) {
      return agentJson({ error: parsedJson.error, serverTimeMs: nowMs }, 400);
    }
    const validated = AgentWebHandoffRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return agentJson({ error: "invalid_handoff_payload", serverTimeMs: nowMs }, 400);
    }
    if (
      validated.data.familyId.trim().toLowerCase() !==
      auth.device.family_id.toLowerCase()
    ) {
      return agentJson({ error: "family_mismatch", serverTimeMs: nowMs }, 403);
    }
    const acct = await env.DB.prepare(
      `SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(auth.device.family_id, validated.data.accountBlindId)
      .first<{ account_blind_id: string }>();
    if (!acct) {
      return agentJson({ error: "account_not_in_family", serverTimeMs: nowMs }, 403);
    }
    const issued = await issueWebHandoffToken(env.DB, env.SERVER_ACCESS_PEPPER, {
      familyId: auth.device.family_id,
      accountBlindId: validated.data.accountBlindId,
      nowMs,
    });
    return agentJson({ ...issued, serverTimeMs: nowMs });
  }

  // 5. One-click cryptographic erasure: `DELETE /api/v1/agent/self-erase`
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

  return agentJson({ error: "not_found" }, 404);
}

// ============================================================================
// Subdomain 2: `DASHBOARD_HOST` Handler (Cloudflare Access JWT + Strict CSP)
// ============================================================================

function validateDashboardMutationGuard(
  request: Request,
  expectedDashboardHost: string,
): string | null {
  const xrw = request.headers.get("X-Requested-With")?.trim();
  if (xrw !== "agy-fc-dashboard") {
    return "csrf_header_required";
  }
  const origin = request.headers.get("Origin")?.trim();
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase();
      if (originHost !== expectedDashboardHost) {
        return "origin_mismatch";
      }
    } catch {
      return "origin_mismatch";
    }
  }
  return null;
}

const DASHBOARD_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b1220"/><circle cx="32" cy="32" r="20" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="96 32"/><circle cx="32" cy="32" r="11" fill="none" stroke="#34d399" stroke-width="5" stroke-dasharray="52 18"/></svg>`;

async function handleDashboardHost(
  request: Request,
  url: URL,
  env: Env,
): Promise<Response> {
  const nowMs = getNowMs(env);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Never serve agent endpoints on DASHBOARD_HOST
  if (
    path.startsWith("/api/v1/agent/") ||
    path.startsWith("/api/v1/sync/")
  ) {
    return dashboardJson({ error: "not_found" }, 404);
  }

  // Static Zero-PII Web SPA shell routes (`/`, `/index.html`, `/app.css`, `/app.js`, `/favicon.ico`):
  // - If an explicit `Cf-Access-Jwt-Assertion` or `X-Agy-Admin-Token` header IS supplied on the shell request,
  //   validate it immediately so forged/wrong-AUD edge JWTs are rejected with 401/403.
  // - Otherwise serve the zero-PII static SPA shell with full locked-down CSP headers so browsers
  //   can render the Admin Token Unlock card and `?demo=1` offline preview cleanly!
  const isStaticShellRoute =
    method === "GET" &&
    (path === "/" ||
      path === "/index.html" ||
      path === "/app.css" ||
      path === "/app.js" ||
      path === "/favicon.ico");

  if (isStaticShellRoute) {
    const hasAuthHeader =
      Boolean(request.headers.get("Cf-Access-Jwt-Assertion")?.trim()) ||
      Boolean(request.headers.get("X-Agy-Admin-Token")?.trim());
    if (hasAuthHeader) {
      const shellAuth = await authenticateDashboardAccessRequest(request, env);
      if (!shellAuth.ok) {
        return dashboardJson(
          { error: shellAuth.errorCode, serverTimeMs: nowMs },
          shellAuth.status,
        );
      }
    }

    if (path === "/" || path === "/index.html") {
      return new Response(DASHBOARD_HTML, {
        status: 200,
        headers: buildDashboardSecurityHeaders("text/html; charset=utf-8"),
      });
    }
    if (path === "/app.css") {
      return new Response(DASHBOARD_CSS, {
        status: 200,
        headers: buildDashboardSecurityHeaders("text/css; charset=utf-8"),
      });
    }
    if (path === "/app.js") {
      return new Response(DASHBOARD_JS, {
        status: 200,
        headers: buildDashboardSecurityHeaders(
          "application/javascript; charset=utf-8",
        ),
      });
    }
    return new Response(DASHBOARD_FAVICON_SVG, {
      status: 200,
      headers: buildDashboardSecurityHeaders("image/svg+xml; charset=utf-8"),
    });
  }

  // Public zero-PII family identifier endpoint so browsers can derive PBKDF2 Dual-Key proofs locally
  if (method === "GET" && path === "/api/v1/dashboard/family-info") {
    const fam = await env.DB.prepare(
      `SELECT family_id FROM families LIMIT 1`,
    ).first<{ family_id: string }>();
    if (!fam) {
      return dashboardJson({
        needsBootstrap: true,
        familyId: null,
        v2KeysConfigured: false,
        keyVersion: 0,
        serverTimeMs: nowMs,
      });
    }
    const v2Keys = await getFamilyV2Keys(env.DB, fam.family_id);
    return dashboardJson({
      needsBootstrap: false,
      familyId: fam.family_id,
      v2KeysConfigured: Boolean(v2Keys),
      keyVersion: v2Keys?.key_version ?? 0,
      serverTimeMs: nowMs,
    });
  }

  // Dashboard live WebSocket (`GET /api/v1/dashboard/ws`) using Sec-WebSocket-Protocol proof
  if (method === "GET" && path === "/api/v1/dashboard/ws") {
    const upgrade = request.headers.get("Upgrade")?.toLowerCase();
    if (upgrade !== "websocket") {
      return dashboardJson(
        { error: "websocket_upgrade_required", serverTimeMs: nowMs },
        426,
      );
    }
    const syntheticHeaders = new Headers(request.headers);
    const protoRaw = request.headers.get("Sec-WebSocket-Protocol") ?? "";
    for (const part of protoRaw.split(",").map((s) => s.trim())) {
      if (part.startsWith("proof.")) {
        const bytes = base64OrUrlToBytes(part.slice(6));
        if (bytes) {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
              k?: string;
              v?: string;
              s?: string;
            };
            if (parsed.k === "family" && parsed.v) {
              syntheticHeaders.set("X-Agy-Family-Proof", parsed.v);
            } else if (parsed.k === "owner" && parsed.v) {
              syntheticHeaders.set("X-Agy-Owner-Proof", parsed.v);
            } else if (parsed.k === "admin" && parsed.v) {
              syntheticHeaders.set("X-Agy-Admin-Token", parsed.v);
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
    const stub = getFamilyHubStub(env, wsAuth.principal.familyId);
    return await stub.fetch("https://do.internal/internal/dashboard-ws", {
      method: "GET",
      headers: {
        Upgrade: "websocket",
        "X-Internal-Family-Id": wsAuth.principal.familyId,
        "X-Internal-Viewer-Role": wsAuth.principal.role,
      },
    });
  }

  // Enforce Dual-Mode Zero-Trust Auth (Cloudflare Access RS256 JWT OR DASHBOARD_ADMIN_TOKEN) on ALL API routes
  const accessAuth = await authenticateDashboardAccessRequest(request, env);
  if (!accessAuth.ok) {
    return dashboardJson(
      { error: accessAuth.errorCode, serverTimeMs: nowMs },
      accessAuth.status,
    );
  }

  // Mutation CSRF & size guard for POST/PUT/DELETE `/api/v1/dashboard/*`
  let parsedMutationData: unknown = null;
  if (method !== "GET" && method !== "HEAD") {
    const csrfErr = validateDashboardMutationGuard(
      request,
      env.DASHBOARD_HOST.toLowerCase(),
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
    // Note: `/api/v1/dashboard/members` allows optional `webLoginEmailForHmacOnly`
    // which is immediately hashed with SERVER_ACCESS_PEPPER and discarded;
    // all other routes run strict `findForbiddenWireKey`.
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
    if (path !== "/api/v1/dashboard/members") {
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

    const { adminAccountBlindId, privacyMode, e2eeProfileBlob } =
      parsed.data;
    const familyId = parsed.data.familyId.trim().toLowerCase();

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO families (family_id, privacy_mode, policy_revision, created_at_ms)
         VALUES (?, ?, 1, ?)`,
      ).bind(familyId, privacyMode, nowMs),
      env.DB.prepare(
        `INSERT INTO family_accounts (
           account_blind_id, family_id, role, access_policy,
           access_login_hash, e2ee_profile_blob, updated_at_ms
         ) VALUES (?, ?, 'admin', 'authorized', ?, ?, ?)`,
      ).bind(
        adminAccountBlindId,
        familyId,
        accessAuth.principal.loginHashHex,
        e2eeProfileBlob ?? null,
        nowMs,
      ),
      env.DB.prepare(
        `INSERT INTO member_quota_policies (
           family_id, account_blind_id, bucket_id, allocated_ppm,
           burst_max_ppm, elastic_freeze_floor_ppm, hard_block_enabled, updated_at_ms
         ) VALUES (?, ?, '3p-5h', 250000, 500000, 200000, 1, ?)`,
      ).bind(familyId, adminAccountBlindId, nowMs),
    ]);

    return dashboardJson(
      {
        bootstrapped: true,
        familyId,
        adminAccountBlindId,
        serverTimeMs: nowMs,
      },
      201,
    );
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

  // 1. `GET /api/v1/dashboard/summary`
  if (method === "GET" && path === "/api/v1/dashboard/summary") {
    const stub = getFamilyHubStub(env, member.familyId);
    const [d1Summary, doLiveResp, v2Keys] = await Promise.all([
      queryDashboardSummary(env.DB, member.familyId, nowMs),
      stub.fetch("https://do.internal/internal/live-state", { method: "GET" }),
      getFamilyV2Keys(env.DB, member.familyId),
    ]);
    const liveStateRaw = (
      doLiveResp.ok ? await doLiveResp.json() : null
    ) as Record<string, unknown> | null;

    if (member.role !== "admin") {
      // STRICT MEMBER PRIVACY VIEW: current-moment overall usage snapshot + reconciliation ONLY!
      // Scrub per-seat timestamps (`updatedAtMs`) & hide non-authorized pending grants.
      const sanitizedLiveLedger = Array.isArray(liveStateRaw?.liveLedger)
        ? (liveStateRaw!.liveLedger as Array<Record<string, unknown>>).map(
            (r) => ({
              accountBlindId: r.accountBlindId,
              bucketId: r.bucketId,
              windowResetAtMs: r.windowResetAtMs,
              usedEstimatedPpm: r.usedEstimatedPpm,
              officialRemPpm: r.officialRemPpm,
            }),
          )
        : [];
      return dashboardJson({
        needsBootstrap: false,
        serverTimeMs: nowMs,
        viewer: {
          accountBlindId: member.accountBlindId,
          role: member.role,
          accessPolicy: member.accessPolicy,
          authScope: member.authScope,
        },
        family: d1Summary.family,
        v2KeysConfigured: Boolean(v2Keys),
        todayKey: d1Summary.todayKey,
        todayTotals: d1Summary.todayTotals,
        calibrations: d1Summary.calibrations,
        pendingGrants:
          member.accessPolicy === "authorized" ? d1Summary.pendingGrants : [],
        liveState: liveStateRaw
          ? {
              serverTimeMs: liveStateRaw.serverTimeMs,
              liveLedger: sanitizedLiveLedger,
              activeLeases: liveStateRaw.activeLeases ?? [],
              reconciliation: liveStateRaw.reconciliation ?? [],
              installedMemberBlindIds:
                liveStateRaw.installedMemberBlindIds ?? [],
            }
          : null,
      });
    }

    return dashboardJson({
      needsBootstrap: false,
      serverTimeMs: nowMs,
      viewer: {
        accountBlindId: member.accountBlindId,
        role: member.role,
      },
      v2KeysConfigured: Boolean(v2Keys),
      wrappedFamilyKeyForOwnerBlob:
        member.authScope === "owner_key"
          ? v2Keys?.wrapped_family_key_for_owner_blob ?? null
          : undefined,
      ...d1Summary,
      liveState: liveStateRaw,
    });
  }

  // 2. `GET /api/v1/dashboard/trends` (Owner / Admin ONLY — members cannot inspect history!)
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

  // 3. `GET /api/v1/dashboard/members` (6-seat Permission x Plugin Installed Matrix)
  if (method === "GET" && path === "/api/v1/dashboard/members") {
    const membersPayload = await queryDashboardMembers(
      env.DB,
      member.familyId,
      nowMs,
    );
    if (member.role !== "admin") {
      return dashboardJson({
        serverTimeMs: nowMs,
        todayKey: membersPayload.todayKey,
        members: membersPayload.members.map((m) => ({
          accountBlindId: m.accountBlindId,
          role: m.role,
          accessPolicy: m.accessPolicy,
          hasPin: m.hasPin,
          pluginInstalled: m.pluginInstalled,
          activeStatus: m.activeStatus,
          e2eeProfileBlob: m.e2eeProfileBlob,
          policies: m.policies,
          todayUsage: m.todayUsage,
        })),
        devices: [],
      });
    }
    return dashboardJson({
      serverTimeMs: nowMs,
      ...membersPayload,
    });
  }

  // 4. `POST|PUT /api/v1/dashboard/members` (Admin upserts blind member slot)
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

    // Enforce Google Family hard 6-seat cap when adding a brand new member slot
    const existingMember = await env.DB.prepare(
      `SELECT account_blind_id FROM family_accounts WHERE family_id = ? AND account_blind_id = ?`,
    )
      .bind(member.familyId, d.accountBlindId)
      .first<{ account_blind_id: string }>();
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
    }
    let nextLoginHash: string | null | undefined = undefined;
    if (d.accessPolicy === "restricted" || d.clearWebLogin) {
      nextLoginHash = null;
    } else if (d.webLoginEmailForHmacOnly) {
      nextLoginHash = await computeAccessLoginHashHex(
        env.SERVER_ACCESS_PEPPER,
        d.webLoginEmailForHmacOnly,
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

    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: revRow?.policy_revision ?? 1,
      reason: "member_updated",
      accountBlindId: d.accountBlindId,
    });

    return dashboardJson({
      ok: true,
      policyRevision: revRow?.policy_revision ?? 1,
      serverTimeMs: nowMs,
    });
  }

  // 5. `POST /api/v1/dashboard/devices` (Admin revokes device or updates E2EE device label)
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
    if (parsed.data.action === "revoke") {
      await env.DB.prepare(
        `UPDATE devices SET status = 'revoked' WHERE family_id = ? AND device_id = ?`,
      )
        .bind(member.familyId, parsed.data.deviceId)
        .run();
      const stub = getFamilyHubStub(env, member.familyId);
      await stub.fetch("https://do.internal/internal/erase-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: member.familyId,
          deviceId: parsed.data.deviceId,
        } satisfies InternalEraseDeviceRequest),
      });
    } else {
      await env.DB.prepare(
        `UPDATE devices SET e2ee_device_label = ? WHERE family_id = ? AND device_id = ?`,
      )
        .bind(
          parsed.data.e2eeDeviceLabel ?? null,
          member.familyId,
          parsed.data.deviceId,
        )
        .run();
    }
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  // 6. `POST|PUT /api/v1/dashboard/policies` (Admin updates 6-choose-N quota policies)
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

    const stmts: D1PreparedStatement[] = parsed.data.policies.map((p) =>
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
    stmts.push(
      env.DB.prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      ).bind(member.familyId),
    );

    await env.DB.batch(stmts);
    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: revRow?.policy_revision ?? 1,
      reason: "policy_updated",
    });

    return dashboardJson({
      ok: true,
      policyRevision: revRow?.policy_revision ?? 1,
      serverTimeMs: nowMs,
    });
  }

  // 7. `POST /api/v1/dashboard/enroll-code` (Admin issues 15-min one-time enrollment code)
  if (method === "POST" && path === "/api/v1/dashboard/enroll-code") {
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }
    const issued = await issueOneTimeEnrollmentCode(
      env.DB,
      member.familyId,
      nowMs,
    );
    return dashboardJson({
      ...issued,
      serverTimeMs: nowMs,
    });
  }

  // 8. `GET|POST /api/v1/dashboard/grants` (Window-scoped democratic majority voting)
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
            { error: "cannot_request_grant_for_other_member", serverTimeMs: nowMs },
            403,
          );
        }
      }
      const grantId = (parsed.data.grantId ?? crypto.randomUUID()).toLowerCase();
      const created = await createMajorityGrant(env.DB, {
        grantId,
        familyId: member.familyId,
        accountBlindId: parsed.data.accountBlindId,
        bucketId: parsed.data.bucketId,
        windowResetAtMs: parsed.data.windowResetAtMs,
        extraPpm: parsed.data.extraPpm,
        e2eeReasonBlob: parsed.data.e2eeReasonBlob ?? null,
        nowMs,
      });

      await broadcastDoEvent(env, {
        familyId: member.familyId,
        reloadPolicy: true,
        frame: {
          type: "GRANT_REQUEST_CREATED",
          grant: created,
        },
      });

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
      } else {
        await broadcastDoEvent(env, {
          familyId: member.familyId,
          reloadPolicy: true,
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

    // `op === "decide"` -> Admin direct decision (legacy compatibility)
    if (member.role !== "admin") {
      return dashboardJson({ error: "admin_required", serverTimeMs: nowMs }, 403);
    }

    const grantRow = await env.DB.prepare(
      `SELECT grant_id, account_blind_id, bucket_id, extra_ppm
       FROM quota_override_grants
       WHERE family_id = ? AND grant_id = ?`,
    )
      .bind(member.familyId, parsed.data.grantId)
      .first<{
        grant_id: string;
        account_blind_id: string;
        bucket_id: string;
        extra_ppm: number;
      }>();

    if (!grantRow) {
      return dashboardJson({ error: "grant_not_found", serverTimeMs: nowMs }, 404);
    }

    await env.DB.batch([
      env.DB.prepare(
        `UPDATE quota_override_grants
         SET status = ?, decided_at_ms = ?
         WHERE family_id = ? AND grant_id = ?`,
      ).bind(parsed.data.decision, nowMs, member.familyId, parsed.data.grantId),
      env.DB.prepare(
        `UPDATE families SET policy_revision = policy_revision + 1 WHERE family_id = ?`,
      ).bind(member.familyId),
    ]);

    const revRow = await env.DB.prepare(
      `SELECT policy_revision FROM families WHERE family_id = ?`,
    )
      .bind(member.familyId)
      .first<{ policy_revision: number }>();

    await notifyDoPolicyUpdated(env, {
      familyId: member.familyId,
      policyRevision: revRow?.policy_revision ?? 1,
      reason: "grant_decided",
      grantId: grantRow.grant_id,
      accountBlindId: grantRow.account_blind_id,
      bucketId: grantRow.bucket_id,
      extraPpm: parsed.data.decision === "approved" ? grantRow.extra_ppm : 0,
    });

    return dashboardJson({
      ok: true,
      grantId: grantRow.grant_id,
      decision: parsed.data.decision,
      policyRevision: revRow?.policy_revision ?? 1,
      serverTimeMs: nowMs,
    });
  }

  // 9. `GET /api/v1/dashboard/events` (Owner / Admin ONLY — members blocked!)
  if (method === "GET" && path === "/api/v1/dashboard/events") {
    if (member.role !== "admin") {
      return dashboardJson(
        { error: "owner_key_required", serverTimeMs: nowMs },
        403,
      );
    }
    const beforeParam = url.searchParams.get("beforeMinuteMs");
    const limitParam = Number(url.searchParams.get("limit") ?? "25");
    const beforeMs =
      beforeParam !== null && /^\d+$/.test(beforeParam)
        ? Number(beforeParam)
        : null;
    const page = await queryDashboardEventsPage(
      env.DB,
      member.familyId,
      beforeMs,
      Number.isFinite(limitParam) ? limitParam : 25,
    );
    return dashboardJson({
      serverTimeMs: nowMs,
      ...page,
    });
  }

  // 10. `POST /api/v1/dashboard/v2-keys` (Admin / Owner sets up Dual-Key + ECDH P-256)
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

  // 11. `GET /api/v1/dashboard/owner/models` (STRICT Owner / Admin ONLY!)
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

  // 12. `POST /api/v1/dashboard/member-pin` (Admin sets 6-digit personal Web PIN for a seat)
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
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  // 13. `POST /api/v1/dashboard/seat-claim` (Member claims seat with 6-digit PIN)
  if (method === "POST" && path === "/api/v1/dashboard/seat-claim") {
    const parsed = DashboardSeatClaimSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson({ error: "invalid_claim_payload", serverTimeMs: nowMs }, 400);
    }
    const claimRes = await claimWebMemberSessionWithPin(
      env.DB,
      env.SERVER_ACCESS_PEPPER,
      {
        familyId: member.familyId,
        accountBlindId: parsed.data.accountBlindId,
        memberPin: parsed.data.memberPin,
        nowMs,
      },
    );
    if (!claimRes.ok) {
      return dashboardJson(
        { error: claimRes.errorCode, serverTimeMs: nowMs },
        claimRes.status,
      );
    }
    return dashboardJson({ ...claimRes, serverTimeMs: nowMs });
  }

  // 14. `POST /api/v1/dashboard/handoff/redeem` (Redeem 5-min Plugin -> Web handoff token)
  if (method === "POST" && path === "/api/v1/dashboard/handoff/redeem") {
    const parsed = DashboardHandoffRedeemSchema.safeParse(parsedMutationData);
    if (!parsed.success) {
      return dashboardJson({ error: "invalid_handoff_payload", serverTimeMs: nowMs }, 400);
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

  // 15. Standalone <=6-member E2EE Family Group Chat (Dashboard API)
  if (method === "GET" && path === "/api/v1/dashboard/chat/rooms") {
    const data = await listChatRoomsForAccount(env.DB, {
      familyId: member.familyId,
      accountBlindId: member.accountBlindId || null,
      isAdmin: member.role === "admin",
    });
    return dashboardJson({ serverTimeMs: nowMs, ...data });
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/rooms") {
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
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return dashboardJson(
      {
        ok: true,
        roomId: res.roomId,
        memberAccountBlindIds: res.memberAccountBlindIds,
        serverTimeMs: nowMs,
      },
      201,
    );
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/rooms/members") {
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
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    return dashboardJson({ ok: true, serverTimeMs: nowMs });
  }

  if (method === "GET" && path === "/api/v1/dashboard/chat/messages") {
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
    return dashboardJson({ serverTimeMs: nowMs, messages: res.messages });
  }

  if (method === "POST" && path === "/api/v1/dashboard/chat/messages") {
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
    const msgId = (parsed.data.msgId ?? crypto.randomUUID()).toLowerCase();
    const roomId = parsed.data.roomId.toLowerCase();
    const res = await insertChatMessageAndPrune(env.DB, {
      familyId: member.familyId,
      roomId,
      msgId,
      senderAccountBlindId: member.accountBlindId,
      msgKind: parsed.data.msgKind,
      e2eeBodyBlob: parsed.data.e2eeBodyBlob,
      sentAtMs: nowMs,
      nowMs,
    });
    if (!res.ok) {
      return dashboardJson({ error: res.errorCode, serverTimeMs: nowMs }, res.status);
    }
    await broadcastDoEvent(env, {
      familyId: member.familyId,
      frame: {
        type: "CHAT_MESSAGE_CREATED",
        roomId,
        message: {
          msgId,
          roomId,
          senderAccountBlindId: member.accountBlindId,
          msgKind: parsed.data.msgKind,
          e2eeBodyBlob: parsed.data.e2eeBodyBlob,
          sentAtMs: nowMs,
        },
      },
    });
    return dashboardJson({ ok: true, msgId, serverTimeMs: nowMs }, 201);
  }

  return dashboardJson({ error: "not_found" }, 404);
}

// ============================================================================
// Worker Entrypoint — Strict Physical `Host` Header Isolation
// ============================================================================

export default {
  async fetch(
    request: Request,
    env: Env,
    _ctx?: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const hostname = extractNormalizedHostname(request);
    const agentHost = (env.AGENT_API_HOST ?? "").trim().toLowerCase();
    const dashboardHost = (env.DASHBOARD_HOST ?? "").trim().toLowerCase();

    if (agentHost && hostname === agentHost) {
      return await handleAgentApiHost(request, url, env);
    }

    if (dashboardHost && hostname === dashboardHost) {
      return await handleDashboardHost(request, url, env);
    }

    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  },
};
