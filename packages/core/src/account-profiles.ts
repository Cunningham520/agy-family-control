/**
 * Strictly LOCAL-ONLY Multi-Account Display & Cached Quota Store (`${PLUGIN_DATA}/account-profiles.json`).
 *
 * SECURITY & PRIVACY INVARIANTS:
 *   - NEVER transmitted to Cloudflare or any external endpoint.
 *   - NEVER stores OAuth tokens, refresh tokens, cookies, CSRF tokens, or credentials.
 *   - Strips Flow credit buckets so only Antigravity model quota slots are cached.
 *   - Capped at 16 profiles with atomic Windows-safe writes (`atomicWriteFileSync`).
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { isFlowBucket } from "./bucket-labels.ts";
import { sanitizeAvatarDataUrl } from "./ls-client.ts";
import { maskEmailPrefix3 } from "./schemas.ts";
import {
  atomicWriteFileSync,
  defaultFastStateRetryDelays,
  readBoundedUtf8FileSync,
} from "./win32-fs-safe.ts";

export const MAX_LOCAL_ACCOUNT_PROFILES = 16;
export const MAX_LOCAL_ACCOUNT_ALIAS_LENGTH = 32;
const MAX_PROFILE_STORE_BYTES = 2 * 1024 * 1024;
const PPM_FULL = 1_000_000;
const PROFILE_KEY_HEX16_RE = /^[0-9a-f]{16}$/;
const CRED_SHORT_HASH_UPPER_RE = /^[0-9A-F]{12}$/;
const REFRESH_SHORT_HASH_LOWER_RE = /^[0-9a-f]{12}$/;
const ALREADY_MASKED_EMAIL_RE = /^[^@\s]{1,3}\*\*\*@[^@\s]+$/;

function maskLocalProfileEmail(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  if (!clean) {
    return "";
  }
  if (ALREADY_MASKED_EMAIL_RE.test(clean)) {
    return clean;
  }
  return maskEmailPrefix3(clean);
}

export interface LocalAccountQuotaSlot {
  readonly bucketId: string;
  readonly window: "5h" | "weekly" | "other";
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
}

export interface LocalAccountProfile {
  readonly profileKey: string;
  readonly displayName: string;
  readonly email: string;
  readonly planTier: string;
  readonly alias: string;
  readonly avatarDataUrl?: string;
  readonly hasCredential?: boolean;
  readonly credHash?: string;
  readonly refreshHash?: string;
  readonly isFamilyAccount: boolean;
  readonly mode: string;
  readonly needsRelogin: boolean;
  readonly syncedAtMs: number;
  readonly buckets: readonly LocalAccountQuotaSlot[];
}

export interface LocalAccountProfilesStore {
  readonly version: 1;
  readonly activeProfileKey: string | null;
  readonly updatedAtMs: number;
  readonly profiles: readonly LocalAccountProfile[];
}

export interface LocalAccountQuotaSlotInput {
  readonly bucketId: string;
  readonly window?: string;
  readonly remainingPpm: number;
  readonly resetAtMs: number | null;
}

export interface UpsertLocalAccountProfileInput {
  readonly email: string;
  readonly profileKey?: string;
  readonly displayName?: string | null;
  readonly planTier?: string | null;
  readonly alias?: string;
  readonly avatarDataUrl?: string | null;
  readonly hasCredential?: boolean;
  readonly credHash?: string | null;
  readonly refreshHash?: string | null;
  readonly isFamilyAccount?: boolean;
  readonly mode?: string;
  readonly needsRelogin?: boolean;
  readonly syncedAtMs?: number;
  readonly setActive?: boolean;
  readonly preserveQuota?: boolean;
  readonly buckets: readonly LocalAccountQuotaSlotInput[];
}

export interface RemoveLocalAccountProfileOptions {
  readonly force?: boolean;
  readonly nowMs?: number;
}

function createEmptyStore(): LocalAccountProfilesStore {
  return {
    version: 1,
    activeProfileKey: null,
    updatedAtMs: 0,
    profiles: [],
  };
}

function clampPpm(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(PPM_FULL, Math.round(value)));
}

function normalizeEpochMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value);
}

function normalizeResetAtMs(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value);
}

function normalizeSlotWindow(
  rawWindow: unknown,
  bucketId: string,
): "5h" | "weekly" | "other" {
  const w = typeof rawWindow === "string" ? rawWindow.trim().toLowerCase() : "";
  if (w === "5h" || w === "5hr" || w === "5-hour") {
    return "5h";
  }
  if (w === "weekly" || w === "7d" || w === "week") {
    return "weekly";
  }
  if (w === "other") {
    return "other";
  }
  if (bucketId.includes("5h")) {
    return "5h";
  }
  if (bucketId.includes("weekly") || bucketId.includes("7d")) {
    return "weekly";
  }
  return "other";
}

function sanitizeAlias(rawAlias: string): string {
  return rawAlias.trim().slice(0, MAX_LOCAL_ACCOUNT_ALIAS_LENGTH);
}

function sanitizeQuotaSlots(rawBuckets: unknown): LocalAccountQuotaSlot[] {
  if (!Array.isArray(rawBuckets)) {
    return [];
  }
  const out: LocalAccountQuotaSlot[] = [];
  const seen = new Set<string>();
  for (const item of rawBuckets) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const slot = item as Record<string, unknown>;
    const rawId = typeof slot.bucketId === "string" ? slot.bucketId.trim().toLowerCase() : "";
    if (rawId.length < 2 || seen.has(rawId) || isFlowBucket(rawId)) {
      continue;
    }
    if (typeof slot.remainingPpm !== "number" || !Number.isFinite(slot.remainingPpm)) {
      continue;
    }
    seen.add(rawId);
    out.push({
      bucketId: rawId.slice(0, 48),
      window: normalizeSlotWindow(slot.window, rawId),
      remainingPpm: clampPpm(slot.remainingPpm),
      resetAtMs: normalizeResetAtMs(slot.resetAtMs),
    });
  }
  return out;
}

function normalizeCredShortHash(raw: unknown): string {
  const clean = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  return CRED_SHORT_HASH_UPPER_RE.test(clean) ? clean : "";
}

function normalizeRefreshShortHash(raw: unknown): string {
  const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return REFRESH_SHORT_HASH_LOWER_RE.test(clean) ? clean : "";
}

function sanitizeStoredProfile(raw: unknown): LocalAccountProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const rawEmail = typeof obj.email === "string" ? obj.email.trim().toLowerCase() : "";
  if (!rawEmail || !rawEmail.includes("@")) {
    return null;
  }
  const storedKey =
    typeof obj.profileKey === "string" ? obj.profileKey.trim().toLowerCase() : "";
  const profileKey = PROFILE_KEY_HEX16_RE.test(storedKey)
    ? storedKey
    : deriveLocalProfileKey(rawEmail);
  const email = maskLocalProfileEmail(rawEmail);
  const fallbackName = email.split("@")[0] || email;
  const displayName =
    typeof obj.displayName === "string" && obj.displayName.trim().length > 0
      ? obj.displayName.trim().slice(0, 64)
      : fallbackName.slice(0, 64);
  const planTier = typeof obj.planTier === "string" ? obj.planTier.trim().slice(0, 64) : "";
  const alias = typeof obj.alias === "string" ? sanitizeAlias(obj.alias) : "";
  const avatarDataUrl = sanitizeAvatarDataUrl(obj.avatarDataUrl);
  const credHash = normalizeCredShortHash(obj.credHash);
  const refreshHash = normalizeRefreshShortHash(obj.refreshHash);
  const mode =
    typeof obj.mode === "string" && obj.mode.trim().length > 0
      ? obj.mode.trim().slice(0, 32)
      : "local_only";

  return {
    profileKey,
    displayName,
    email,
    planTier,
    alias,
    ...(avatarDataUrl ? { avatarDataUrl } : {}),
    ...(typeof obj.hasCredential === "boolean"
      ? { hasCredential: obj.hasCredential }
      : {}),
    ...(credHash ? { credHash } : {}),
    ...(refreshHash ? { refreshHash } : {}),
    isFamilyAccount: Boolean(obj.isFamilyAccount),
    mode,
    needsRelogin: Boolean(obj.needsRelogin),
    syncedAtMs: normalizeEpochMs(obj.syncedAtMs),
    buckets: sanitizeQuotaSlots(obj.buckets),
  };
}

function writeStoreAtomic(filePath: string, store: LocalAccountProfilesStore): void {
  atomicWriteFileSync(filePath, JSON.stringify(store, null, 2));
}

/**
 * Derives a deterministic 16-hex-char local UI profile key from a normalized email address.
 * Intended strictly for local display cache indexing (never an outbound blind identifier).
 */
