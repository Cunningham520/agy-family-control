import { webcrypto } from "node:crypto";
import type { E2eeRecordType } from "./schemas.ts";

const subtle = webcrypto.subtle;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 600_000;
export const EMPTY_BODY_SHA256_HEX =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

// ============================================================================
// Encoding Helpers (Hex & Base64URL without padding)
// ============================================================================

export function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error("Invalid hex string");
  }
  return new Uint8Array(Buffer.from(hex, "hex"));
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(b64url)) {
    throw new Error("Invalid base64url string");
  }
  return new Uint8Array(Buffer.from(b64url, "base64url"));
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function base64ToBytes(b64: string): Uint8Array {
  const std = b64.trim().replace(/-/g, "+").replace(/_/g, "/");
  return new Uint8Array(Buffer.from(std, "base64"));
}

/**
 * Best-effort in-place memory zeroization for sensitive buffers.
 */
export function zeroizeBytes(buf: Uint8Array | Buffer | null | undefined): void {
  if (buf) {
    buf.fill(0);
  }
}

export async function sha256Bytes(
  data: Uint8Array | string,
): Promise<Uint8Array> {
  const input = typeof data === "string" ? textEncoder.encode(data) : data;
  const digest = await subtle.digest("SHA-256", input);
  return new Uint8Array(digest);
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  return bytesToHex(await sha256Bytes(data));
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

/**
 * Computes a deterministic SHA-256 hex digest over any JSON-serializable payload.
 */
export async function computePayloadHash(payload: unknown): Promise<string> {
  return sha256Hex(stableStringify(payload));
}

// ============================================================================
// Layer 1: Family Passkey & Domain-Separated Key Derivation (docs/03 §4.1)
// ============================================================================

export function generateFamilyPasskey(): string {
  const entropy = new Uint8Array(32);
  webcrypto.getRandomValues(entropy);
  const encoded = bytesToBase64Url(entropy);
  zeroizeBytes(entropy);
  return `agy-fam-v1-${encoded}`;
}

export async function computeFamilyKdfSalt(
  familyId: string,
): Promise<Uint8Array> {
  const normalizedFamilyId = familyId.trim().toLowerCase();
  return sha256Bytes(`agy-fc-salt-v1:${normalizedFamilyId}`);
}

export interface DerivedFamilyKeys {
  readonly familyId: string;
  /** Raw 32-byte master key suitable ONLY for sealing into Win32 CurrentUser DPAPI. Call `zeroizeMasterKey()` once sealed. */
  readonly kMasterRaw: Uint8Array;
  /** HMAC-SHA256 key for `account_blind_id` derivation (`info = "agy-fc/v1/account-blind"`). */
  readonly kBlind: webcrypto.CryptoKey;
  /** AES-256-GCM key for E2EE payload encryption (`info = "agy-fc/v1/aes-256-gcm"`). */
  readonly kE2ee: webcrypto.CryptoKey;
  /** HMAC-SHA256 key for `device_pseudonym_key` derivation (`info = "agy-fc/v1/session-domain"`). */
  readonly kSess: webcrypto.CryptoKey;
  /** Deterministic 64-hex Web login proof derived locally from Family Key (`info = "agy-fc/v2/member-web-auth"`). Raw passkey never leaves device! */
  readonly memberAuthProofHex: string;
  /** HMAC-SHA256 base key for E2EE family group chat rooms (`info = "agy-fc/v2/family-chat"`). */
  readonly kChatBase: webcrypto.CryptoKey;
  zeroizeMasterKey(): void;
}

/**
 * Expands an already-derived 32-byte `K_master` into domain-separated subkeys via `HKDF-SHA256`.
 */
export async function deriveSubkeysFromMasterKey(
  kMasterRaw: Uint8Array,
  familyId: string,
): Promise<DerivedFamilyKeys> {
  if (kMasterRaw.byteLength !== 32) {
    throw new Error(`Expected 32-byte K_master, got ${kMasterRaw.byteLength}`);
  }
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const salt = await computeFamilyKdfSalt(normalizedFamilyId);
  const masterCopy = new Uint8Array(kMasterRaw);

  const hkdfBaseKey = await subtle.importKey(
    "raw",
    masterCopy,
    "HKDF",
    false,
    ["deriveBits", "deriveKey"],
  );

  const [kBlind, kE2ee, kSess, memberAuthBits, kChatBase] = await Promise.all([
    subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: textEncoder.encode("agy-fc/v1/account-blind"),
      },
      hkdfBaseKey,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    ),
    subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: textEncoder.encode("agy-fc/v1/aes-256-gcm"),
      },
      hkdfBaseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
    subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: textEncoder.encode("agy-fc/v1/session-domain"),
      },
      hkdfBaseKey,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign", "verify"],
    ),
    subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: textEncoder.encode("agy-fc/v2/member-web-auth"),
      },
      hkdfBaseKey,
      256,
    ),
    subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt,
        info: textEncoder.encode("agy-fc/v2/family-chat"),
      },
      hkdfBaseKey,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"],
    ),
  ]);

  const memberAuthProofHex = bytesToHex(new Uint8Array(memberAuthBits));

  return {
    familyId: normalizedFamilyId,
    kMasterRaw: masterCopy,
    kBlind,
    kE2ee,
    kSess,
    memberAuthProofHex,
    kChatBase,
    zeroizeMasterKey() {
      zeroizeBytes(masterCopy);
    },
  };
}

