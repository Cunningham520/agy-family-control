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
const KEEP_MODEL_RE =
  /(?:gemini|claude|gpt-oss|gpt-5|gpt-4|o3|o4|orchestrator|m537|m667|m668|m669|fable|neon|carbon|hydrogen|helium|argon)/i;

/**
 * Canonical model-pattern aliases for Q39 & live LS model identifiers
 * (e.g. `Gemini 3.1 Pro` / `gemini-3-1-pro`, `Orchestrator (Neon)` / `M537` -> `gemini-4-neon`).
 */
export const PRICING_MODEL_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "gemini-3-1-pro": "gemini-3.1-pro",
  "gemini-3-1-pro-preview": "gemini-3.1-pro-preview",
  "gemini-3-1-flash-lite": "gemini-3.1-flash-lite",
  "gemini-3-1-flash-image": "gemini-3.1-flash-image",
  "gemini-3-5-flash": "gemini-3.5-flash",
  "gemini-3-5-flash-lite": "gemini-3.5-flash-lite",
  "gemini-3-6-flash": "gemini-3.6-flash",
  "gemini-3-7-flash": "gemini-3.7-flash",
  "gemini-3-8-flash": "gemini-3.8-flash",
  "gemini-2-5-pro": "gemini-2.5-pro",
  "gemini-2-5-flash": "gemini-2.5-flash",
  "gemini-2-5-flash-lite": "gemini-2.5-flash-lite",
  "orchestrator-neon": "gemini-4-neon",
  "orchestrator-carbon": "gemini-4-carbon",
  "orchestrator-argon": "gemini-4-argon",
  "orchestrator-hydrogen": "gemini-4-hydrogen",
  "orchestrator-helium": "gemini-helium",
  "gemini-4-helium": "gemini-helium",
  "gemini-pro-orchestrator": "orchestrator",
  "gemini-pro-orchestrator-neon": "gemini-4-neon",
  "gemini-pro-orchestrator-carbon": "gemini-4-carbon",
  m537: "gemini-4-neon",
  m667: "gemini-4-carbon",
  m668: "gemini-4-argon",
  m669: "gemini-4-hydrogen",
});

/**
 * Calibrated Q39 + live-LS built-in micro-USD fallback catalog (USD per 1M tokens * 1,000,000).
 * Aligns Gemini 2.5/3/3.1 cache-read rates (0.1x input), Claude 4.5-5.5 / Fable, GPT-OSS 120B,
 * and Antigravity Orchestrator (Neon/Carbon/Argon/Hydrogen) identifiers.
 */