export function deriveLocalProfileKey(email: string): string {
  return createHash("sha256")
    .update(email.trim().toLowerCase(), "utf8")
    .digest("hex")
    .slice(0, 16);
}

/**
 * Reads and defensively sanitizes `${PLUGIN_DATA}/account-profiles.json`.
 * Returns an empty v1 store when missing, unreadable, or malformed.
 */
export function readLocalAccountProfiles(filePath: string): LocalAccountProfilesStore {
  try {
    const content = readBoundedUtf8FileSync(
      filePath,
      MAX_PROFILE_STORE_BYTES,
      defaultFastStateRetryDelays(),
    );
    if (content === null) {
      return createEmptyStore();
    }
    const parsed = JSON.parse(content) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createEmptyStore();
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.profiles)) {
      return createEmptyStore();
    }

    const profiles: LocalAccountProfile[] = [];
    const seen = new Set<string>();
    for (const rawItem of obj.profiles) {
      const clean = sanitizeStoredProfile(rawItem);
      if (!clean || seen.has(clean.profileKey)) {
        continue;
      }
      seen.add(clean.profileKey);
      profiles.push(clean);
      if (profiles.length >= MAX_LOCAL_ACCOUNT_PROFILES) {
        break;
      }
    }

    const rawActive =
      typeof obj.activeProfileKey === "string"
        ? obj.activeProfileKey.trim().toLowerCase()
        : null;
    const activeProfileKey = rawActive && seen.has(rawActive) ? rawActive : null;

    return {
      version: 1,
      activeProfileKey,
      updatedAtMs: normalizeEpochMs(obj.updatedAtMs),
      profiles,
    };
  } catch {
    return createEmptyStore();
  }
}