/**
 * Derives `K_master` (PBKDF2-HMAC-SHA256, 600,000 iterations) and expands `K_blind`, `K_e2ee`, `K_sess` (HKDF-SHA256).
 */
export async function deriveFamilyKeys(
  passkey: string,
  familyId: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<DerivedFamilyKeys> {
  const trimmedPasskey = passkey.trim();
  if (trimmedPasskey.length < 12) {
    throw new Error("Family Passkey must be at least 12 characters");
  }
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const salt = await computeFamilyKdfSalt(normalizedFamilyId);
  const passkeyBytes = textEncoder.encode(trimmedPasskey);

  try {
    const baseKey = await subtle.importKey(
      "raw",
      passkeyBytes,
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const masterBits = await subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt,
        iterations,
      },
      baseKey,
      256,
    );
    const kMasterRaw = new Uint8Array(masterBits);
    const derived = await deriveSubkeysFromMasterKey(
      kMasterRaw,
      normalizedFamilyId,
    );
    zeroizeBytes(kMasterRaw);
    return derived;
  } finally {
    zeroizeBytes(passkeyBytes);
  }
}

// ============================================================================
// Layer 2: Irreversible Pseudonymization (account_blind_id & event_id)
// ============================================================================

export async function computeAccountBlindId(
  kBlind: webcrypto.CryptoKey,
  email: string,
): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) {
    throw new Error("Invalid email format for blind ID computation");
  }
  const emailBytes = textEncoder.encode(normalized);
  try {
    const mac = await subtle.sign("HMAC", kBlind, emailBytes);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(emailBytes);
  }
}

/**
 * `device_pseudonym_key = HMAC-SHA256(K_sess, UTF8(device_id))` (`docs/03` §4.1)
 */
