import {
  createHash,
  createHmac,
  hkdfSync,
  timingSafeEqual,
  webcrypto,
} from "node:crypto";
import type {
  ActiveIdentitySnapshot,
  E2eeRecordType,
  LocalConfig,
  QuotaStateSnapshot,
  UiLocale,
} from "./schemas.ts";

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

const CANONICAL_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMPACT_UUID_B64URL_RE = /^[A-Za-z0-9_-]{22}$/;
const SELF_CONTAINED_FAM_V2_RE =
  /^agy-fam-v2-([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{16,128})$/;
const SELF_CONTAINED_OWN_V3_RE =
  /^agy-own-v3-([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{16,128})$/;
const SELF_CONTAINED_FAM_S1_RE =
  /^agy-fam-s1-([A-Za-z0-9_-]{22})\.(\S{12,256})$/;
const SELF_CONTAINED_OWN_S1_RE =
  /^agy-own-s1-([A-Za-z0-9_-]{22})\.(\S{12,256})$/;

export function uuidToCompactB64Url(familyId: string): string {
  const clean = String(familyId || "").trim().toLowerCase();
  if (!CANONICAL_UUID_RE.test(clean)) {
    throw new Error("Expected canonical UUID for compact key encoding");
  }
  const hex = clean.replace(/-/g, "");
  return bytesToBase64Url(hexToBytes(hex));
}

export function compactB64UrlToUuid(token: string): string | null {
  const clean = String(token || "").trim();
  if (!COMPACT_UUID_B64URL_RE.test(clean)) return null;
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(clean);
  } catch {
    return null;
  }
  if (bytes.byteLength !== 16) return null;
  const hex = bytesToHex(bytes);
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  // Reject non-canonical trailing base64 bits
  return uuidToCompactB64Url(uuid) === clean ? uuid : null;
}

export interface ParsedSelfContainedKey {
  readonly kind: "family" | "owner" | "unknown";
  readonly familyId: string | null;
  readonly secretForKdf: string;
  readonly selfContained: boolean;
  readonly wrappedLegacy: boolean;
}

export function parseSelfContainedKey(rawKey: string): ParsedSelfContainedKey {
  const trimmed = String(rawKey || "").trim();
  const famV2 = SELF_CONTAINED_FAM_V2_RE.exec(trimmed);
  if (famV2) {
    const familyId = compactB64UrlToUuid(famV2[1]!);
    if (familyId) {
      return {
        kind: "family",
        familyId,
        secretForKdf: trimmed,
        selfContained: true,
        wrappedLegacy: false,
      };
    }
  }
  const ownV3 = SELF_CONTAINED_OWN_V3_RE.exec(trimmed);
  if (ownV3) {
    const familyId = compactB64UrlToUuid(ownV3[1]!);
    if (familyId) {
      return {
        kind: "owner",
        familyId,
        secretForKdf: trimmed,
        selfContained: true,
        wrappedLegacy: false,
      };
    }
  }
  const famS1 = SELF_CONTAINED_FAM_S1_RE.exec(trimmed);
  if (famS1) {
    const familyId = compactB64UrlToUuid(famS1[1]!);
    if (familyId) {
      return {
        kind: "family",
        familyId,
        secretForKdf: famS1[2]!,
        selfContained: true,
        wrappedLegacy: true,
      };
    }
  }
  const ownS1 = SELF_CONTAINED_OWN_S1_RE.exec(trimmed);
  if (ownS1) {
    const familyId = compactB64UrlToUuid(ownS1[1]!);
    if (familyId) {
      return {
        kind: "owner",
        familyId,
        secretForKdf: ownS1[2]!,
        selfContained: true,
        wrappedLegacy: true,
      };
    }
  }
  if (trimmed.startsWith("agy-own-")) {
    return {
      kind: "owner",
      familyId: null,
      secretForKdf: trimmed,
      selfContained: false,
      wrappedLegacy: false,
    };
  }
  if (trimmed.startsWith("agy-fam-")) {
    return {
      kind: "family",
      familyId: null,
      secretForKdf: trimmed,
      selfContained: false,
      wrappedLegacy: false,
    };
  }
  return {
    kind: "unknown",
    familyId: null,
    secretForKdf: trimmed,
    selfContained: false,
    wrappedLegacy: false,
  };
}

export function wrapKeyWithFamilyId(
  rawKey: string,
  familyId: string,
  kindHint?: "family" | "owner",
): string {
  const trimmed = String(rawKey || "").trim();
  const normalizedFamilyId = String(familyId || "").trim().toLowerCase();
  const compact = uuidToCompactB64Url(normalizedFamilyId);
  const parsed = parseSelfContainedKey(trimmed);
  if (parsed.selfContained) {
    if (parsed.familyId !== normalizedFamilyId) {
      throw new Error("Self-contained key belongs to a different familyId");
    }
    return trimmed;
  }
  const kind =
    kindHint ?? (parsed.kind === "owner" ? "owner" : "family");
  return `${kind === "owner" ? "agy-own-s1-" : "agy-fam-s1-"}${compact}.${trimmed}`;
}

export function generateFamilyPasskey(familyId?: string): string {
  const entropy = new Uint8Array(32);
  webcrypto.getRandomValues(entropy);
  const encoded = bytesToBase64Url(entropy);
  zeroizeBytes(entropy);
  const cleanId = typeof familyId === "string" ? familyId.trim().toLowerCase() : "";
  if (cleanId && CANONICAL_UUID_RE.test(cleanId)) {
    return `agy-fam-v2-${uuidToCompactB64Url(cleanId)}.${encoded}`;
  }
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
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const parsed = parseSelfContainedKey(passkey);
  if (parsed.selfContained && parsed.familyId && parsed.familyId !== normalizedFamilyId) {
    throw new Error("Self-contained family key does not match target familyId");
  }
  const trimmedPasskey = parsed.secretForKdf;
  if (trimmedPasskey.length < 12) {
    throw new Error("Family Passkey must be at least 12 characters");
  }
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
 * Computes a `K_blind`-salted anonymous session digest for `session.wipe` forensics
 * (`HMAC-SHA256(K_blind, "agy-fc-session-watermark-v1:" + sessionId)` -> 64-hex).
 * Raw conversation UUID never leaves the local device!
 */
export async function computeSessionWatermarkDigest(
  kBlind: webcrypto.CryptoKey,
  sessionId: string,
): Promise<string> {
  const clean = sessionId.trim();
  if (!clean) {
    throw new Error("Session ID is required for session watermark digest");
  }
  const inputBytes = textEncoder.encode(`agy-fc-session-watermark-v1:${clean}`);
  try {
    const mac = await subtle.sign("HMAC", kBlind, inputBytes);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(inputBytes);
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
      /** Deprecated for v0.4.0 AAD (fixed "0"); accepted ONLY for legacy decrypt fallback. */
      expiresAtMs?: number;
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
      /** Deprecated for v0.4.0 AAD (fixed "0"); accepted ONLY for legacy v0.3.0 decrypt fallback (`B-06`). */
      sentAtMs?: number;
    }
  | {
      familyId: string;
      recordType: "owner_model_summary";
      accountBlindId: string;
      bucketId: string;
      scopeKey: string;
    }
  | {
      familyId: string;
      recordType: "chat_room_key";
      roomId: string;
      recipientAccountBlindId: string;
      keyVersion: number;
    }
  | {
      familyId: string;
      recordType: "family_ledger";
      subjectId?: string;
    }
  | {
      familyId: string;
      recordType: "family_covenant";
      subjectId?: string;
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
        // Fixed "0" so server-recomputed lease expiresAtMs never breaks AES-GCM AAD (`B-40`)
        timeScope: "0",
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
        // Fixed "0" (`B-06`): roomId:msgId UUIDv4 already uniquely prevents cross-message substitution
        timeScope: "0",
      };
    case "owner_model_summary":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: ctx.scopeKey,
      };
    case "chat_room_key":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.roomId.toLowerCase()}:${ctx.recipientAccountBlindId.toLowerCase()}`,
        timeScope: String(ctx.keyVersion),
      };
    case "family_ledger":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: (ctx.subjectId ?? familyId).trim().toLowerCase(),
        timeScope: "0",
      };
    case "family_covenant":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: (ctx.subjectId ?? familyId).trim().toLowerCase(),
        timeScope: "0",
      };
  }
}

export function buildE2eeAadString(ctx: E2eeAadContext): string {
  const { familyId, recordType, subjectId, timeScope } =
    resolveAadComponents(ctx);
  return `agy-fc-e2ee-v1|${familyId}|${recordType}|${subjectId}|${timeScope}`;
}

function buildLegacyFallbackAadString(ctx: E2eeAadContext): string | null {
  const familyId = ctx.familyId.trim().toLowerCase();
  if (
    ctx.recordType === "chat_msg" &&
    typeof ctx.sentAtMs === "number" &&
    Number.isFinite(ctx.sentAtMs) &&
    ctx.sentAtMs > 0
  ) {
    return `agy-fc-e2ee-v1|${familyId}|chat_msg|${ctx.roomId.toLowerCase()}:${ctx.msgId.toLowerCase()}|${String(ctx.sentAtMs)}`;
  }
  if (
    ctx.recordType === "lease_hint" &&
    typeof ctx.expiresAtMs === "number" &&
    Number.isFinite(ctx.expiresAtMs) &&
    ctx.expiresAtMs > 0
  ) {
    return `agy-fc-e2ee-v1|${familyId}|lease_hint|${ctx.leaseId.toLowerCase()}:${ctx.bucketId}|${String(ctx.expiresAtMs)}`;
  }
  return null;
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
  const primaryAad = buildE2eeAadString(aadContext);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: textEncoder.encode(primaryAad),
        tagLength: 128,
      },
      kE2ee,
      cipherAndTag,
    );
  } catch (primaryErr) {
    const legacyAad = buildLegacyFallbackAadString(aadContext);
    if (!legacyAad || legacyAad === primaryAad) {
      throw primaryErr;
    }
    plainBuf = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: textEncoder.encode(legacyAad),
        tagLength: 128,
      },
      kE2ee,
      cipherAndTag,
    );
  }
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

export function generateOwnerMasterKey(familyId?: string): string {
  const entropy = new Uint8Array(32);
  webcrypto.getRandomValues(entropy);
  const encoded = bytesToBase64Url(entropy);
  zeroizeBytes(entropy);
  const cleanId = typeof familyId === "string" ? familyId.trim().toLowerCase() : "";
  if (cleanId && CANONICAL_UUID_RE.test(cleanId)) {
    return `agy-own-v3-${uuidToCompactB64Url(cleanId)}.${encoded}`;
  }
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
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const parsed = parseSelfContainedKey(ownerMasterKey);
  if (parsed.selfContained && parsed.familyId && parsed.familyId !== normalizedFamilyId) {
    throw new Error("Self-contained owner key does not match target familyId");
  }
  const trimmed = parsed.secretForKdf;
  if (trimmed.length < 12) {
    throw new Error("Owner Master Key must be at least 12 characters");
  }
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
  purpose: "owner_ecdh_priv" | "owner_family_key" | "family_data_key",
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
  purpose: "owner_ecdh_priv" | "owner_family_key" | "family_data_key",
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
 * Preserved as canonical fallback for default family rooms and legacy rooms without per-member ECDH key wraps.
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

// ============================================================================
// Layer 6 (v0.4.0): Per-Member ECDH Room Keys (`B-03`), Family Ledger & Covenant
// ============================================================================

export interface GeneratedChatRoomKey {
  readonly roomKey: webcrypto.CryptoKey;
  readonly roomKeyRaw: Uint8Array;
  zeroize(): void;
}

/**
 * Generates a fresh random 32-byte AES-256-GCM key for private family chat rooms (`B-03`).
 */
export async function generateChatRoomKey(): Promise<GeneratedChatRoomKey> {
  const raw = new Uint8Array(32);
  webcrypto.getRandomValues(raw);
  const roomKey = await subtle.importKey(
    "raw",
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return {
    roomKey,
    roomKeyRaw: raw,
    zeroize() {
      zeroizeBytes(raw);
    },
  };
}

export async function importChatRoomKey(
  roomKeyRaw: Uint8Array,
): Promise<webcrypto.CryptoKey> {
  if (roomKeyRaw.byteLength !== 32) {
    throw new Error(`Expected 32-byte chat roomKey, got ${roomKeyRaw.byteLength}`);
  }
  return subtle.importKey(
    "raw",
    roomKeyRaw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface GeneratedMemberEcdhKeyPair {
  readonly publicKeySpkiB64: string;
  readonly publicKeyJwk: webcrypto.JsonWebKey;
  readonly privateKeyPkcs8Bytes: Uint8Array;
  readonly publicKey: webcrypto.CryptoKey;
  readonly privateKey: webcrypto.CryptoKey;
  zeroizePrivateKey(): void;
}

export async function generateMemberEcdhKeyPair(): Promise<GeneratedMemberEcdhKeyPair> {
  const kp = (await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as webcrypto.CryptoKeyPair;
  const [spkiBuf, pkcs8Buf, publicKeyJwk] = await Promise.all([
    subtle.exportKey("spki", kp.publicKey),
    subtle.exportKey("pkcs8", kp.privateKey),
    subtle.exportKey("jwk", kp.publicKey),
  ]);
  const pkcs8Bytes = new Uint8Array(pkcs8Buf);
  const nonExtractablePriv = await subtle.importKey(
    "pkcs8",
    pkcs8Bytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  return {
    publicKeySpkiB64: bytesToBase64(new Uint8Array(spkiBuf)),
    publicKeyJwk,
    privateKeyPkcs8Bytes: pkcs8Bytes,
    publicKey: kp.publicKey,
    privateKey: nonExtractablePriv,
    zeroizePrivateKey() {
      zeroizeBytes(pkcs8Bytes);
    },
  };
}

async function importRecipientEcdhPublicKey(params: {
  memberPublicKeySpkiB64?: string;
  memberPublicKeyJwk?: webcrypto.JsonWebKey;
}): Promise<webcrypto.CryptoKey> {
  if (params.memberPublicKeyJwk) {
    return subtle.importKey(
      "jwk",
      params.memberPublicKeyJwk,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
  }
  if (params.memberPublicKeySpkiB64) {
    return subtle.importKey(
      "spki",
      base64ToBytes(params.memberPublicKeySpkiB64.trim()),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
  }
  throw new Error("Either memberPublicKeySpkiB64 or memberPublicKeyJwk is required");
}

/**
 * Wraps a 32-byte random `roomKeyRaw` for a specific member's ECDH P-256 public key (`B-03`).
 * Output wire format: `s1.<ephemSpkiB64Url>.<iv12B64Url>.<ctTagB64Url>`.
 */
export async function wrapRoomKeyForMember(params: {
  memberPublicKeySpkiB64?: string;
  memberPublicKeyJwk?: webcrypto.JsonWebKey;
  roomKeyRaw: Uint8Array;
  familyId: string;
  roomId: string;
  keyVersion: number;
  recipientAccountBlindId: string;
}): Promise<string> {
  if (params.roomKeyRaw.byteLength !== 32) {
    throw new Error(`Expected 32-byte roomKeyRaw, got ${params.roomKeyRaw.byteLength}`);
  }
  const recipientPub = await importRecipientEcdhPublicKey(params);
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
      { name: "ECDH", public: recipientPub },
      ephemeral.privateKey,
      256,
    ),
  );

  const aadStr = buildE2eeAadString({
    familyId: params.familyId,
    recordType: "chat_room_key",
    roomId: params.roomId,
    recipientAccountBlindId: params.recipientAccountBlindId,
    keyVersion: params.keyVersion,
  });
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const plainPayload = textEncoder.encode(
    JSON.stringify({ rk: bytesToBase64Url(params.roomKeyRaw) }),
  );

  try {
    const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, [
      "deriveKey",
    ]);
    const aesKey = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: ephemSpkiBytes,
        info: textEncoder.encode("agy-fc/v4/chat-room-key-wrap"),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const ctBuf = await subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: textEncoder.encode(aadStr),
        tagLength: 128,
      },
      aesKey,
      plainPayload,
    );
    return `s1.${bytesToBase64Url(ephemSpkiBytes)}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ctBuf))}`;
  } finally {
    zeroizeBytes(sharedBits);
    zeroizeBytes(plainPayload);
  }
}

/**
 * Unwraps a member's `s1.*` wrapped chat room key into a non-extractable `AES-256-GCM` CryptoKey (`B-03`).
 */
export async function unwrapRoomKeyForMember(params: {
  memberPrivateKey: webcrypto.CryptoKey;
  wrappedKeyBlob: string;
  familyId: string;
  roomId: string;
  keyVersion: number;
  recipientAccountBlindId: string;
}): Promise<webcrypto.CryptoKey> {
  const parts = params.wrappedKeyBlob.split(".");
  if (parts.length !== 4 || parts[0] !== "s1") {
    throw new Error("Unsupported or malformed s1 wrapped room key envelope");
  }
  const ephemSpkiBytes = base64UrlToBytes(parts[1]!);
  const iv = base64UrlToBytes(parts[2]!);
  const ctAndTag = base64UrlToBytes(parts[3]!);
  if (iv.byteLength !== 12 || ctAndTag.byteLength < 16) {
    throw new Error("Malformed s1 room key wrap IV or GCM tag");
  }

  const ephemPub = await subtle.importKey(
    "spki",
    ephemSpkiBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const sharedBits = new Uint8Array(
    await subtle.deriveBits(
      { name: "ECDH", public: ephemPub },
      params.memberPrivateKey,
      256,
    ),
  );
  const aadStr = buildE2eeAadString({
    familyId: params.familyId,
    recordType: "chat_room_key",
    roomId: params.roomId,
    recipientAccountBlindId: params.recipientAccountBlindId,
    keyVersion: params.keyVersion,
  });

  try {
    const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, [
      "deriveKey",
    ]);
    const aesKey = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: ephemSpkiBytes,
        info: textEncoder.encode("agy-fc/v4/chat-room-key-wrap"),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const plainBuf = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: textEncoder.encode(aadStr),
        tagLength: 128,
      },
      aesKey,
      ctAndTag,
    );
    const plainBytes = new Uint8Array(plainBuf);
    try {
      const parsed = JSON.parse(textDecoder.decode(plainBytes)) as { rk?: string };
      if (!parsed.rk) {
        throw new Error("Wrapped room key payload missing rk field");
      }
      const roomKeyRaw = base64UrlToBytes(parsed.rk);
      try {
        return await importChatRoomKey(roomKeyRaw);
      } finally {
        zeroizeBytes(roomKeyRaw);
      }
    } finally {
      zeroizeBytes(plainBytes);
    }
  } finally {
    zeroizeBytes(sharedBits);
  }
}

// ============================================================================
// E2EE Family Lifecycle Ledger, 12-Month Google Play Cooldown & Soft-Governance
// ============================================================================

export interface FamilyLedgerMemberEntry {
  readonly accountBlindId: string;
  /** ISO YYYY-MM-DD date when the member joined this Google Family group. */
  readonly joinDate: string;
  /** Computed or overridden ISO YYYY-MM-DD unlock date for Google Play 12-month cross-family cooldown. */
  readonly cooldownUnlockDate?: string;
  /** Day of month (1..31) when subscription renews. */
  readonly renewalDay?: number;
  readonly costShareAmount?: number;
  readonly currency?: string;
  /** ISO YYYY-MM-DD paid-through date for subscription cost sharing. */
  readonly paidThrough?: string;
  readonly note?: string;
}

export interface FamilyLedgerPayload {
  readonly version: 1;
  readonly updatedAtMs: number;
  readonly billingCycle?: "monthly" | "yearly";
  readonly defaultCurrency?: string;
  readonly renewalDay?: number;
  readonly members: readonly FamilyLedgerMemberEntry[];
  readonly note?: string;
}

export interface FamilyCovenantPayload {
  readonly version: 1;
  readonly updatedAtMs: number;
  readonly rules: readonly string[];
  readonly suggestedOverageSetting: "never" | "ask" | "custom";
  readonly budgetNotes?: string;
  readonly quietHoursNote?: string;
}

export interface GooglePlayCooldownStatus {
  readonly joinDate: string;
  readonly unlockDate: string;
  readonly isWithinCooldown: boolean;
  readonly daysRemaining: number;
  readonly warningZh: string;
  readonly warningEn: string;
}

export interface LedgerRenewalReminder {
  readonly accountBlindId: string;
  readonly paidThrough: string;
  readonly daysUntilDue: number;
  readonly stage: "T-7" | "T-3" | "T-1" | "due_today" | "overdue";
  readonly costShareAmount?: number;
  readonly currency?: string;
  readonly messageZh: string;
  readonly messageEn: string;
}

function parseIsoDateOnly(isoDate: string): { year: number; month: number; day: number } {
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) {
    throw new Error(`Invalid ISO date (expected YYYY-MM-DD): ${isoDate}`);
  }
  const year = Number.parseInt(m[1]!, 10);
  const month = Number.parseInt(m[2]!, 10);
  const day = Number.parseInt(m[3]!, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Out-of-range ISO date: ${isoDate}`);
  }
  return { year, month, day };
}