/**
 * Inserts or updates a cached local account profile atomically.
 * Preserves any existing user `alias` unless explicitly passed, strips Flow buckets,
 * and caps the local cache at 16 most-recently synced profiles (keeping the active profile retained).
 */
export function upsertLocalAccountProfile(
  filePath: string,
  input: UpsertLocalAccountProfileInput,
  nowMs: number = Date.now(),
): LocalAccountProfilesStore {
  const rawEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!rawEmail || !rawEmail.includes("@")) {
    throw new Error("Valid email address is required for local account profile cache");
  }

  const ts = normalizeEpochMs(nowMs);
  const store = readLocalAccountProfiles(filePath);
  const explicitKey =
    typeof input.profileKey === "string" ? input.profileKey.trim().toLowerCase() : "";
  // Derive deterministic profile key from normalized input BEFORE masking, then NEVER write plaintext email to disk.
  const profileKey = PROFILE_KEY_HEX16_RE.test(explicitKey)
    ? explicitKey
    : deriveLocalProfileKey(rawEmail);
  const maskedEmail = maskLocalProfileEmail(rawEmail);
  const existing = store.profiles.find((p) => p.profileKey === profileKey);
  const fallbackName = maskedEmail.split("@")[0] || maskedEmail;

  const displayName =
    typeof input.displayName === "string" && input.displayName.trim().length > 0
      ? input.displayName.trim().slice(0, 64)
      : (existing?.displayName ?? fallbackName.slice(0, 64));

  const planTier =
    typeof input.planTier === "string" && input.planTier.trim().length > 0
      ? input.planTier.trim().slice(0, 64)
      : input.planTier === ""
        ? ""
        : (existing?.planTier ?? "");

  const alias =
    input.alias !== undefined ? sanitizeAlias(input.alias) : (existing?.alias ?? "");

  const avatarDataUrl =
    input.avatarDataUrl === ""
      ? ""
      : sanitizeAvatarDataUrl(input.avatarDataUrl) || existing?.avatarDataUrl || "";

  const hasCredential =
    typeof input.hasCredential === "boolean"
      ? input.hasCredential
      : existing?.hasCredential;

  const credHash =
    input.credHash === ""
      ? ""
      : normalizeCredShortHash(input.credHash) || existing?.credHash || "";

  const refreshHash =
    input.refreshHash === ""
      ? ""
      : normalizeRefreshShortHash(input.refreshHash) || existing?.refreshHash || "";

  const mode =
    typeof input.mode === "string" && input.mode.trim().length > 0
      ? input.mode.trim().slice(0, 32)
      : (existing?.mode ?? "local_only");

  const nextSyncedAtMs = input.preserveQuota
    ? existing?.syncedAtMs ?? 0
    : typeof input.syncedAtMs === "number" && Number.isFinite(input.syncedAtMs) && input.syncedAtMs >= 0
      ? normalizeEpochMs(input.syncedAtMs)
      : ts;

  const nextProfile: LocalAccountProfile = {
    profileKey,
    displayName,
    email: maskedEmail,
    planTier,
    alias,
    ...(avatarDataUrl ? { avatarDataUrl } : {}),
    ...(typeof hasCredential === "boolean" ? { hasCredential } : {}),
    ...(credHash ? { credHash } : {}),
    ...(refreshHash ? { refreshHash } : {}),
    isFamilyAccount: input.isFamilyAccount ?? existing?.isFamilyAccount ?? false,
    mode,
    needsRelogin: input.needsRelogin ?? existing?.needsRelogin ?? false,
    syncedAtMs: nextSyncedAtMs,
    buckets: input.preserveQuota ? existing?.buckets ?? [] : sanitizeQuotaSlots(input.buckets),
  };

  const nextActiveKey = input.setActive === false ? store.activeProfileKey : profileKey;
  const merged = [
    nextProfile,
    ...store.profiles.filter((p) => p.profileKey !== profileKey),
  ].sort((a, b) => {
    if (b.syncedAtMs !== a.syncedAtMs) {
      return b.syncedAtMs - a.syncedAtMs;
    }
    return a.profileKey === nextActiveKey ? -1 : b.profileKey === nextActiveKey ? 1 : 0;
  });

  let capped = merged.slice(0, MAX_LOCAL_ACCOUNT_PROFILES);
  if (nextActiveKey && !capped.some((p) => p.profileKey === nextActiveKey)) {
    const activeItem = merged.find((p) => p.profileKey === nextActiveKey);
    if (activeItem) {
      capped = [...capped.slice(0, MAX_LOCAL_ACCOUNT_PROFILES - 1), activeItem];
    }
  }

  const nextStore: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey:
      nextActiveKey && capped.some((p) => p.profileKey === nextActiveKey)
        ? nextActiveKey
        : null,
    updatedAtMs: ts,
    profiles: capped,
  };

  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}