export async function deriveDevicePseudonymKey(
  kSess: webcrypto.CryptoKey,
  deviceId: string,
): Promise<webcrypto.CryptoKey> {
  const normalizedDeviceId = deviceId.trim().toLowerCase();
  const rawKeyBuf = await subtle.sign(
    "HMAC",
    kSess,
    textEncoder.encode(normalizedDeviceId),
  );
  const rawBytes = new Uint8Array(rawKeyBuf);
  try {
    return await subtle.importKey(
      "raw",
      rawBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
  } finally {
    zeroizeBytes(rawBytes);
  }
}

function writeUint64BigEndian(target: Uint8Array, offset: number, value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Invalid u64 integer value: ${value}`);
  }
  const big = BigInt(value);
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setBigUint64(offset, big, false);
}

/**
 * Domain-separated length-prefixed idempotent event ID (`docs/03` §4.1):
 * `HMAC-SHA256(device_pseudonym_key, "agy-event-v2\0" || u64be(byteLen(conversationId)) || UTF8(conversationId) || u64be(stepIndex))`
 */
export async function computeIdempotentEventId(
  devicePseudonymKey: webcrypto.CryptoKey,
  conversationId: string,
  stepIndex: number,
): Promise<string> {
  const prefix = textEncoder.encode("agy-event-v2\0");
  const convBytes = textEncoder.encode(conversationId);
  const preimage = new Uint8Array(prefix.byteLength + 8 + convBytes.byteLength + 8);

  preimage.set(prefix, 0);
  writeUint64BigEndian(preimage, prefix.byteLength, convBytes.byteLength);
  preimage.set(convBytes, prefix.byteLength + 8);
  writeUint64BigEndian(
    preimage,
    prefix.byteLength + 8 + convBytes.byteLength,
    stepIndex,
  );

  try {
    const mac = await subtle.sign("HMAC", devicePseudonymKey, preimage);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(convBytes);
    zeroizeBytes(preimage);
  }
}

/**
 * Domain-separated length-prefixed pseudonymous session key:
 * `HMAC-SHA256(device_pseudonym_key, "agy-session-v2\0" || u64be(byteLen(conversationId)) || UTF8(conversationId))`
 */
export async function computePseudonymousSessionKey(
  devicePseudonymKey: webcrypto.CryptoKey,
  conversationId: string,
): Promise<string> {
  const prefix = textEncoder.encode("agy-session-v2\0");
  const convBytes = textEncoder.encode(conversationId);
  const preimage = new Uint8Array(prefix.byteLength + 8 + convBytes.byteLength);

  preimage.set(prefix, 0);
  writeUint64BigEndian(preimage, prefix.byteLength, convBytes.byteLength);
  preimage.set(convBytes, prefix.byteLength + 8);

  try {
    const mac = await subtle.sign("HMAC", devicePseudonymKey, preimage);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(convBytes);
    zeroizeBytes(preimage);
  }
}

// ============================================================================
// Layer 3: AES-256-GCM E2EE with 6-Category Strict AAD Binding (docs/03 §4.1)
// ============================================================================

export type E2eeAadContext =
  | {
      familyId: string;
      recordType: "member_profile";
      accountBlindId: string;
    }
  | {
      familyId: string;
      recordType: "device_label";
      deviceId: string;
    }
  | {
      familyId: string;
      recordType: "event_detail";
      accountBlindId: string;
      eventId: string;
      occurredMinuteMs: number;
    }
  | {
      familyId: string;
      recordType: "rollup_detail";
      accountBlindId: string;
      bucketId: string;
      dayKey: string;
    }
  | {
      familyId: string;
      recordType: "lease_hint";
      leaseId: string;
      bucketId: string;
      expiresAtMs: number;
    }
  | {
      familyId: string;
      recordType: "grant_note";
      grantId: string;
      accountBlindId: string;
      windowResetAtMs: number;
    }
  | {
      familyId: string;
      recordType: "chat_room_name";
      roomId: string;
      keyVersion: number;
    }
  | {
      familyId: string;
      recordType: "chat_msg";
      roomId: string;
      msgId: string;
      sentAtMs: number;
    }
  | {
      familyId: string;
      recordType: "owner_model_summary";
      accountBlindId: string;
      bucketId: string;
      scopeKey: string;
    };

export function resolveAadComponents(ctx: E2eeAadContext): {
  familyId: string;
  recordType: E2eeRecordType;
  subjectId: string;
  timeScope: string;
} {
  const familyId = ctx.familyId.trim().toLowerCase();
  switch (ctx.recordType) {
    case "member_profile":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.accountBlindId.toLowerCase(),
        timeScope: "0",
      };
    case "device_label":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.deviceId.toLowerCase(),
        timeScope: "0",
      };
    case "event_detail":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.eventId.toLowerCase()}`,
        timeScope: String(ctx.occurredMinuteMs),
      };
    case "rollup_detail":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: ctx.dayKey,
      };
    case "lease_hint":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.leaseId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: String(ctx.expiresAtMs),
      };
    case "grant_note":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.grantId.toLowerCase()}:${ctx.accountBlindId.toLowerCase()}`,
        timeScope: String(ctx.windowResetAtMs),
      };
    case "chat_room_name":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.roomId.toLowerCase(),
        timeScope: String(ctx.keyVersion),
      };
    case "chat_msg":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.roomId.toLowerCase()}:${ctx.msgId.toLowerCase()}`,
        timeScope: String(ctx.sentAtMs),
      };
    case "owner_model_summary":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: ctx.scopeKey,
      };
  }
}