/**
 * Computes the Google Play 12-month cross-family cooldown unlock date (`joinDate + 12 calendar months`),
 * clamping leap-day Feb 29 safely to Feb 28 of the following year.
 */
export function computeGooglePlayCooldownUnlockDate(joinDateIso: string): string {
  const { year, month, day } = parseIsoDateOnly(joinDateIso);
  const targetYear = year + 1;
  const maxDayInMonth = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);
  return `${String(targetYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export function evaluateGooglePlayCooldownStatus(
  joinDateIso: string,
  nowMs: number = Date.now(),
): GooglePlayCooldownStatus {
  const unlockDate = computeGooglePlayCooldownUnlockDate(joinDateIso);
  const unlockMs = Date.parse(`${unlockDate}T00:00:00.000Z`);
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayUtc}T00:00:00.000Z`);
  const diffDays = Math.ceil((unlockMs - todayMs) / 86_400_000);
  const isWithinCooldown = diffDays > 0;
  const daysRemaining = Math.max(0, diffDays);

  const warningZh = isWithinCooldown
    ? `⚠️ Google Play 12 个月跨组冷却提醒：该成员入组日为 ${joinDateIso}，预计需至 ${unlockDate}（剩余约 ${daysRemaining} 天）才可加入其他新家庭组。移除后仅可重新加入当前同一家庭组，请先与成员确认后再移除。`
    : `✅ 该成员已满 12 个月冷却周期（参考解锁日 ${unlockDate}），可正常调整家庭组席位。`;

  const warningEn = isWithinCooldown
    ? `⚠️ Google Play 12-Month Cooldown Warning: Joined on ${joinDateIso}. This account cannot join a different family group until ~${unlockDate} (${daysRemaining} day(s) left); after removal it can only rejoin this same group. Confirm with the member before removing.`
    : `✅ 12-month family switching cooldown reference (${unlockDate}) has elapsed.`;

  return {
    joinDate: joinDateIso.slice(0, 10),
    unlockDate,
    isWithinCooldown,
    daysRemaining,
    warningZh,
    warningEn,
  };
}