/**
 * Updates the local-only display alias (trimmed, max 32 chars) for an existing cached profile.
 */
export function setLocalAccountAlias(
  filePath: string,
  profileKey: string,
  alias: string,
  nowMs: number = Date.now(),
): LocalAccountProfilesStore {
  const normalizedKey = profileKey.trim().toLowerCase();
  const store = readLocalAccountProfiles(filePath);
  if (!normalizedKey || !store.profiles.some((p) => p.profileKey === normalizedKey)) {
    return store;
  }

  const cleanAlias = sanitizeAlias(alias);
  const nextStore: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey: store.activeProfileKey,
    updatedAtMs: normalizeEpochMs(nowMs),
    profiles: store.profiles.map((p) =>
      p.profileKey === normalizedKey ? { ...p, alias: cleanAlias } : p,
    ),
  };

  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}

/**
 * Removes a cached local account profile.
 * Refuses to delete the currently active profile unless `{ force: true }` is specified.
 */
export function removeLocalAccountProfile(
  filePath: string,
  profileKey: string,
  opts?: RemoveLocalAccountProfileOptions,
): LocalAccountProfilesStore {
  const normalizedKey = profileKey.trim().toLowerCase();
  const store = readLocalAccountProfiles(filePath);
  if (!normalizedKey || !store.profiles.some((p) => p.profileKey === normalizedKey)) {
    return store;
  }
  if (store.activeProfileKey === normalizedKey && opts?.force !== true) {
    throw new Error("Cannot remove the currently active local account profile");
  }

  const nextProfiles = store.profiles.filter((p) => p.profileKey !== normalizedKey);
  const nextStore: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey:
      store.activeProfileKey === normalizedKey ? null : store.activeProfileKey,
    updatedAtMs: normalizeEpochMs(opts?.nowMs ?? Date.now()),
    profiles: nextProfiles,
  };

  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}

