/**
 * 3-Tier ETag Live Pricing Sync Engine (`models.dev` -> `litellm` fallback)
 * for Cloudflare Workers 6-hour Cron, manual `POST /api/v1/dashboard/pricing-sync`,
 * and Node 22 self-hosted periodic sync.
 *
 * Preserves manual admin overrides tracked in `price_catalog_sync_meta.manual_overrides_json`,
 * honors `If-None-Match` ETag + 24h TTL + 6h failure cooldown, and stores micro-USD integers
 * directly into D1 `price_catalog`.
 */

import { isMissingSchemaError } from "./db-adapter.ts";
import { type Env, getNowMs } from "./types.ts";

export const PRICING_SYNC_TTL_MS = 24 * 60 * 60_000;
export const PRICING_FAILURE_COOLDOWN_MS = 6 * 60 * 60_000;
export const PRICING_FETCH_TIMEOUT_MS = 10_000;

export const PRICING_SOURCES: Record<"models.dev" | "litellm", string> = {
  "models.dev": "https://models.dev/api.json",
  litellm:
    "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json",
};

const SKIP_MODEL_RE =
  /(?:audio|tts|embedding|live-translate|live-preview|computer-use|vision-only|customtools|20\d{6})/i;
const KEEP_MODEL_RE = /(?:gemini|claude|gpt-oss|gpt-5|gpt-4|o3|o4)/i;

export interface ExtractedPricingRate {
  modelPattern: string;
  bucketGroup: "gemini" | "3p" | "argon";
  inMicroPer1M: number;
  outMicroPer1M: number;
  cacheReadMicroPer1M: number;
  cacheWriteMicroPer1M: number;
}

export interface PricingSyncResult {
  ok: boolean;
  updated: boolean;
  notModified: boolean;
  source: string | null;
  syncedModelsCount: number;
  priceCatalogVersion: number;
  skippedCooldown?: boolean;
  error?: string | null;
  syncedAtMs: number;
}

function normalizeModelPattern(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s*\((?:low|medium|high|xhigh|max|latest|thinking|orchestrator)\)\s*/gi, "")
    .replace(/-(?:low|medium|high|xhigh|max|latest)$/i, "")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function inferBucketGroup(modelPattern: string): "gemini" | "3p" | "argon" {
  if (/argon/i.test(modelPattern)) return "argon";
  if (/gemini/i.test(modelPattern)) return "gemini";
  return "3p";
}

function toSafeMicroUsd(usdPer1M: number): number {
  return Math.max(0, Math.round(usdPer1M * 1_000_000));
}

function isValidUsdRate(
  input: number,
  output: number,
  cacheRead: number,
  cacheWrite: number,
): boolean {
  if (!Number.isFinite(input) || input <= 0 || input > 500) return false;
  if (!Number.isFinite(output) || output <= 0 || output > 1000) return false;
  if (!Number.isFinite(cacheRead) || cacheRead < 0 || cacheRead > input * 2) return false;
  if (!Number.isFinite(cacheWrite) || cacheWrite < 0 || cacheWrite > input * 4) return false;
  return true;
}