/**
 * Evaluates subscription renewal / cost-share reminders (`T-7`, `T-3`, `T-1`, `due_today`, `overdue`)
 * purely locally from a decrypted E2EE `FamilyLedgerPayload` with neutral, polite wording.
 */
export function computeLedgerRenewalReminders(
  ledger: FamilyLedgerPayload,
  nowMs: number = Date.now(),
): LedgerRenewalReminder[] {
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayUtc}T00:00:00.000Z`);
  const out: LedgerRenewalReminder[] = [];

  for (const m of ledger.members) {
    if (!m.paidThrough) continue;
    let dueMs: number;
    try {
      const parsed = parseIsoDateOnly(m.paidThrough);
      dueMs = Date.UTC(parsed.year, parsed.month - 1, parsed.day);
    } catch {
      continue;
    }
    const daysUntilDue = Math.round((dueMs - todayMs) / 86_400_000);
    let stage: LedgerRenewalReminder["stage"] | null = null;
    if (daysUntilDue < 0) stage = "overdue";
    else if (daysUntilDue === 0) stage = "due_today";
    else if (daysUntilDue === 1) stage = "T-1";
    else if (daysUntilDue <= 3) stage = "T-3";
    else if (daysUntilDue <= 7) stage = "T-7";

    if (!stage) continue;
    const currency = m.currency ?? ledger.defaultCurrency ?? "CNY";
    const amountSuffixZh =
      typeof m.costShareAmount === "number" && m.costShareAmount > 0
        ? `（参考分摊 ${currency} ${m.costShareAmount}）`
        : "";
    const amountSuffixEn =
      typeof m.costShareAmount === "number" && m.costShareAmount > 0
        ? ` (reference share: ${currency} ${m.costShareAmount})`
        : "";

    const messageZh =
      stage === "overdue"
        ? `温馨提醒：本周期共享订阅已过 ${m.paidThrough} 续费参考日${amountSuffixZh}，方便时请核对续费或告知是否续期。`
        : stage === "due_today"
          ? `温馨提醒：今日（${m.paidThrough}）为本周期共享订阅续费日${amountSuffixZh}，方便时请确认续费状态。`
          : `温和提醒（${stage}）：本周期共享订阅将于 ${m.paidThrough} 到期（还有 ${daysUntilDue} 天）${amountSuffixZh}，请提前留意。`;

    const messageEn =
      stage === "overdue"
        ? `Gentle reminder: the shared plan renewal reference date (${m.paidThrough}) has passed${amountSuffixEn}. Please confirm renewal when convenient.`
        : stage === "due_today"
          ? `Gentle reminder: today (${m.paidThrough}) is the shared plan renewal date${amountSuffixEn}.`
          : `Gentle reminder (${stage}): the shared plan renews on ${m.paidThrough} (${daysUntilDue} day(s) left)${amountSuffixEn}.`;

    out.push({
      accountBlindId: m.accountBlindId,
      paidThrough: m.paidThrough,
      daysUntilDue,
      stage,
      costShareAmount: m.costShareAmount,
      currency,
      messageZh,
      messageEn,
    });
  }

  return out;
}

export async function encryptFamilyLedgerBlob(
  kE2ee: webcrypto.CryptoKey,
  familyId: string,
  ledger: FamilyLedgerPayload,
): Promise<string> {
  const normalized: FamilyLedgerPayload = {
    ...ledger,
    version: 1,
    members: ledger.members.map((m) => ({
      ...m,
      cooldownUnlockDate:
        m.cooldownUnlockDate ??
        (m.joinDate ? computeGooglePlayCooldownUnlockDate(m.joinDate) : undefined),
    })),
  };
  return encryptE2eeBlob(kE2ee, normalized, {
    familyId,
    recordType: "family_ledger",
  });
}

export async function decryptFamilyLedgerBlob(
  kE2ee: webcrypto.CryptoKey,
  familyId: string,
  cipherBlob: string,
): Promise<FamilyLedgerPayload> {
  return decryptE2eeBlob<FamilyLedgerPayload>(kE2ee, cipherBlob, {
    familyId,
    recordType: "family_ledger",
  });
}

export async function encryptFamilyCovenantBlob(
  kE2ee: webcrypto.CryptoKey,
  familyId: string,
  covenant: FamilyCovenantPayload,
): Promise<string> {
  return encryptE2eeBlob(kE2ee, { ...covenant, version: 1 }, {
    familyId,
    recordType: "family_covenant",
  });
}

export async function decryptFamilyCovenantBlob(
  kE2ee: webcrypto.CryptoKey,
  familyId: string,
  cipherBlob: string,
): Promise<FamilyCovenantPayload> {
  return decryptE2eeBlob<FamilyCovenantPayload>(kE2ee, cipherBlob, {
    familyId,
    recordType: "family_covenant",
  });
}

export function createDefaultFamilyCovenant(
  locale: UiLocale = "zh-CN",
): FamilyCovenantPayload {
  const isEn = locale === "en";
  return {
    version: 1,
    updatedAtMs: Date.now(),
    suggestedOverageSetting: "never",
    rules: isEn
      ? [
          "Google One family members share one Antigravity 5h & weekly quota pool (Gmail, Drive, and chat contents remain private).",
          "Keep AI Credit Overages set to 'Never' unless everyone agrees, to avoid unexpected paid credit burn.",
          "Before running heavy /swarm or overnight /goal tasks, check the live pool meter or reserve a slot in the queue.",
          "If your allocation reaches 100%, request a quick majority override vote instead of switching abruptly.",
          "Respect Google Play's 12-month family switching cooldown before leaving or rotating seats.",
        ]
      : [
          "Google One 家庭组共享同一个 Antigravity 5小时与周配额池（各成员 Gmail、Drive 与对话正文完全私有互不可见）。",
          "建议将 AI Credit Overages 设为「Never（关闭）」，避免免费池见底后产生非预期付费积分扣减。",
          "启动重型 /swarm 或过夜 /goal 前，请先查看实时池水位或在「排麦队列」预约错峰。",
          "个人份额触顶时请发起一键过半民主提额投票，或安全切回个人非家庭号继续工作。",
          "退组或换位前请留意 Google Play 12 个月跨组冷却规则（退组后仅可重回原组）。",
        ],
    budgetNotes: isEn
      ? "Two individual AI Pro plans inside one family group may not stack Antigravity quota—avoid double-paying."
      : "注意：同一家庭组内两份独立 AI Pro 订阅可能不会叠加 Antigravity 配额，入组前请确认避免重复付费。",
    quietHoursNote: isEn
      ? "Optional quiet hours (23:00–08:00) soft cap helps prevent unattended overnight loops from draining the pool."
      : "可选夜间（23:00–08:00）软预算帽，避免无人值守定时或长循环一夜抽干全家配额。",
  };
}

export type SoftDiplomacyScenario =
  | "personal_budget_nudge"
  | "renewal_reminder"
  | "pool_threshold_group_broadcast"
  | "pre_removal_cooldown_warning"
  | "concurrency_handover";

/**
 * Generates "private-first, group-second" neutral, non-shaming soft-governance message templates (`zh-CN` & `en`).
 * Zero PII by design (no emails, no real names, no prompts/paths).
 */
export function buildSoftDiplomacyNotice(params: {
  scenario: SoftDiplomacyScenario;
  locale?: UiLocale;
  bucketLabel?: string;
  remainingPct?: number;
  resetSummary?: string;
  dueDate?: string;
  daysRemaining?: number;
  graceSeconds?: number;
}): {
  readonly channelScope: "private_first" | "group_neutral";
  readonly title: string;
  readonly body: string;
} {
  const isEn = params.locale === "en";
  const bucket = params.bucketLabel ?? (isEn ? "Shared Pool" : "共享配额池");
  const rem =
    typeof params.remainingPct === "number"
      ? `${Math.max(0, Math.min(100, params.remainingPct)).toFixed(0)}%`
      : "--%";
  const reset = params.resetSummary ?? (isEn ? "upcoming reset" : "下次窗口重置");

  switch (params.scenario) {
    case "personal_budget_nudge":
      return {
        channelScope: "private_first",
        title: isEn ? "Gentle Quota Pace Reminder" : "温和配额节奏提醒",
        body: isEn
          ? `${bucket} is currently at ${rem} remaining (${reset}). Consider pacing heavy concurrency or requesting a quick temporary override vote if you need extra headroom.`
          : `${bucket} 当前剩余 ${rem}（${reset}）。如接下来需要跑重型任务，可考虑错峰或在面板发起一键临时提额投票。`,
      };
    case "renewal_reminder":
      return {
        channelScope: "private_first",
        title: isEn ? "Upcoming Shared Plan Renewal" : "共享订阅续费温和提醒",
        body: isEn
          ? `Friendly heads-up: the shared plan renewal reference date is ${params.dueDate ?? "soon"} (${params.daysRemaining ?? 0} day(s) remaining). No rush—just confirming when convenient.`
          : `温馨提示：本周期共享订阅续费参考日为 ${params.dueDate ?? "近期"}（剩余约 ${params.daysRemaining ?? 0} 天），方便时确认一下续期计划即可。`,
      };
    case "pool_threshold_group_broadcast":
      return {
        channelScope: "group_neutral",
        title: isEn ? "Shared Pool Status Update" : "共享配额池水位同步",
        body: isEn
          ? `[Neutral Pool Update] ${bucket} now has ${rem} remaining (${reset}). Suggest pausing non-urgent /swarm runs or switching to a healthier bucket until reset.`
          : `【共享池水位同步】${bucket} 当前剩余 ${rem}（${reset}）。建议暂缓非紧急 /swarm 并发，或优先使用余量更充裕的模型池，等待窗口自动回血。`,
      };
    case "pre_removal_cooldown_warning":
      return {
        channelScope: "private_first",
        title: isEn ? "12-Month Family Cooldown Check" : "席位调整前 12 个月冷却确认",
        body: isEn
          ? `Before adjusting this family seat, please double-check the Google Play 12-month family switching rule (${params.daysRemaining ?? 0} day(s) remaining in cooldown).`
          : `在调整家庭组席位前，请先双方确认 Google Play 12 个月跨组冷却规则（参考冷却还剩约 ${params.daysRemaining ?? 0} 天），避免影响账号重新入组。`,
      };
    case "concurrency_handover":
      return {
        channelScope: "private_first",
        title: isEn ? "Polite Slot Handover Request" : "错峰接力宽限提醒",
        body: isEn
          ? `Another family member has queued up for ${bucket}. Whenever your current step reaches a clean pause (within ~${Math.round((params.graceSeconds ?? 180) / 60)}m), releasing the heavy lease would be appreciated.`
          : `有家庭成员正在排队等待使用 ${bucket}。无需强行中断，待您当前这一轮自然收尾（约 ${Math.round((params.graceSeconds ?? 180) / 60)} 分钟内）释放重型租约即可顺利接力。`,
      };
  }
}

// ============================================================================
// Layer 5 (v0.5.0): Synchronous DPAPI-Derived Local State Seal (<0.3ms HMAC)
// ============================================================================

/**
 * Synchronously derives a 32-byte device-local HMAC seal key (`K_seal`) from DPAPI-sealed `K_master`
 * (or a device-local random seed in air-gapped local mode) using `HKDF-SHA256`.
 * Runs in `<0.05ms` with zero external process spawns.
 */
export function deriveLocalSealKey(
  kMasterOrSeed: Uint8Array | Buffer,
  deviceId: string,
): Buffer {
  if (kMasterOrSeed.byteLength < 16) {
    throw new Error(
      `Expected at least 16 bytes for local seal derivation, got ${kMasterOrSeed.byteLength}`,
    );
  }
  const salt = createHash("sha256")
    .update(`agy-fc-seal-salt-v1:${deviceId.trim().toLowerCase()}`, "utf8")
    .digest();
  const derived = hkdfSync(
    "sha256",
    kMasterOrSeed,
    salt,
    Buffer.from("agy-fc/v5/local-state-seal", "utf8"),
    32,
  );
  return Buffer.from(derived);
}

/**
 * Computes a deterministic `<0.1ms` synchronous `HMAC-SHA256` hex seal over critical security fields.
 */
export function computeStateSealMac(
  sealKey: Uint8Array | Buffer,
  domain: string,
  securityFields: Record<string, unknown>,
): string {
  const canonical = `agy-fc-seal-v1|${domain.trim()}|${stableStringify(securityFields)}`;
  return createHmac("sha256", sealKey).update(canonical, "utf8").digest("hex");
}

/**
 * Constant-time `<0.1ms` synchronous verification of a local state `HMAC-SHA256` seal.
 */
export function verifyStateSealMac(
  sealKey: Uint8Array | Buffer,
  domain: string,
  securityFields: Record<string, unknown>,
  macHex: string | null | undefined,
): boolean {
  if (typeof macHex !== "string" || !/^[0-9a-f]{64}$/.test(macHex)) {
    return false;
  }
  try {
    const expectedHex = computeStateSealMac(sealKey, domain, securityFields);
    return timingSafeEqual(
      Buffer.from(expectedHex, "hex"),
      Buffer.from(macHex, "hex"),
    );
  } catch {
    return false;
  }
}

// ============================================================================
// Layer 5.5 (v0.7.0): Epoch Forward-Secrecy Key-Chain Helpers (`P1-C2`)
// ============================================================================

export interface WrappedEpochKeyRecord {
  readonly epoch: number;
  readonly wrappedPrevKeyBlob?: string | null;
  readonly wrappedPrevEpochKeyBlob?: string | null;
  readonly wrappedEpochKeyBlob?: string | null;
  readonly createdAtMs?: number;
}

/**
 * Wraps the previous epoch's `familyKey_v(N-1)` under `familyKey_vN` with explicit
 * family & epoch transition AAD binding so current family members retain historical
 * readability while removed members holding only `familyKey_v(N-1)` cannot decrypt epoch `N+`.
 */
export async function wrapEpochKey(params: {
  familyId: string;
  newEpoch: number;
  newFamilyKey: string | webcrypto.CryptoKey;
  prevFamilyKey: string;
  iterations?: number;
}): Promise<string> {
  if (!Number.isInteger(params.newEpoch) || params.newEpoch < 2) {
    throw new RangeError(`Epoch wrap requires integer newEpoch >= 2, got ${params.newEpoch}`);
  }
  const prevTrimmed = params.prevFamilyKey.trim();
  if (prevTrimmed.length < 12) {
    throw new Error("Previous epoch familyKey must be at least 12 characters");
  }
  const normalizedFamilyId = params.familyId.trim().toLowerCase();
  const prevEpoch = params.newEpoch - 1;

  let wrapKey: webcrypto.CryptoKey;
  let derivedToZero: DerivedFamilyKeys | null = null;
  if (typeof params.newFamilyKey === "string") {
    derivedToZero = await deriveFamilyKeys(
      params.newFamilyKey,
      normalizedFamilyId,
      params.iterations,
    );
    wrapKey = derivedToZero.kE2ee;
  } else {
    wrapKey = params.newFamilyKey;
  }

  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const aad = textEncoder.encode(
    `agy-fc-epoch-wrap-v1|${normalizedFamilyId}|${params.newEpoch}->${prevEpoch}`,
  );
  const plain = textEncoder.encode(
    JSON.stringify({ epoch: prevEpoch, familyKey: prevTrimmed }),
  );
  try {
    const ct = await subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
      wrapKey,
      plain,
    );
    return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ct))}`;
  } finally {
    zeroizeBytes(plain);
    derivedToZero?.zeroizeMasterKey();
  }
}