export function buildE2eeAadString(ctx: E2eeAadContext): string {
  const { familyId, recordType, subjectId, timeScope } =
    resolveAadComponents(ctx);
  return `agy-fc-e2ee-v1|${familyId}|${recordType}|${subjectId}|${timeScope}`;
}

/**
 * Encrypts a JSON-serializable payload with `AES-256-GCM` (fresh 96-bit IV + 128-bit AuthTag + strict AAD).
 * Output wire format: `v1.<iv_12b_b64url>.<ciphertext_and_16b_tag_b64url>`
 */
export async function encryptE2eeBlob(
  kE2ee: webcrypto.CryptoKey,
  payload: unknown,
  aadContext: E2eeAadContext,
): Promise<string> {
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const aadBytes = textEncoder.encode(buildE2eeAadString(aadContext));
  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));

  try {
    const cipherBuf = await subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aadBytes,
        tagLength: 128,
      },
      kE2ee,
      plaintextBytes,
    );
    return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
  } finally {
    zeroizeBytes(plaintextBytes);
  }
}

/**
 * Authenticates and decrypts a `v1.<iv>.<ciphertext_tag>` E2EE blob.
 * Throws immediately if the AAD (family/member/date/lease/window) or ciphertext was tampered with.
 */
export async function decryptE2eeBlob<T = unknown>(
  kE2ee: webcrypto.CryptoKey,
  cipherBlob: string,
  aadContext: E2eeAadContext,
): Promise<T> {
  const parts = cipherBlob.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Unsupported or malformed E2EE blob version");
  }
  const iv = base64UrlToBytes(parts[1]!);
  const cipherAndTag = base64UrlToBytes(parts[2]!);
  if (iv.byteLength !== 12 || cipherAndTag.byteLength < 16) {
    throw new Error("Malformed E2EE IV or authentication tag length");
  }
  const aadBytes = textEncoder.encode(buildE2eeAadString(aadContext));
  const plainBuf = await subtle.decrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: aadBytes,
      tagLength: 128,
    },
    kE2ee,
    cipherAndTag,
  );
  const plainBytes = new Uint8Array(plainBuf);
  try {
    return JSON.parse(textDecoder.decode(plainBytes)) as T;
  } finally {
    zeroizeBytes(plainBytes);
  }
}

// ============================================================================
// Layer 4: Zero-Shared-Secret Ed25519 Device Signing & Anti-Replay (docs/03 §4.2)
// ============================================================================

export interface GeneratedDeviceKeyPair {
  readonly publicKeySpkiB64: string;
  /** Raw PKCS8 bytes to be immediately sealed via Win32 CurrentUser DPAPI. Call `zeroizePrivateKey()` once sealed. */
  readonly privateKeyPkcs8Bytes: Uint8Array;
  readonly privateKey: webcrypto.CryptoKey;
  readonly publicKey: webcrypto.CryptoKey;
  zeroizePrivateKey(): void;
}

export async function generateDeviceEd25519KeyPair(): Promise<GeneratedDeviceKeyPair> {
  const kp = (await subtle.generateKey("Ed25519", true, [
    "sign",
    "verify",
  ])) as webcrypto.CryptoKeyPair;

  const [spkiBuf, pkcs8Buf] = await Promise.all([
    subtle.exportKey("spki", kp.publicKey),
    subtle.exportKey("pkcs8", kp.privateKey),
  ]);
  const pkcs8Bytes = new Uint8Array(pkcs8Buf);
  // Re-import non-extractable runtime signing key
  const nonExtractablePriv = await subtle.importKey(
    "pkcs8",
    pkcs8Bytes,
    "Ed25519",
    false,
    ["sign"],
  );

  return {
    publicKeySpkiB64: bytesToBase64(new Uint8Array(spkiBuf)),
    privateKeyPkcs8Bytes: pkcs8Bytes,
    privateKey: nonExtractablePriv,
    publicKey: kp.publicKey,
    zeroizePrivateKey() {
      zeroizeBytes(pkcs8Bytes);
    },
  };
}