export const BUILTIN_FALLBACK_PRICING_RATES: readonly ExtractedPricingRate[] = Object.freeze([
  // Gemini 3.1 / 3.x / 2.5 pool
  { modelPattern: "gemini-3.1-pro", bucketGroup: "gemini", inMicroPer1M: 2_000_000, outMicroPer1M: 12_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "gemini-3-1-pro", bucketGroup: "gemini", inMicroPer1M: 2_000_000, outMicroPer1M: 12_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "gemini-3.1-pro-preview", bucketGroup: "gemini", inMicroPer1M: 2_000_000, outMicroPer1M: 12_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "gemini-3.1-flash-lite", bucketGroup: "gemini", inMicroPer1M: 250_000, outMicroPer1M: 1_500_000, cacheReadMicroPer1M: 25_000, cacheWriteMicroPer1M: 250_000 },
  { modelPattern: "gemini-3.1-flash-image", bucketGroup: "gemini", inMicroPer1M: 300_000, outMicroPer1M: 2_500_000, cacheReadMicroPer1M: 30_000, cacheWriteMicroPer1M: 300_000 },
  { modelPattern: "gemini-3.5-flash", bucketGroup: "gemini", inMicroPer1M: 1_500_000, outMicroPer1M: 9_000_000, cacheReadMicroPer1M: 150_000, cacheWriteMicroPer1M: 1_500_000 },
  { modelPattern: "gemini-3.5-flash-lite", bucketGroup: "gemini", inMicroPer1M: 300_000, outMicroPer1M: 2_500_000, cacheReadMicroPer1M: 30_000, cacheWriteMicroPer1M: 300_000 },
  { modelPattern: "gemini-3.6-flash", bucketGroup: "gemini", inMicroPer1M: 750_000, outMicroPer1M: 3_750_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 750_000 },
  { modelPattern: "gemini-3.7-flash", bucketGroup: "gemini", inMicroPer1M: 750_000, outMicroPer1M: 3_750_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 750_000 },
  { modelPattern: "gemini-3.8-flash", bucketGroup: "gemini", inMicroPer1M: 750_000, outMicroPer1M: 3_750_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 750_000 },
  { modelPattern: "gemini-3-8-flash", bucketGroup: "gemini", inMicroPer1M: 750_000, outMicroPer1M: 3_750_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 750_000 },
  { modelPattern: "gemini-3-pro", bucketGroup: "gemini", inMicroPer1M: 2_000_000, outMicroPer1M: 12_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "gemini-3-flash", bucketGroup: "gemini", inMicroPer1M: 500_000, outMicroPer1M: 3_000_000, cacheReadMicroPer1M: 50_000, cacheWriteMicroPer1M: 500_000 },
  { modelPattern: "gemini-3-flash-preview", bucketGroup: "gemini", inMicroPer1M: 500_000, outMicroPer1M: 3_000_000, cacheReadMicroPer1M: 50_000, cacheWriteMicroPer1M: 500_000 },
  { modelPattern: "gemini-2.5-pro", bucketGroup: "gemini", inMicroPer1M: 1_250_000, outMicroPer1M: 10_000_000, cacheReadMicroPer1M: 125_000, cacheWriteMicroPer1M: 1_250_000 },
  { modelPattern: "gemini-2.5-flash", bucketGroup: "gemini", inMicroPer1M: 300_000, outMicroPer1M: 2_500_000, cacheReadMicroPer1M: 30_000, cacheWriteMicroPer1M: 300_000 },
  { modelPattern: "gemini-2.5-flash-lite", bucketGroup: "gemini", inMicroPer1M: 100_000, outMicroPer1M: 400_000, cacheReadMicroPer1M: 10_000, cacheWriteMicroPer1M: 100_000 },
  // Gemini 4 / Antigravity Orchestrator (Neon M537 / Carbon M667 / Argon M668 / Hydrogen M669)
  { modelPattern: "gemini-4-neon", bucketGroup: "gemini", inMicroPer1M: 3_000_000, outMicroPer1M: 15_000_000, cacheReadMicroPer1M: 150_000, cacheWriteMicroPer1M: 3_000_000 },
  { modelPattern: "orchestrator-neon", bucketGroup: "gemini", inMicroPer1M: 3_000_000, outMicroPer1M: 15_000_000, cacheReadMicroPer1M: 150_000, cacheWriteMicroPer1M: 3_000_000 },
  { modelPattern: "m537", bucketGroup: "gemini", inMicroPer1M: 3_000_000, outMicroPer1M: 15_000_000, cacheReadMicroPer1M: 150_000, cacheWriteMicroPer1M: 3_000_000 },
  { modelPattern: "gemini-4-carbon", bucketGroup: "gemini", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 4_000_000 },
  { modelPattern: "orchestrator-carbon", bucketGroup: "gemini", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 4_000_000 },
  { modelPattern: "m667", bucketGroup: "gemini", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 4_000_000 },
  { modelPattern: "gemini-4-hydrogen", bucketGroup: "gemini", inMicroPer1M: 1_500_000, outMicroPer1M: 7_500_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 1_500_000 },
  { modelPattern: "gemini-helium", bucketGroup: "gemini", inMicroPer1M: 1_500_000, outMicroPer1M: 7_500_000, cacheReadMicroPer1M: 75_000, cacheWriteMicroPer1M: 1_500_000 },
  { modelPattern: "gemini-4-argon", bucketGroup: "argon", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 4_000_000 },
  { modelPattern: "orchestrator-argon", bucketGroup: "argon", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 4_000_000 },
  // 3P Claude & GPT frontier pool
  { modelPattern: "claude-opus-5-5", bucketGroup: "3p", inMicroPer1M: 4_000_000, outMicroPer1M: 20_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 5_000_000 },
  { modelPattern: "claude-opus-5", bucketGroup: "3p", inMicroPer1M: 5_000_000, outMicroPer1M: 25_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 6_250_000 },
  { modelPattern: "claude-opus-4-8", bucketGroup: "3p", inMicroPer1M: 5_000_000, outMicroPer1M: 25_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 6_250_000 },
  { modelPattern: "claude-opus-4-7", bucketGroup: "3p", inMicroPer1M: 5_000_000, outMicroPer1M: 25_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 6_250_000 },
  { modelPattern: "claude-opus-4-6", bucketGroup: "3p", inMicroPer1M: 5_000_000, outMicroPer1M: 25_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 6_250_000 },
  { modelPattern: "claude-opus-4-5", bucketGroup: "3p", inMicroPer1M: 5_000_000, outMicroPer1M: 25_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 6_250_000 },
  { modelPattern: "claude-sonnet-5-5", bucketGroup: "3p", inMicroPer1M: 2_000_000, outMicroPer1M: 10_000_000, cacheReadMicroPer1M: 100_000, cacheWriteMicroPer1M: 2_500_000 },
  { modelPattern: "claude-sonnet-5", bucketGroup: "3p", inMicroPer1M: 2_000_000, outMicroPer1M: 10_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 2_500_000 },
  { modelPattern: "claude-sonnet-4-6", bucketGroup: "3p", inMicroPer1M: 3_000_000, outMicroPer1M: 15_000_000, cacheReadMicroPer1M: 300_000, cacheWriteMicroPer1M: 3_750_000 },
  { modelPattern: "claude-sonnet-4-5", bucketGroup: "3p", inMicroPer1M: 3_000_000, outMicroPer1M: 15_000_000, cacheReadMicroPer1M: 300_000, cacheWriteMicroPer1M: 3_750_000 },
  { modelPattern: "claude-haiku-5-5", bucketGroup: "3p", inMicroPer1M: 100_000, outMicroPer1M: 500_000, cacheReadMicroPer1M: 10_000, cacheWriteMicroPer1M: 125_000 },
  { modelPattern: "claude-haiku-4-5", bucketGroup: "3p", inMicroPer1M: 1_000_000, outMicroPer1M: 5_000_000, cacheReadMicroPer1M: 100_000, cacheWriteMicroPer1M: 1_250_000 },
  { modelPattern: "claude-fable-5-2", bucketGroup: "3p", inMicroPer1M: 8_000_000, outMicroPer1M: 40_000_000, cacheReadMicroPer1M: 200_000, cacheWriteMicroPer1M: 10_000_000 },
  { modelPattern: "claude-fable-5-1", bucketGroup: "3p", inMicroPer1M: 10_000_000, outMicroPer1M: 50_000_000, cacheReadMicroPer1M: 250_000, cacheWriteMicroPer1M: 12_500_000 },
  { modelPattern: "claude-fable-5", bucketGroup: "3p", inMicroPer1M: 10_000_000, outMicroPer1M: 50_000_000, cacheReadMicroPer1M: 1_000_000, cacheWriteMicroPer1M: 12_500_000 },
  { modelPattern: "gpt-oss-120b", bucketGroup: "3p", inMicroPer1M: 150_000, outMicroPer1M: 600_000, cacheReadMicroPer1M: 15_000, cacheWriteMicroPer1M: 150_000 },
  { modelPattern: "gpt-5", bucketGroup: "3p", inMicroPer1M: 1_250_000, outMicroPer1M: 10_000_000, cacheReadMicroPer1M: 125_000, cacheWriteMicroPer1M: 1_250_000 },
  { modelPattern: "gpt-5-mini", bucketGroup: "3p", inMicroPer1M: 250_000, outMicroPer1M: 2_000_000, cacheReadMicroPer1M: 25_000, cacheWriteMicroPer1M: 250_000 },
  { modelPattern: "gpt-4.1", bucketGroup: "3p", inMicroPer1M: 2_000_000, outMicroPer1M: 8_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "gpt-4o", bucketGroup: "3p", inMicroPer1M: 2_500_000, outMicroPer1M: 10_000_000, cacheReadMicroPer1M: 1_250_000, cacheWriteMicroPer1M: 2_500_000 },
  { modelPattern: "o3", bucketGroup: "3p", inMicroPer1M: 2_000_000, outMicroPer1M: 8_000_000, cacheReadMicroPer1M: 500_000, cacheWriteMicroPer1M: 2_000_000 },
  { modelPattern: "o4-mini", bucketGroup: "3p", inMicroPer1M: 1_100_000, outMicroPer1M: 4_400_000, cacheReadMicroPer1M: 275_000, cacheWriteMicroPer1M: 1_100_000 },
]);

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
  const lower = String(raw || "").trim().toLowerCase();
  if (/^orchestrator\s*\(\s*neon\s*\)$/.test(lower)) return "orchestrator-neon";
  if (/^orchestrator\s*\(\s*carbon\s*\)$/.test(lower)) return "orchestrator-carbon";
  if (/^orchestrator\s*\(\s*argon\s*\)$/.test(lower)) return "orchestrator-argon";
  if (/^orchestrator\s*\(\s*hydrogen\s*\)$/.test(lower)) return "orchestrator-hydrogen";
  return lower
    .replace(/\s*\((?:low|medium|high|xhigh|max|latest|thinking|orchestrator)\)\s*/gi, "")
    .replace(/-(?:low|medium|high|xhigh|max|latest)$/i, "")
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function canonicalizePricingVersionSeparator(norm: string): string {
  if (norm.startsWith("claude-")) {
    return norm.replace(/(\d)\.(\d)/g, "$1-$2");
  }
  if (norm.startsWith("gemini-")) {
    return norm.replace(/^gemini-(\d+)-(\d+)(?=-|$)/, "gemini-$1.$2");
  }
  return norm;
}