/**
 * Walks an append-only forward-secret epoch chain backwards from `currentEpoch` down to `1`,
 * unwrapping `familyKey_v(N-1)` from `familyKey_vN` at each step.
 * Returns a `Map<epochNumber, familyKeyString>` containing `currentEpoch` and all unwrapped historical epochs.
 */
export async function unwrapEpochKeyChain(params: {
  familyId: string;
  currentEpoch: number;
  currentFamilyKey: string;
  epochChain: readonly WrappedEpochKeyRecord[];
  iterations?: number;
}): Promise<Map<number, string>> {
  if (!Number.isInteger(params.currentEpoch) || params.currentEpoch < 1) {
    throw new RangeError(
      `Expected integer currentEpoch >= 1, got ${params.currentEpoch}`,
    );
  }
  const normalizedFamilyId = params.familyId.trim().toLowerCase();
  const resolved = new Map<number, string>();
  let activeKeyStr = params.currentFamilyKey.trim();
  resolved.set(params.currentEpoch, activeKeyStr);

  const byEpoch = new Map<number, WrappedEpochKeyRecord>();
  for (const rec of params.epochChain) {
    if (Number.isInteger(rec.epoch) && rec.epoch >= 2) {
      byEpoch.set(rec.epoch, rec);
    }
  }

  for (let ep = params.currentEpoch; ep >= 2; ep--) {
    const rec = byEpoch.get(ep);
    const wrappedBlob =
      rec?.wrappedPrevKeyBlob ?? rec?.wrappedPrevEpochKeyBlob ?? null;
    if (!wrappedBlob) {
      break;
    }
    const parts = wrappedBlob.split(".");
    if (parts.length !== 3 || parts[0] !== "v1") {
      throw new Error(`Malformed wrapped epoch key blob at epoch ${ep}`);
    }
    const iv = base64UrlToBytes(parts[1]!);
    const ct = base64UrlToBytes(parts[2]!);
    const prevEpoch = ep - 1;
    const aad = textEncoder.encode(
      `agy-fc-epoch-wrap-v1|${normalizedFamilyId}|${ep}->${prevEpoch}`,
    );

    const derived = await deriveFamilyKeys(
      activeKeyStr,
      normalizedFamilyId,
      params.iterations,
    );
    let plainBytes: Uint8Array | null = null;
    try {
      const plainBuf = await subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
        derived.kE2ee,
        ct,
      );
      plainBytes = new Uint8Array(plainBuf);
      const parsed = JSON.parse(textDecoder.decode(plainBytes)) as {
        epoch?: unknown;
        familyKey?: unknown;
      };
      if (
        parsed.epoch !== prevEpoch ||
        typeof parsed.familyKey !== "string" ||
        parsed.familyKey.trim().length < 12
      ) {
        throw new Error(`Invalid unwrapped epoch key payload at epoch ${ep}`);
      }
      activeKeyStr = parsed.familyKey.trim();
      resolved.set(prevEpoch, activeKeyStr);
    } finally {
      zeroizeBytes(plainBytes);
      derived.zeroizeMasterKey();
    }
  }

  return resolved;
}