export async function importEd25519PrivateKeyFromPkcs8(
  pkcs8Bytes: Uint8Array,
): Promise<webcrypto.CryptoKey> {
  return subtle.importKey("pkcs8", pkcs8Bytes, "Ed25519", false, ["sign"]);
}

export async function importEd25519PublicKeyFromSpkiB64(
  spkiB64: string,
): Promise<webcrypto.CryptoKey> {
  const bytes = base64ToBytes(spkiB64);
  return subtle.importKey("spki", bytes, "Ed25519", false, ["verify"]);
}

export interface CanonicalRequestParts {
  method: string;
  pathAndQuery: string;
  deviceId: string;
  timestampMs: number | string;
  nonce: string;
  bodySha256Hex: string;
}

/**
 * Exact 7-line `\n`-separated canonical signing string (`docs/03` §4.2 & `audit/03` §3.4):
 * 1: `agy-fc-sig-v1`
 * 2: `<HTTP_METHOD>`
 * 3: `<PATH_AND_QUERY>`
 * 4: `<X-Agy-Device-Id>`
 * 5: `<X-Agy-Timestamp>`
 * 6: `<X-Agy-Nonce>`
 * 7: `<SHA256_HEX(RAW_REQUEST_BODY)>`
 */
export function buildCanonicalSignatureString(
  parts: CanonicalRequestParts,
): string {
  const method = parts.method.trim().toUpperCase();
  const pathAndQuery = parts.pathAndQuery.startsWith("/")
    ? parts.pathAndQuery
    : `/${parts.pathAndQuery}`;
  return [
    "agy-fc-sig-v1",
    method,
    pathAndQuery,
    parts.deviceId.trim().toLowerCase(),
    String(parts.timestampMs),
    parts.nonce.trim(),
    parts.bodySha256Hex.trim().toLowerCase(),
  ].join("\n");
}

export function generateRequestNonce(): string {
  const nonceBytes = new Uint8Array(16);
  webcrypto.getRandomValues(nonceBytes);
  return bytesToBase64Url(nonceBytes);
}

export interface SignedRequestHeaders {
  "X-Agy-Device-Id": string;
  "X-Agy-Timestamp": string;
  "X-Agy-Nonce": string;
  "X-Agy-Signature": string;
}

export async function signCanonicalRequest(params: {
  privateKey: webcrypto.CryptoKey;
  deviceId: string;
  method: string;
  pathAndQuery: string;
  rawBody?: string | Uint8Array | null;
  timestampMs?: number;
  nonce?: string;
}): Promise<{
  headers: SignedRequestHeaders;
  bodySha256Hex: string;
  canonicalString: string;
}> {
  const timestampMs = params.timestampMs ?? Date.now();
  const nonce = params.nonce ?? generateRequestNonce();
  const normalizedDeviceId = params.deviceId.trim().toLowerCase();
  const bodySha256Hex =
    params.rawBody === undefined ||
    params.rawBody === null ||
    (typeof params.rawBody === "string" && params.rawBody.length === 0) ||
    (params.rawBody instanceof Uint8Array && params.rawBody.byteLength === 0)
      ? EMPTY_BODY_SHA256_HEX
      : await sha256Hex(params.rawBody);

  const canonicalString = buildCanonicalSignatureString({
    method: params.method,
    pathAndQuery: params.pathAndQuery,
    deviceId: normalizedDeviceId,
    timestampMs,
    nonce,
    bodySha256Hex,
  });

  const sigBuf = await subtle.sign(
    "Ed25519",
    params.privateKey,
    textEncoder.encode(canonicalString),
  );

  return {
    headers: {
      "X-Agy-Device-Id": normalizedDeviceId,
      "X-Agy-Timestamp": String(timestampMs),
      "X-Agy-Nonce": nonce,
      "X-Agy-Signature": bytesToBase64Url(new Uint8Array(sigBuf)),
    },
    bodySha256Hex,
    canonicalString,
  };
}