/**
 * Resolves the effective display remaining quota for a cached inactive/local bucket slot
 * without mutating the immutable stored snapshot.
 */
export function resolveEffectiveBucketSlot(
  slot: LocalAccountQuotaSlot,
  nowMs: number,
  opts?: {
    readonly isActive?: boolean;
    readonly syncedAtMs?: number;
    readonly promoteInactiveResetToFull?: boolean;
  },
): { remainingPpm: number; estimatedReset: boolean } {
  const clamped = clampPpm(slot.remainingPpm);
  if (slot.resetAtMs !== null && slot.resetAtMs <= nowMs) {
    if (opts?.promoteInactiveResetToFull && !opts.isActive) {
      const snapshotAfterReset =
        typeof opts.syncedAtMs === "number" &&
        Number.isFinite(opts.syncedAtMs) &&
        opts.syncedAtMs >= slot.resetAtMs;
      if (!snapshotAfterReset && clamped < PPM_FULL) {
        return {
          remainingPpm: PPM_FULL,
          estimatedReset: true,
        };
      }
      return {
        remainingPpm: clamped,
        estimatedReset: false,
      };
    }
    return {
      remainingPpm: clamped,
      estimatedReset: true,
    };
  }
  return {
    remainingPpm: clamped,
    estimatedReset: false,
  };
}

/**
 * Updates metadata fields on an existing cached local profile by `profileKey` without altering its masked email.
 */