/**
 * Canonical security-critical subset of `quota-state.json` protected by `sealMac` (`L2` anti-tamper / `BS-2`).
 * Seals `buckets` (normalized `bucketId`, `remainingPpm`, `resetAtMs`), `zeroCreditBurnLocked`,
 * `aiCredits.unexpectedPromptCreditDrop`, `lsVersion`, and `lockedBuckets` alongside core mode & budgets.
 */
export function extractQuotaStateSecurityFields(
  snapshot: Pick<
    QuotaStateSnapshot,
    | "mode"
    | "activeAccountBlindId"
    | "zeroCreditBurnEnabled"
    | "reportingPaused"
    | "myBucketBudgets"
  > &
    Partial<
      Pick<
        QuotaStateSnapshot,
        | "identityGeneration"
        | "pendingSwitch"
        | "confirmedAccountFingerprint"
        | "syncHealth"
        | "buckets"
        | "lsVersion"
        | "promptCreditsUnexpectedDrop"
        | "zeroCreditBurnLocked"
        | "lockedBuckets"
        | "quotaUpdatedAtMs"
        | "confirmedMemberUsage"
      >
    > & {
      aiCredits?: { unexpectedPromptCreditDrop?: boolean } | null;
    },
): Record<string, unknown> {
  const normalizedBuckets = (snapshot.buckets ?? [])
    .map((b) => ({
      bucketId: b.bucketId,
      remainingPpm: b.remainingPpm,
      resetAtMs: b.resetAtMs ?? null,
    }))
    .sort((a, b) => (a.bucketId < b.bucketId ? -1 : a.bucketId > b.bucketId ? 1 : 0));

  const unexpectedPromptCreditDrop = Boolean(
    snapshot.aiCredits?.unexpectedPromptCreditDrop ??
      snapshot.promptCreditsUnexpectedDrop,
  );
  const zeroCreditBurnLocked = Boolean(
    snapshot.zeroCreditBurnLocked ??
      (Boolean(snapshot.zeroCreditBurnEnabled) &&
        (unexpectedPromptCreditDrop ||
          normalizedBuckets.some((b) => b.remainingPpm <= 10_000))),
  );

  return {
    // Keep the legacy seal payload stable until the first identity claim.
    ...(snapshot.identityGeneration ? {
      identityGeneration: snapshot.identityGeneration,
      pendingSwitch: Boolean(snapshot.pendingSwitch),
      confirmedAccountFingerprint: snapshot.confirmedAccountFingerprint ?? null,
      authRevoked: Boolean(snapshot.syncHealth?.authRevoked),
    } : {}),
    // Preserve the previous seal until a new runtime writes quota evidence.
    ...(snapshot.confirmedMemberUsage ? {
      confirmedMemberUsage: snapshot.confirmedMemberUsage,
      quotaUpdatedAtMs: snapshot.quotaUpdatedAtMs ?? 0,
      officialRemaining: snapshot.myBucketBudgets.map(b => [b.bucketId, b.poolOfficialRemainingPpm] as const)
        .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
    } : {}),
    mode: snapshot.mode,
    activeAccountBlindId: snapshot.activeAccountBlindId ?? null,
    zeroCreditBurnEnabled: Boolean(snapshot.zeroCreditBurnEnabled),
    zeroCreditBurnLocked,
    reportingPaused: Boolean(snapshot.reportingPaused),
    lsVersion: snapshot.lsVersion ?? null,
    aiCredits: {
      unexpectedPromptCreditDrop,
    },
    buckets: normalizedBuckets,
    lockedBuckets: [...(snapshot.lockedBuckets ?? [])]
      .map((b) => b.trim().toLowerCase())
      .filter((b) => b.length > 0)
      .sort(),
    myBucketBudgets: (snapshot.myBucketBudgets ?? [])
      .map((b) => ({
        bucketId: b.bucketId,
        windowResetAtMs: b.windowResetAtMs,
        allocatedPpm: b.allocatedPpm,
        burstMaxPpm: b.burstMaxPpm,
        ...(b.tailBurstMaxPpm !== undefined
          ? { tailBurstMaxPpm: b.tailBurstMaxPpm }
          : {}),
        ...(b.tailPoolFloorPpm !== undefined
          ? { tailPoolFloorPpm: b.tailPoolFloorPpm }
          : {}),
        ...(b.tailWindowMinutes !== undefined
          ? { tailWindowMinutes: b.tailWindowMinutes }
          : {}),
        ...(b.tailReleaseActive !== undefined
          ? { tailReleaseActive: Boolean(b.tailReleaseActive) }
          : {}),
        ...(b.effectiveCeilingPpm !== undefined
          ? { effectiveCeilingPpm: b.effectiveCeilingPpm }
          : {}),
        approvedExtraPpm: b.approvedExtraPpm,
        myUsedPpm: b.myUsedPpm,
        elasticFrozen: Boolean(b.elasticFrozen),
        hardBlockEnabled: Boolean(b.hardBlockEnabled),
      }))
      .sort((a, b) => (a.bucketId < b.bucketId ? -1 : a.bucketId > b.bucketId ? 1 : 0)),
  };
}