export async function verifyCanonicalRequest(params: {
  publicKey: webcrypto.CryptoKey | string;
  method: string;
  pathAndQuery: string;
  headers: {
    deviceId: string;
    timestamp: string;
    nonce: string;
    signature: string;
  };
  rawBody?: string | Uint8Array | null;
  nowMs?: number;
  maxClockSkewMs?: number;
}): Promise<
  | { valid: true; canonicalString: string; bodySha256Hex: string }
  | {
      valid: false;
      reason: "clock_skew" | "malformed_headers" | "invalid_signature";
    }
> {
  const nowMs = params.nowMs ?? Date.now();
  const maxSkew = params.maxClockSkewMs ?? 60_000;
  const tsNum = Number(params.headers.timestamp);

  if (
    !Number.isFinite(tsNum) ||
    !params.headers.deviceId ||
    !params.headers.nonce ||
    !params.headers.signature
  ) {
    return { valid: false, reason: "malformed_headers" };
  }

  if (Math.abs(nowMs - tsNum) > maxSkew) {
    return { valid: false, reason: "clock_skew" };
  }

  const bodySha256Hex =
    params.rawBody === undefined ||
    params.rawBody === null ||
    (typeof params.rawBody === "string" && params.rawBody.length === 0) ||
    (params.rawBody instanceof Uint8Array && params.rawBody.byteLength === 0)
      ? EMPTY_BODY_SHA256_HEX
      : await sha256Hex(params.rawBody);

  const canonicalString = buildCanonicalSignatureString({
    method: params.method,
    pathAndQuery: params.pathAndQuery,
    deviceId: params.headers.deviceId,
    timestampMs: tsNum,
    nonce: params.headers.nonce,
    bodySha256Hex,
  });

  try {
    const pubKey =
      typeof params.publicKey === "string"
        ? await importEd25519PublicKeyFromSpkiB64(params.publicKey)
        : params.publicKey;
    const sigBytes = base64UrlToBytes(params.headers.signature);
    const ok = await subtle.verify(
      "Ed25519",
      pubKey,
      sigBytes,
      textEncoder.encode(canonicalString),
    );
    if (!ok) {
      return { valid: false, reason: "invalid_signature" };
    }
    return { valid: true, canonicalString, bodySha256Hex };
  } catch {
    return { valid: false, reason: "invalid_signature" };
  }
}

// ============================================================================
// Layer 5 (v2.0): Dual-Key Owner Master Key + ECDH P-256 Sealed-Box E2EE
// Guarantees mathematically that ONLY the Family Owner (holding Owner Master Key)
// can decrypt per-account model usage; neither Cloudflare nor regular members can!
// ============================================================================

export function generateOwnerMasterKey(): string {
  const entropy = new Uint8Array(32);
  webcrypto.getRandomValues(entropy);
  const encoded = bytesToBase64Url(entropy);
  zeroizeBytes(entropy);
  return `agy-own-v2-${encoded}`;
}

export interface DerivedOwnerKeys {
  readonly familyId: string;
  readonly ownerAuthProofHex: string;
  readonly kOwnerWrap: webcrypto.CryptoKey;
}