export function patchLocalAccountProfileMeta(
  filePath: string,
  profileKey: string,
  patch: {
    readonly displayName?: string | null;
    readonly planTier?: string | null;
    readonly alias?: string;
    readonly avatarDataUrl?: string | null;
    readonly hasCredential?: boolean;
    readonly credHash?: string | null;
    readonly refreshHash?: string | null;
    readonly isFamilyAccount?: boolean;
    readonly mode?: string;
    readonly needsRelogin?: boolean;
    readonly setActive?: boolean;
    readonly syncedAtMs?: number;
    readonly buckets?: readonly LocalAccountQuotaSlotInput[];
  },
  nowMs: number = Date.now(),
): LocalAccountProfilesStore {
  const normalizedKey = profileKey.trim().toLowerCase();
  const store = readLocalAccountProfiles(filePath);
  const existing = store.profiles.find((p) => p.profileKey === normalizedKey);
  if (!existing) {
    return store;
  }
  const ts = normalizeEpochMs(nowMs);
  const avatarDataUrl =
    patch.avatarDataUrl === ""
      ? ""
      : sanitizeAvatarDataUrl(patch.avatarDataUrl) || existing.avatarDataUrl || "";
  const hasCredential =
    typeof patch.hasCredential === "boolean"
      ? patch.hasCredential
      : existing.hasCredential;
  const credHash =
    patch.credHash === ""
      ? ""
      : normalizeCredShortHash(patch.credHash) || existing.credHash || "";
  const refreshHash =
    patch.refreshHash === ""
      ? ""
      : normalizeRefreshShortHash(patch.refreshHash) || existing.refreshHash || "";

  const updatedProfile: LocalAccountProfile = {
    ...existing,
    displayName:
      typeof patch.displayName === "string" && patch.displayName.trim().length > 0
        ? patch.displayName.trim().slice(0, 64)
        : existing.displayName,
    planTier:
      typeof patch.planTier === "string" && patch.planTier.trim().length > 0
        ? patch.planTier.trim().slice(0, 64)
        : patch.planTier === ""
          ? ""
          : existing.planTier,
    alias:
      patch.alias !== undefined ? sanitizeAlias(patch.alias) : existing.alias,
    isFamilyAccount: patch.isFamilyAccount ?? existing.isFamilyAccount,
    mode:
      typeof patch.mode === "string" && patch.mode.trim().length > 0
        ? patch.mode.trim().slice(0, 32)
        : existing.mode,
    needsRelogin: patch.needsRelogin ?? existing.needsRelogin,
    syncedAtMs:
      typeof patch.syncedAtMs === "number" && Number.isFinite(patch.syncedAtMs)
        ? normalizeEpochMs(patch.syncedAtMs)
        : existing.syncedAtMs,
    buckets: patch.buckets ? sanitizeQuotaSlots(patch.buckets) : existing.buckets,
  };
  delete (updatedProfile as { avatarDataUrl?: string }).avatarDataUrl;
  delete (updatedProfile as { hasCredential?: boolean }).hasCredential;
  delete (updatedProfile as { credHash?: string }).credHash;
  delete (updatedProfile as { refreshHash?: string }).refreshHash;
  const finalProfile: LocalAccountProfile = {
    ...updatedProfile,
    ...(avatarDataUrl ? { avatarDataUrl } : {}),
    ...(typeof hasCredential === "boolean" ? { hasCredential } : {}),
    ...(credHash ? { credHash } : {}),
    ...(refreshHash ? { refreshHash } : {}),
  };

  const nextStore: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey:
      patch.setActive === true ? normalizedKey : store.activeProfileKey,
    updatedAtMs: ts,
    profiles: store.profiles.map((p) =>
      p.profileKey === normalizedKey ? finalProfile : p,
    ),
  };
  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}

/**
 * Promotes elapsed reset windows on inactive accounts to `100%` (`1_000_000` ppm),
 * matching `agy-powertools` `refreshLocalQuotas` so inactive accounts accurately reflect post-reset full quota.
 */
export function refreshInactiveLocalAccountQuotas(
  filePath: string,
  nowMs: number = Date.now(),
): { store: LocalAccountProfilesStore; updatedBuckets: number } {
  const store = readLocalAccountProfiles(filePath);
  const ts = normalizeEpochMs(nowMs);
  let updatedBuckets = 0;

  const nextProfiles = store.profiles.map((profile) => {
    if (profile.profileKey === store.activeProfileKey) {
      return profile;
    }
    let profileMutated = false;
    const nextBuckets = profile.buckets.map((slot) => {
      const snapshotAfterReset =
        slot.resetAtMs !== null && profile.syncedAtMs >= slot.resetAtMs;
      if (
        slot.resetAtMs !== null &&
        !snapshotAfterReset &&
        ts >= slot.resetAtMs &&
        slot.remainingPpm < PPM_FULL
      ) {
        profileMutated = true;
        updatedBuckets++;
        return {
          ...slot,
          remainingPpm: PPM_FULL,
        };
      }
      return slot;
    });
    return profileMutated ? { ...profile, buckets: nextBuckets } : profile;
  });

  if (updatedBuckets === 0) {
    return { store, updatedBuckets: 0 };
  }

  const nextStore: LocalAccountProfilesStore = {
    version: 1,
    activeProfileKey: store.activeProfileKey,
    updatedAtMs: ts,
    profiles: nextProfiles,
  };
  writeStoreAtomic(filePath, nextStore);
  return { store: nextStore, updatedBuckets };
}