/**
 * Canonical security-critical subset of `config.json` protected by `sealMac` (`L2` anti-tamper).
 */
export function extractConfigSecurityFields(
  config: Pick<
    LocalConfig,
    | "deviceId"
    | "familyId"
    | "hubApiBaseUrl"
    | "familyLinks"
    | "knownFamilyAccountBlindIds"
    | "personalAccountBlindIds"
    | "zeroCreditBurnEnabled"
    | "reportingPaused"
  >,
): Record<string, unknown> {
  return {
    deviceId: config.deviceId,
    familyId: config.familyId ?? null,
    hubApiBaseUrl: config.hubApiBaseUrl ?? null,
    ...(config.familyLinks?.length ? { familyLinks: config.familyLinks } : {}),
    knownFamilyAccountBlindIds: [...(config.knownFamilyAccountBlindIds ?? [])]
      .map((id) => id.toLowerCase())
      .sort(),
    personalAccountBlindIds: [...(config.personalAccountBlindIds ?? [])]
      .map((id) => id.toLowerCase())
      .sort(),
    zeroCreditBurnEnabled: Boolean(config.zeroCreditBurnEnabled),
    reportingPaused: Boolean(config.reportingPaused),
  };
}

/**
 * Canonical security-critical subset of `active-identity.json` protected by `sealMac`.
 */