export function extractModelsDevMicroRates(
  payload: unknown,
): ExtractedPricingRate[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, { models?: Record<string, unknown> }>;
  const seen = new Map<string, ExtractedPricingRate>();

  for (const providerKey of ["google", "anthropic", "openai", "openrouter", "groq"]) {
    const models = root[providerKey]?.models;
    if (!models || typeof models !== "object") continue;

    for (const [rawId, metaRaw] of Object.entries(models)) {
      const meta = metaRaw as {
        cost?: {
          input?: number;
          output?: number;
          cache_read?: number;
          cache_write?: number;
        };
      };
      const cleanId = rawId.replace(/^(?:google|anthropic|openai)\//i, "");
      if (!KEEP_MODEL_RE.test(cleanId) || SKIP_MODEL_RE.test(cleanId)) continue;
      if (
        (providerKey === "openrouter" || providerKey === "groq") &&
        !/gpt-oss/i.test(cleanId)
      ) {
        continue;
      }
      const cost = meta?.cost;
      if (!cost || typeof cost !== "object") continue;
      const input = Number(cost.input);
      const output = Number(cost.output);
      const cacheRead =
        cost.cache_read != null ? Number(cost.cache_read) : input * 0.1;
      const cacheWrite =
        cost.cache_write != null ? Number(cost.cache_write) : input;
      if (!isValidUsdRate(input, output, cacheRead, cacheWrite)) continue;

      const modelPattern = normalizeModelPattern(cleanId);
      if (
        !modelPattern ||
        !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(modelPattern) ||
        seen.has(modelPattern)
      ) {
        continue;
      }
      seen.set(modelPattern, {
        modelPattern,
        bucketGroup: inferBucketGroup(modelPattern),
        inMicroPer1M: toSafeMicroUsd(input),
        outMicroPer1M: toSafeMicroUsd(output),
        cacheReadMicroPer1M: toSafeMicroUsd(cacheRead),
        cacheWriteMicroPer1M: toSafeMicroUsd(cacheWrite),
      });
    }
  }
  return Array.from(seen.values());
}

export function extractLiteLlmMicroRates(
  payload: unknown,
): ExtractedPricingRate[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, Record<string, unknown>>;
  const seen = new Map<string, ExtractedPricingRate>();

  for (const [rawId, meta] of Object.entries(root)) {
    if (!meta || typeof meta !== "object") continue;
    const cleanId = rawId.replace(
      /^(?:google|gemini|anthropic|vertex_ai|openai)\//i,
      "",
    );
    if (!KEEP_MODEL_RE.test(cleanId) || SKIP_MODEL_RE.test(cleanId)) continue;
    if (
      rawId.includes("/") &&
      !/^(?:google|gemini|anthropic|openai)\//i.test(rawId)
    ) {
      continue;
    }

    const rawIn = Number(meta.input_cost_per_token);
    const rawOut = Number(meta.output_cost_per_token);
    if (!Number.isFinite(rawIn) || !Number.isFinite(rawOut) || rawIn <= 0 || rawOut <= 0) {
      continue;
    }
    const input = rawIn * 1_000_000;
    const output = rawOut * 1_000_000;
    const rawCr = Number(meta.cache_read_input_token_cost);
    const rawCw = Number(meta.cache_creation_input_token_cost);
    const cacheRead =
      Number.isFinite(rawCr) && rawCr >= 0 ? rawCr * 1_000_000 : input * 0.1;
    const cacheWrite =
      Number.isFinite(rawCw) && rawCw >= 0 ? rawCw * 1_000_000 : input;
    if (!isValidUsdRate(input, output, cacheRead, cacheWrite)) continue;

    const modelPattern = normalizeModelPattern(cleanId);
    if (
      !modelPattern ||
      !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(modelPattern) ||
      seen.has(modelPattern)
    ) {
      continue;
    }
    seen.set(modelPattern, {
      modelPattern,
      bucketGroup: inferBucketGroup(modelPattern),
      inMicroPer1M: toSafeMicroUsd(input),
      outMicroPer1M: toSafeMicroUsd(output),
      cacheReadMicroPer1M: toSafeMicroUsd(cacheRead),
      cacheWriteMicroPer1M: toSafeMicroUsd(cacheWrite),
    });
  }
  return Array.from(seen.values());
}

interface SyncMetaRow {
  source_name: string | null;
  etag: string | null;
  last_synced_at_ms: number | null;
  last_attempt_at_ms: number | null;
  last_error: string | null;
  synced_models_count: number;
  manual_overrides_json: string;
}

async function readSyncMeta(db: D1Database): Promise<SyncMetaRow | null> {
  try {
    return await db
      .prepare(
        `SELECT source_name, etag, last_synced_at_ms, last_attempt_at_ms,
                last_error, synced_models_count, manual_overrides_json
         FROM price_catalog_sync_meta
         WHERE singleton_key = 1`,
      )
      .first<SyncMetaRow>();
  } catch (err) {
    if (isMissingSchemaError(err)) return null;
    throw err;
  }
}

export async function recordManualPriceOverridePatterns(
  db: D1Database,
  patterns: string[],
): Promise<void> {
  if (patterns.length === 0) return;
  try {
    const existing = await readSyncMeta(db);
    let current: string[] = [];
    try {
      const parsed = JSON.parse(existing?.manual_overrides_json ?? "[]");
      if (Array.isArray(parsed)) current = parsed.map(String);
    } catch {
      current = [];
    }
    const merged = Array.from(
      new Set([...current, ...patterns.map((p) => p.trim().toLowerCase())]),
    );
    await db
      .prepare(
        `INSERT INTO price_catalog_sync_meta (
           singleton_key, source_name, etag, last_synced_at_ms, last_attempt_at_ms,
           last_error, synced_models_count, manual_overrides_json
         ) VALUES (1, NULL, NULL, NULL, NULL, NULL, 0, ?)
         ON CONFLICT(singleton_key) DO UPDATE SET
           manual_overrides_json = excluded.manual_overrides_json`,
      )
      .bind(JSON.stringify(merged))
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

async function writeSyncMeta(
  db: D1Database,
  meta: {
    sourceName: string | null;
    etag: string | null;
    lastSyncedAtMs: number | null;
    lastAttemptAtMs: number;
    lastError: string | null;
    syncedModelsCount: number;
    manualOverridesJson: string;
  },
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO price_catalog_sync_meta (
           singleton_key, source_name, etag, last_synced_at_ms, last_attempt_at_ms,
           last_error, synced_models_count, manual_overrides_json
         ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(singleton_key) DO UPDATE SET
           source_name = excluded.source_name,
           etag = excluded.etag,
           last_synced_at_ms = excluded.last_synced_at_ms,
           last_attempt_at_ms = excluded.last_attempt_at_ms,
           last_error = excluded.last_error,
           synced_models_count = excluded.synced_models_count`,
      )
      .bind(
        meta.sourceName,
        meta.etag,
        meta.lastSyncedAtMs,
        meta.lastAttemptAtMs,
        meta.lastError,
        meta.syncedModelsCount,
        meta.manualOverridesJson,
      )
      .run();
  } catch (err) {
    if (isMissingSchemaError(err)) return;
    throw err;
  }
}

async function getCurrentCatalogVersion(
  db: D1Database,
  familyId?: string,
): Promise<number> {
  try {
    const row = familyId
      ? await db
          .prepare(`SELECT price_catalog_version FROM families WHERE family_id = ?`)
          .bind(familyId)
          .first<{ price_catalog_version: number }>()
      : await db
          .prepare(`SELECT price_catalog_version FROM families LIMIT 1`)
          .first<{ price_catalog_version: number }>();
    return Number(row?.price_catalog_version ?? 1);
  } catch {
    return 1;
  }
}

/**
 * Performs 3-tier ETag live pricing synchronization (`models.dev` -> `litellm`) into D1 `price_catalog`,
 * skipping manual override patterns and enforcing 24h TTL + 6h failure cooldown when `force = false`.
 */
export async function syncPricingCatalogWithD1(
  env: Env,
  opts?: {
    force?: boolean;
    source?: "auto" | "models.dev" | "litellm";
    familyId?: string;
    nowMs?: number;
    fetchFn?: (url: string, init?: RequestInit) => Promise<Response>;
  },
): Promise<PricingSyncResult> {
  const nowMs = opts?.nowMs ?? getNowMs(env);
  const force = opts?.force === true;
  const sourceMode = opts?.source ?? "auto";
  const fetchFn = opts?.fetchFn ?? env.__TEST_PRICING_FETCHER ?? fetch;
  const existing = await readSyncMeta(env.DB);
  const manualOverridesJson = existing?.manual_overrides_json ?? "[]";
  let manualSet = new Set<string>();
  try {
    const parsed = JSON.parse(manualOverridesJson);
    if (Array.isArray(parsed)) {
      manualSet = new Set(parsed.map((x) => String(x).trim().toLowerCase()));
    }
  } catch {
    manualSet = new Set();
  }

  // Honor 24h freshness TTL and 6h failure cooldown for scheduled/non-forced runs
  if (!force && existing) {
    if (
      existing.last_synced_at_ms !== null &&
      nowMs - existing.last_synced_at_ms < PRICING_SYNC_TTL_MS
    ) {
      return {
        ok: true,
        updated: false,
        notModified: true,
        skippedCooldown: true,
        source: existing.source_name,
        syncedModelsCount: existing.synced_models_count,
        priceCatalogVersion: await getCurrentCatalogVersion(env.DB, opts?.familyId),
        syncedAtMs: existing.last_synced_at_ms,
      };
    }
    if (
      existing.last_error &&
      existing.last_attempt_at_ms !== null &&
      nowMs - existing.last_attempt_at_ms < PRICING_FAILURE_COOLDOWN_MS
    ) {
      return {
        ok: false,
        updated: false,
        notModified: false,
        skippedCooldown: true,
        source: existing.source_name,
        syncedModelsCount: existing.synced_models_count,
        priceCatalogVersion: await getCurrentCatalogVersion(env.DB, opts?.familyId),
        error: existing.last_error,
        syncedAtMs: existing.last_synced_at_ms ?? 0,
      };
    }
  }

  const plan: Array<"models.dev" | "litellm"> =
    sourceMode === "models.dev"
      ? ["models.dev"]
      : sourceMode === "litellm"
        ? ["litellm"]
        : ["models.dev", "litellm"];
  const errors: string[] = [];

  for (const srcName of plan) {
    const url = PRICING_SOURCES[srcName];
    const etag =
      !force && existing?.source_name === srcName ? existing.etag : null;
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "User-Agent": "agy-family-control-pricing-sync/0.7.0",
      };
      if (etag) {
        headers["If-None-Match"] = etag;
      }
      const resp = await fetchFn(url, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
      });

      if (resp.status === 304 && existing) {
        await writeSyncMeta(env.DB, {
          sourceName: srcName,
          etag: resp.headers.get("etag") || existing.etag,
          lastSyncedAtMs: nowMs,
          lastAttemptAtMs: nowMs,
          lastError: null,
          syncedModelsCount: existing.synced_models_count,
          manualOverridesJson,
        });
        return {
          ok: true,
          updated: false,
          notModified: true,
          source: srcName,
          syncedModelsCount: existing.synced_models_count,
          priceCatalogVersion: await getCurrentCatalogVersion(
            env.DB,
            opts?.familyId,
          ),
          syncedAtMs: nowMs,
        };
      }

      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} from ${srcName}`);
      }
      const json = await resp.json();
      const extracted =
        srcName === "models.dev"
          ? extractModelsDevMicroRates(json)
          : extractLiteLlmMicroRates(json);
      if (extracted.length < 3) {
        throw new Error(
          `Sanity guard rejected ${srcName} (${extracted.length} models)`,
        );
      }

      // Filter out admin manual override patterns so manual edits are NEVER clobbered!
      const toUpsert = extracted.filter((r) => !manualSet.has(r.modelPattern));
      const effectiveFromMs = 1735689600000;
      const CHUNK_SIZE = 40;
      for (let i = 0; i < toUpsert.length; i += CHUNK_SIZE) {
        const chunk = toUpsert.slice(i, i + CHUNK_SIZE);
        const stmts = chunk.map((r) =>
          env.DB.prepare(
            `INSERT INTO price_catalog (
               model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
               in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
             ) VALUES (?, ?, ?, 0, ?, ?, ?, ?)
             ON CONFLICT(model_pattern, effective_from_ms) DO UPDATE SET
               bucket_group = excluded.bucket_group,
               in_micro_per_1m = excluded.in_micro_per_1m,
               out_micro_per_1m = excluded.out_micro_per_1m,
               cache_read_micro_per_1m = excluded.cache_read_micro_per_1m,
               cache_write_micro_per_1m = excluded.cache_write_micro_per_1m`,
          ).bind(
            r.modelPattern,
            effectiveFromMs,
            r.bucketGroup,
            r.inMicroPer1M,
            r.outMicroPer1M,
            r.cacheReadMicroPer1M,
            r.cacheWriteMicroPer1M,
          ),
        );
        await env.DB.batch(stmts);
      }

      if (toUpsert.length > 0) {
        try {
          if (opts?.familyId) {
            await env.DB.prepare(
              `UPDATE families
               SET price_catalog_version = price_catalog_version + 1,
                   policy_revision = policy_revision + 1
               WHERE family_id = ?`,
            )
              .bind(opts.familyId)
              .run();
          } else {
            await env.DB.prepare(
              `UPDATE families
               SET price_catalog_version = price_catalog_version + 1,
                   policy_revision = policy_revision + 1`,
            ).run();
          }
        } catch (err) {
          if (!isMissingSchemaError(err)) throw err;
        }
      }

      await writeSyncMeta(env.DB, {
        sourceName: srcName,
        etag: resp.headers.get("etag") || null,
        lastSyncedAtMs: nowMs,
        lastAttemptAtMs: nowMs,
        lastError: null,
        syncedModelsCount: toUpsert.length,
        manualOverridesJson,
      });

      return {
        ok: true,
        updated: toUpsert.length > 0,
        notModified: false,
        source: srcName,
        syncedModelsCount: toUpsert.length,
        priceCatalogVersion: await getCurrentCatalogVersion(
          env.DB,
          opts?.familyId,
        ),
        syncedAtMs: nowMs,
      };
    } catch (err) {
      errors.push(`${srcName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const combinedErr = errors.join("; ").slice(0, 256);
  await writeSyncMeta(env.DB, {
    sourceName: existing?.source_name ?? null,
    etag: existing?.etag ?? null,
    lastSyncedAtMs: existing?.last_synced_at_ms ?? null,
    lastAttemptAtMs: nowMs,
    lastError: combinedErr,
    syncedModelsCount: existing?.synced_models_count ?? 0,
    manualOverridesJson,
  });

  return {
    ok: false,
    updated: false,
    notModified: false,
    source: existing?.source_name ?? null,
    syncedModelsCount: existing?.synced_models_count ?? 0,
    priceCatalogVersion: await getCurrentCatalogVersion(env.DB, opts?.familyId),
    error: combinedErr,
    syncedAtMs: existing?.last_synced_at_ms ?? 0,
  };
}
