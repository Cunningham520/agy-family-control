import {
  CLOCK_SKEW_MAX_MS,
  UuidLikeSchema,
  base64OrUrlToBytes,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "./types.ts";

export const EMPTY_BODY_SHA256_HEX =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

export interface CanonicalRequestParts {
  method: string;
  pathAndQuery: string;
  deviceId: string;
  timestampMs: string;
  nonce: string;
  bodySha256Hex: string;
}

/**
 * Exact 7-line Canonical String per docs/03 §4.2:
 *   agy-fc-sig-v1\n
 *   <HTTP_METHOD>\n
 *   <PATH_AND_QUERY>\n
 *   <X-Agy-Device-Id>\n
 *   <X-Agy-Timestamp>\n
 *   <X-Agy-Nonce>\n
 *   <SHA256_HEX(RAW_REQUEST_BODY)>
 */
export function buildCanonicalSignatureString(
  parts: CanonicalRequestParts,
): string {
  return [
    "agy-fc-sig-v1",
    parts.method.toUpperCase(),
    parts.pathAndQuery,
    parts.deviceId.trim().toLowerCase(),
    parts.timestampMs,
    parts.nonce.trim(),
    parts.bodySha256Hex.toLowerCase(),
  ].join("\n");
}

export async function importEd25519SpkiPublicKey(
  publicKeySpkiB64: string,
): Promise<CryptoKey | null> {
  const derBytes = base64OrUrlToBytes(publicKeySpkiB64);
  // Standard Ed25519 SubjectPublicKeyInfo DER is 44 bytes
  if (!derBytes || derBytes.byteLength < 32 || derBytes.byteLength > 128) {
    return null;
  }
  try {
    return await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(derBytes),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
  } catch {
    return null;
  }
}

export interface EnrolledDeviceRecord {
  device_id: string;
  family_id: string;
  public_key_spki_b64: string;
  status: "active" | "revoked";
  last_flushed_at_ms: number;
  bound_account_blind_id?: string | null;
}

export type AgentAuthResult =
  | {
      ok: true;
      device: EnrolledDeviceRecord;
      nonce: string;
      timestampMs: number;
      bodyBytes: Uint8Array;
      bodySha256Hex: string;
      requestedWsSubprotocol: string | null;
      requestedAccountBlindId: string | null;
    }
  | {
      ok: false;
      status: 400 | 401 | 403;
      errorCode:
        | "missing_auth_headers"
        | "invalid_auth_headers"
        | "clock_skew"
        | "device_not_active"
        | "invalid_signature";
      serverTimeMs: number;
    };

function extractWebSocketSubprotocolAuth(secWsProtocolHeader: string | null): {
  requestedWsSubprotocol: string | null;
  authEnvelope: {
    d: string;
    t: string;
    n: string;
    s: string;
    a: string | null;
  } | null;
} {
  if (!secWsProtocolHeader) {
    return { requestedWsSubprotocol: null, authEnvelope: null };
  }

  const tokens = secWsProtocolHeader
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  const requestedWsSubprotocol = tokens.includes("agy-fc-ws-v1")
    ? "agy-fc-ws-v1"
    : null;

  const authToken = tokens.find((tok) => tok.startsWith("auth."));
  if (!authToken) {
    return { requestedWsSubprotocol, authEnvelope: null };
  }

  const b64Part = authToken.slice("auth.".length);
  const decodedBytes = base64OrUrlToBytes(b64Part);
  if (!decodedBytes || decodedBytes.byteLength > 2048) {
    return { requestedWsSubprotocol, authEnvelope: null };
  }

  try {
    const jsonText = new TextDecoder("utf-8", { fatal: true }).decode(
      decodedBytes,
    );
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const allowedKeys = new Set(["d", "t", "n", "s", "a"]);
    for (const k of Object.keys(parsed)) {
      if (!allowedKeys.has(k)) {
        return { requestedWsSubprotocol, authEnvelope: null };
      }
    }
    const d = typeof parsed.d === "string" ? parsed.d.trim() : "";
    const t =
      typeof parsed.t === "string"
        ? parsed.t.trim()
        : typeof parsed.t === "number"
          ? String(parsed.t)
          : "";
    const n = typeof parsed.n === "string" ? parsed.n.trim() : "";
    const s = typeof parsed.s === "string" ? parsed.s.trim() : "";
    const aRaw = typeof parsed.a === "string" ? parsed.a.trim().toLowerCase() : "";
    const a = /^[0-9a-f]{64}$/.test(aRaw) ? aRaw : null;

    if (!d || !t || !n || !s) {
      return { requestedWsSubprotocol, authEnvelope: null };
    }
    return {
      requestedWsSubprotocol,
      authEnvelope: { d, t, n, s, a },
    };
  } catch {
    return { requestedWsSubprotocol, authEnvelope: null };
  }
}

/**
 * Verifies Ed25519 request headers and signature per docs/03 §4.2 Steps 1 & 2.
 * On WebSocket upgrade requests (`allowWebSocketProtocolAuth: true`), also supports
 * extracting `{ d, t, n, s }` from `Sec-WebSocket-Protocol: agy-fc-ws-v1, auth.<b64url>`.
 * Step 3 (atomic 120s `(deviceId + ":" + nonce)` anti-replay insertion) is
 * executed inside `FamilyHubDO` embedded SQLite (`seen_nonces`).
 */
export async function verifyAgentEd25519Request(params: {
  request: Request;
  rawBodyBytes: Uint8Array;
  nowMs: number;
  lookupDevice: (deviceId: string) => Promise<EnrolledDeviceRecord | null>;
  allowWebSocketProtocolAuth?: boolean;
}): Promise<AgentAuthResult> {
  const {
    request,
    rawBodyBytes,
    nowMs,
    lookupDevice,
    allowWebSocketProtocolAuth = false,
  } = params;

  const wsProtoInfo = extractWebSocketSubprotocolAuth(
    request.headers.get("Sec-WebSocket-Protocol"),
  );

  let rawDeviceId = request.headers.get("X-Agy-Device-Id")?.trim() ?? "";
  let timestampHeader = request.headers.get("X-Agy-Timestamp")?.trim() ?? "";
  let nonce = request.headers.get("X-Agy-Nonce")?.trim() ?? "";
  let signatureB64 = request.headers.get("X-Agy-Signature")?.trim() ?? "";

  if (
    allowWebSocketProtocolAuth &&
    (!rawDeviceId || !timestampHeader || !nonce || !signatureB64) &&
    wsProtoInfo.authEnvelope
  ) {
    rawDeviceId = wsProtoInfo.authEnvelope.d;
    timestampHeader = wsProtoInfo.authEnvelope.t;
    nonce = wsProtoInfo.authEnvelope.n;
    signatureB64 = wsProtoInfo.authEnvelope.s;
  }

  const deviceId = rawDeviceId.toLowerCase();

  if (!deviceId || !timestampHeader || !nonce || !signatureB64) {
    return {
      ok: false,
      status: 401,
      errorCode: "missing_auth_headers",
      serverTimeMs: nowMs,
    };
  }

  if (
    !UuidLikeSchema.safeParse(deviceId).success ||
    !/^\d{10,16}$/.test(timestampHeader) ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(nonce)
  ) {
    return {
      ok: false,
      status: 401,
      errorCode: "invalid_auth_headers",
      serverTimeMs: nowMs,
    };
  }

  const timestampMs = Number(timestampHeader);
  if (!Number.isSafeInteger(timestampMs)) {
    return {
      ok: false,
      status: 401,
      errorCode: "invalid_auth_headers",
      serverTimeMs: nowMs,
    };
  }

  // Step 1: Check |now - timestamp| <= 60_000 ms BEFORE D1 or crypto work
  if (Math.abs(nowMs - timestampMs) > CLOCK_SKEW_MAX_MS) {
    return {
      ok: false,
      status: 401,
      errorCode: "clock_skew",
      serverTimeMs: nowMs,
    };
  }

  const sigBytes = base64OrUrlToBytes(signatureB64);
  if (!sigBytes || sigBytes.byteLength !== 64) {
    return {
      ok: false,
      status: 401,
      errorCode: "invalid_signature",
      serverTimeMs: nowMs,
    };
  }

  // Step 2: Lookup enrolled active device public key and verify Ed25519 signature
  const device = await lookupDevice(deviceId);
  if (!device || device.status !== "active") {
    return {
      ok: false,
      status: 401,
      errorCode: "device_not_active",
      serverTimeMs: nowMs,
    };
  }

  const publicKey = await importEd25519SpkiPublicKey(device.public_key_spki_b64);
  if (!publicKey) {
    return {
      ok: false,
      status: 401,
      errorCode: "invalid_signature",
      serverTimeMs: nowMs,
    };
  }

  const bodySha256Hex =
    rawBodyBytes.byteLength === 0
      ? EMPTY_BODY_SHA256_HEX
      : await sha256Hex(rawBodyBytes);

  const url = new URL(request.url);
  const canonicalString = buildCanonicalSignatureString({
    method: request.method,
    pathAndQuery: `${url.pathname}${url.search}`,
    deviceId,
    timestampMs: timestampHeader,
    nonce,
    bodySha256Hex,
  });

  let verified = false;
  try {
    verified = await crypto.subtle.verify(
      { name: "Ed25519" },
      publicKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(utf8Bytes(canonicalString)),
    );
  } catch {
    verified = false;
  }

  if (!verified) {
    return {
      ok: false,
      status: 401,
      errorCode: "invalid_signature",
      serverTimeMs: nowMs,
    };
  }

  return {
    ok: true,
    device,
    nonce,
    timestampMs,
    bodyBytes: rawBodyBytes,
    bodySha256Hex,
    requestedWsSubprotocol: wsProtoInfo.requestedWsSubprotocol,
    requestedAccountBlindId: wsProtoInfo.authEnvelope?.a ?? null,
  };
}