export function extractActiveIdentitySecurityFields(
  identity: Pick<
    ActiveIdentitySnapshot,
    "localFingerprint" | "accountBlindId" | "mode" | "detectedAtMs" | "appStorageMtimeMs"
  >,
): Record<string, unknown> {
  return {
    localFingerprint: identity.localFingerprint ?? null,
    accountBlindId: identity.accountBlindId ?? null,
    mode: identity.mode,
    detectedAtMs: identity.detectedAtMs,
    appStorageMtimeMs: identity.appStorageMtimeMs ?? null,
  };
}

/**
 * Canonical security-critical subset of `hook-heartbeat.json` protected by `sealMac` (`L4` monotonic `hookSeq`).
 */
export function extractHookHeartbeatSecurityFields(hb: {
  version: string;
  hookSeq: number;
  lastTriggeredAtMs: number;
  lastEvent: string;
}): Record<string, unknown> {
  return {
    version: hb.version,
    hookSeq: hb.hookSeq,
    lastTriggeredAtMs: hb.lastTriggeredAtMs,
    lastEvent: hb.lastEvent,
  };
}

/**
 * Canonical security-critical subset of a detached hook trigger timestamp handoff (`"hook-trigger"`).
 * Binds hook invocation time to the confirmed family seat & surface verification state so forged or
 * cross-seat CLI arguments can never pull an `identity_gaps` end boundary earlier.
 */
export function extractHookTriggerSecurityFields(trigger: {
  triggeredAtMs: number;
  accountBlindId: string;
  localFingerprint: string | null;
  desktopFpVerified: boolean;
}): Record<string, unknown> {
  return {
    triggeredAtMs: Math.trunc(trigger.triggeredAtMs),
    accountBlindId: trigger.accountBlindId.trim().toLowerCase(),
    localFingerprint: trigger.localFingerprint ? trigger.localFingerprint.trim().toLowerCase() : null,
    desktopFpVerified: Boolean(trigger.desktopFpVerified),
  };
}