export function resolveCanonicalPricingPattern(raw: string): string {
  const norm = normalizeModelPattern(raw);
  const aliased = PRICING_MODEL_ALIASES[norm];
  if (aliased) return aliased;
  const canonical = canonicalizePricingVersionSeparator(norm);
  return PRICING_MODEL_ALIASES[canonical] ?? canonical;
}

function inferBucketGroup(modelPattern: string): "gemini" | "3p" | "argon" {
  if (/argon|m668/i.test(modelPattern)) return "argon";
  if (
    /(?:gemini|orchestrator|neon|carbon|hydrogen|helium|imagen|nano-banana|image-generator|m537|m667|m669)/i.test(
      modelPattern,
    )
  ) {
    return "gemini";
  }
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

      const modelPattern = resolveCanonicalPricingPattern(cleanId);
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

    const modelPattern = resolveCanonicalPricingPattern(cleanId);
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
        "User-Agent": "agy-family-control-pricing-sync/0.9.1",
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
      const effectiveFromMs = Math.max(1_735_689_600_000, nowMs);

      // Diff against latest effective existing rows per pattern so an upstream ETag change on
      // unrelated models does NOT spuriously bump `price_catalog_version` and wipe
      // `calibration_samples_buffer` every 24h, while preserving historical rates for past events.
      const existingByPattern = new Map<
        string,
        {
          bucket_group: string;
          is_flagship_fallback: number;
          in_micro_per_1m: number;
          out_micro_per_1m: number;
          cache_read_micro_per_1m: number;
          cache_write_micro_per_1m: number;
        }
      >();
      try {
        const existingRows = await env.DB.prepare(
          `SELECT model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
                  in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
           FROM price_catalog
           WHERE effective_from_ms <= ?
           ORDER BY effective_from_ms ASC`,
        )
          .bind(effectiveFromMs)
          .all<{
            model_pattern: string;
            effective_from_ms: number;
            bucket_group: string;
            is_flagship_fallback: number;
            in_micro_per_1m: number;
            out_micro_per_1m: number;
            cache_read_micro_per_1m: number;
            cache_write_micro_per_1m: number;
          }>();
        for (const row of existingRows.results ?? []) {
          existingByPattern.set(String(row.model_pattern), {
            bucket_group: String(row.bucket_group),
            is_flagship_fallback: Number(row.is_flagship_fallback ?? 0),
            in_micro_per_1m: Number(row.in_micro_per_1m),
            out_micro_per_1m: Number(row.out_micro_per_1m),
            cache_read_micro_per_1m: Number(row.cache_read_micro_per_1m),
            cache_write_micro_per_1m: Number(row.cache_write_micro_per_1m),
          });
        }
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
      }

      const changedToUpsert = toUpsert.filter((r) => {
        const cur = existingByPattern.get(r.modelPattern);
        if (!cur) return true;
        return (
          cur.bucket_group !== r.bucketGroup ||
          cur.is_flagship_fallback !== 0 ||
          cur.in_micro_per_1m !== r.inMicroPer1M ||
          cur.out_micro_per_1m !== r.outMicroPer1M ||
          cur.cache_read_micro_per_1m !== r.cacheReadMicroPer1M ||
          cur.cache_write_micro_per_1m !== r.cacheWriteMicroPer1M
        );
      });

      const CHUNK_SIZE = 40;
      for (let i = 0; i < changedToUpsert.length; i += CHUNK_SIZE) {
        const chunk = changedToUpsert.slice(i, i + CHUNK_SIZE);
        const stmts = chunk.map((r) =>
          env.DB.prepare(
            `INSERT INTO price_catalog (
               model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
               in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
             ) VALUES (?, ?, ?, 0, ?, ?, ?, ?)
             ON CONFLICT(model_pattern, effective_from_ms) DO UPDATE SET
               bucket_group = excluded.bucket_group,
               is_flagship_fallback = 0,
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

      if (changedToUpsert.length > 0) {
        try {
          // Global `price_catalog` changed: bump ALL hosted families so no DO serves stale calibration buffers.
          await env.DB.prepare(
            `UPDATE families
             SET price_catalog_version = price_catalog_version + 1,
                 policy_revision = policy_revision + 1`,
          ).run();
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
        updated: changedToUpsert.length > 0,
        notModified: changedToUpsert.length === 0,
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

/**
 * Non-destructively seeds any missing built-in fallback rates into D1 `price_catalog`
 * (honoring `manual_overrides_json`, never overwriting existing rows).
 */
export async function seedMissingBuiltinPricingCatalog(
  db: D1Database,
  opts?: { effectiveFromMs?: number },
): Promise<{ insertedCount: number }> {
  const effectiveFromMs = opts?.effectiveFromMs ?? 1735689600000;
  const existingMeta = await readSyncMeta(db);
  let manualSet = new Set<string>();
  try {
    const parsed = JSON.parse(existingMeta?.manual_overrides_json ?? "[]");
    if (Array.isArray(parsed)) {
      manualSet = new Set(parsed.map((x) => String(x).trim().toLowerCase()));
    }
  } catch {
    manualSet = new Set();
  }

  const candidates = BUILTIN_FALLBACK_PRICING_RATES.filter(
    (r) => !manualSet.has(r.modelPattern),
  );
  let insertedCount = 0;
  const CHUNK_SIZE = 40;
  for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
    const chunk = candidates.slice(i, i + CHUNK_SIZE);
    const stmts = chunk.map((r) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO price_catalog (
             model_pattern, effective_from_ms, bucket_group, is_flagship_fallback,
             in_micro_per_1m, out_micro_per_1m, cache_read_micro_per_1m, cache_write_micro_per_1m
           ) VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
        )
        .bind(
          r.modelPattern,
          effectiveFromMs,
          r.bucketGroup,
          r.inMicroPer1M,
          r.outMicroPer1M,
          r.cacheReadMicroPer1M,
          r.cacheWriteMicroPer1M,
        ),
    );
    const results = await db.batch(stmts);
    for (const res of results) {
      insertedCount += Number(res?.meta?.changes ?? 0);
    }
  }
  return { insertedCount };
}