export async function deriveOwnerKeys(
  ownerMasterKey: string,
  familyId: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<DerivedOwnerKeys> {
  const trimmed = ownerMasterKey.trim();
  if (trimmed.length < 12) {
    throw new Error("Owner Master Key must be at least 12 characters");
  }
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const salt = await sha256Bytes(`agy-fc-owner-salt-v2:${normalizedFamilyId}`);
  const keyBytes = textEncoder.encode(trimmed);

  try {
    const baseKey = await subtle.importKey("raw", keyBytes, "PBKDF2", false, [
      "deriveBits",
    ]);
    const masterBits = await subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      baseKey,
      256,
    );
    const masterRaw = new Uint8Array(masterBits);
    try {
      const hkdfKey = await subtle.importKey(
        "raw",
        masterRaw,
        "HKDF",
        false,
        ["deriveBits", "deriveKey"],
      );
      const [authBits, kOwnerWrap] = await Promise.all([
        subtle.deriveBits(
          {
            name: "HKDF",
            hash: "SHA-256",
            salt,
            info: textEncoder.encode("agy-fc/v2/owner-web-auth"),
          },
          hkdfKey,
          256,
        ),
        subtle.deriveKey(
          {
            name: "HKDF",
            hash: "SHA-256",
            salt,
            info: textEncoder.encode("agy-fc/v2/owner-wrap"),
          },
          hkdfKey,
          { name: "AES-GCM", length: 256 },
          false,
          ["encrypt", "decrypt"],
        ),
      ]);
      return {
        familyId: normalizedFamilyId,
        ownerAuthProofHex: bytesToHex(new Uint8Array(authBits)),
        kOwnerWrap,
      };
    } finally {
      zeroizeBytes(masterRaw);
    }
  } finally {
    zeroizeBytes(keyBytes);
  }
}

export interface GeneratedOwnerAsymmetricKeyPair {
  readonly publicKeySpkiB64: string;
  readonly privateKeyPkcs8Bytes: Uint8Array;
  readonly publicKey: webcrypto.CryptoKey;
  readonly privateKey: webcrypto.CryptoKey;
  zeroizePrivateKey(): void;
}

export async function generateOwnerAsymmetricKeyPair(): Promise<GeneratedOwnerAsymmetricKeyPair> {
  const kp = (await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as webcrypto.CryptoKeyPair;

  const [spkiBuf, pkcs8Buf] = await Promise.all([
    subtle.exportKey("spki", kp.publicKey),
    subtle.exportKey("pkcs8", kp.privateKey),
  ]);
  const pkcs8Bytes = new Uint8Array(pkcs8Buf);
  return {
    publicKeySpkiB64: bytesToBase64(new Uint8Array(spkiBuf)),
    privateKeyPkcs8Bytes: pkcs8Bytes,
    publicKey: kp.publicKey,
    privateKey: kp.privateKey,
    zeroizePrivateKey() {
      zeroizeBytes(pkcs8Bytes);
    },
  };
}

export async function wrapSecretWithOwnerKey(
  kOwnerWrap: webcrypto.CryptoKey,
  plaintextObj: unknown,
  purpose: "owner_ecdh_priv" | "owner_family_key",
  familyId: string,
): Promise<string> {
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const aad = textEncoder.encode(
    `agy-fc-owner-wrap-v2|${familyId.trim().toLowerCase()}|${purpose}`,
  );
  const plain = textEncoder.encode(JSON.stringify(plaintextObj));
  try {
    const ct = await subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
      kOwnerWrap,
      plain,
    );
    return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ct))}`;
  } finally {
    zeroizeBytes(plain);
  }
}

export async function unwrapSecretWithOwnerKey<T = unknown>(
  kOwnerWrap: webcrypto.CryptoKey,
  wrappedBlob: string,
  purpose: "owner_ecdh_priv" | "owner_family_key",
  familyId: string,
): Promise<T> {
  const parts = wrappedBlob.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Malformed wrapped owner secret blob");
  }
  const iv = base64UrlToBytes(parts[1]!);
  const ct = base64UrlToBytes(parts[2]!);
  const aad = textEncoder.encode(
    `agy-fc-owner-wrap-v2|${familyId.trim().toLowerCase()}|${purpose}`,
  );
  const plainBuf = await subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
    kOwnerWrap,
    ct,
  );
  const plain = new Uint8Array(plainBuf);
  try {
    return JSON.parse(textDecoder.decode(plain)) as T;
  } finally {
    zeroizeBytes(plain);
  }
}

/**
 * Seals a JSON payload to the Family Owner's ECDH P-256 public key (`s1.<ephemSpkiB64Url>.<ivB64Url>.<ctTagB64Url>`).
 * Even members holding Family Passkey CANNOT decrypt this ciphertext!
 */
export async function sealForOwnerPublicKey(
  ownerPublicKeySpkiB64: string,
  payload: unknown,
  aadContext: E2eeAadContext,
): Promise<string> {
  const ownerPubBytes = base64ToBytes(ownerPublicKeySpkiB64.trim());
  const ownerPubKey = await subtle.importKey(
    "spki",
    ownerPubBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const ephemeral = (await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as webcrypto.CryptoKeyPair;

  const ephemSpkiBytes = new Uint8Array(
    await subtle.exportKey("spki", ephemeral.publicKey),
  );
  const sharedBits = new Uint8Array(
    await subtle.deriveBits(
      { name: "ECDH", public: ownerPubKey },
      ephemeral.privateKey,
      256,
    ),
  );

  const aadStr = buildE2eeAadString(aadContext);
  const aadBytes = textEncoder.encode(aadStr);
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));

  try {
    const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, [
      "deriveKey",
    ]);
    const aesKey = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: ephemSpkiBytes,
        info: textEncoder.encode("agy-fc/v2/owner-sealed-box"),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const ctBuf = await subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
      aesKey,
      plaintextBytes,
    );
    return `s1.${bytesToBase64Url(ephemSpkiBytes)}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ctBuf))}`;
  } finally {
    zeroizeBytes(sharedBits);
    zeroizeBytes(plaintextBytes);
  }
}

export async function importOwnerEcdhPrivateKeyFromPkcs8(
  pkcs8Bytes: Uint8Array,
): Promise<webcrypto.CryptoKey> {
  return subtle.importKey(
    "pkcs8",
    pkcs8Bytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
}

/**
 * Unseals an `s1.*` Owner-Only Sealed-Box envelope using the Owner's ECDH P-256 private key.
 */
export async function unsealWithOwnerPrivateKey<T = unknown>(
  ownerPrivateKey: webcrypto.CryptoKey,
  sealedBlob: string,
  aadContext: E2eeAadContext,
): Promise<T> {
  const parts = sealedBlob.split(".");
  if (parts.length !== 4 || parts[0] !== "s1") {
    throw new Error("Unsupported or malformed s1 owner-sealed envelope");
  }
  const ephemSpkiBytes = base64UrlToBytes(parts[1]!);
  const iv = base64UrlToBytes(parts[2]!);
  const ctAndTag = base64UrlToBytes(parts[3]!);
  if (iv.byteLength !== 12 || ctAndTag.byteLength < 16) {
    throw new Error("Malformed s1 IV or GCM tag");
  }

  const ephemPubKey = await subtle.importKey(
    "spki",
    ephemSpkiBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedBits = new Uint8Array(
    await subtle.deriveBits(
      { name: "ECDH", public: ephemPubKey },
      ownerPrivateKey,
      256,
    ),
  );
  const aadBytes = textEncoder.encode(buildE2eeAadString(aadContext));

  try {
    const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, [
      "deriveKey",
    ]);
    const aesKey = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: ephemSpkiBytes,
        info: textEncoder.encode("agy-fc/v2/owner-sealed-box"),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const plainBuf = await subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
      aesKey,
      ctAndTag,
    );
    const plainBytes = new Uint8Array(plainBuf);
    try {
      return JSON.parse(textDecoder.decode(plainBytes)) as T;
    } finally {
      zeroizeBytes(plainBytes);
    }
  } finally {
    zeroizeBytes(sharedBits);
  }
}

/**
 * Derives a room-scoped AES-256-GCM key for 6-member E2EE family group chat (`keyVersion` supports rotation on member removal).
 */
export async function deriveChatRoomKey(
  kChatBase: webcrypto.CryptoKey,
  roomId: string,
  keyVersion = 1,
): Promise<webcrypto.CryptoKey> {
  const sig = await subtle.sign(
    "HMAC",
    kChatBase,
    textEncoder.encode(`agy-fc-chat-room-v2:${roomId.trim().toLowerCase()}:v${keyVersion}`),
  );
  const raw = new Uint8Array(sig);
  try {
    return await subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    zeroizeBytes(raw);
  }
}
