import fs from "node:fs";
import path from "node:path";
import type { DynamicPriceCatalogItem, PricingStatus } from "./schemas.ts";
import { atomicWriteFileSync } from "./win32-fs-safe.ts";

export type ModelBucketGroup = "gemini" | "3p" | "argon";

export interface PriceCatalogEntry {
  /** Normalized lowercase model ID or prefix pattern (e.g. `"claude-opus-4-6"`, `"gemini-2.5-pro"`). */
  readonly modelPattern: string;
  /** UTC epoch milliseconds from which this price entry takes effect. */
  readonly effectiveFromMs: number;
  readonly bucketGroup: ModelBucketGroup;
  /** If true, used as the conservative flagship reservation price for unknown/unlisted models in this bucketGroup. */
  readonly isFlagshipFallback: boolean;
  /** Integer micro-USD ($1 = 1,000,000 micro-USD) per 1,000,000 tokens. */
  readonly inMicroPer1M: number;
  readonly outMicroPer1M: number;
  readonly cacheReadMicroPer1M: number;
  readonly cacheWriteMicroPer1M: number;
  /** Optional distinct rate for standalone thinking tokens; defaults to `outMicroPer1M`. */
  readonly thinkingMicroPer1M?: number;
}

export interface TokenUsageInput {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
  /**
   * Optional standalone thinking/reasoning tokens (e.g. supplemented from Tier-B SQLite `gen_metadata`).
   * To avoid double-counting (`audit/01` M-01), only billed separately when `thinkingAlreadyInOutput` is `false`.
   */
  readonly thinkingTokens?: number;
  readonly thinkingAlreadyInOutput?: boolean;
}

export interface PricedUsageResult {
  readonly normalizedModel: string;
  readonly matchedPattern: string;
  readonly bucketGroup: ModelBucketGroup;
  readonly defaultFiveHourBucketId: string;
  readonly defaultWeeklyBucketId: string;
  readonly pricingStatus: PricingStatus;
  readonly totalTokens: number;
  readonly costMicroUsd: number;
}

const ONE_MILLION_BIG = 1_000_000n;
const HALF_MILLION_BIG = 500_000n;
const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Default built-in versioned pricing catalog (micro-USD per 1M tokens) including
 * conservative flagship fallback rows (`isFlagshipFallback: true`) for every bucket group (`docs/03` §5.2).
 */
export const DEFAULT_PRICE_CATALOG: readonly PriceCatalogEntry[] = [
  // ---- Gemini Pool ----
  {
    modelPattern: "gemini-2.5-flash-lite",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 100_000,
    outMicroPer1M: 400_000,
    cacheReadMicroPer1M: 25_000,
    cacheWriteMicroPer1M: 125_000,
  },
  {
    modelPattern: "gemini-2.5-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 300_000,
    outMicroPer1M: 2_500_000,
    cacheReadMicroPer1M: 75_000,
    cacheWriteMicroPer1M: 375_000,
  },
  {
    modelPattern: "gemini-2.5-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1_250_000,
    outMicroPer1M: 10_000_000,
    cacheReadMicroPer1M: 312_500,
    cacheWriteMicroPer1M: 1_562_500,
  },
  {
    modelPattern: "gemini-3-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 350_000,
    outMicroPer1M: 2_800_000,
    cacheReadMicroPer1M: 87_500,
    cacheWriteMicroPer1M: 437_500,
  },
  {
    modelPattern: "gemini-3-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 2_000_000,
    outMicroPer1M: 12_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 2_500_000,
  },
  {
    modelPattern: "gemini-3-8-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 750_000,
    outMicroPer1M: 3_750_000,
    cacheReadMicroPer1M: 75_000,
    cacheWriteMicroPer1M: 750_000,
  },
  {
    modelPattern: "gemini-3.8-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 750_000,
    outMicroPer1M: 3_750_000,
    cacheReadMicroPer1M: 75_000,
    cacheWriteMicroPer1M: 750_000,
  },
  {
    modelPattern: "gemini-3-8-flash",
    effectiveFromMs: 1_798_761_600_000, // 2027-01-01T00:00:00Z scheduled rate
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1_500_000,
    outMicroPer1M: 7_500_000,
    cacheReadMicroPer1M: 150_000,
    cacheWriteMicroPer1M: 1_500_000,
  },
  {
    modelPattern: "gemini-3.8-flash",
    effectiveFromMs: 1_798_761_600_000, // 2027-01-01T00:00:00Z scheduled rate
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1_500_000,
    outMicroPer1M: 7_500_000,
    cacheReadMicroPer1M: 150_000,
    cacheWriteMicroPer1M: 1_500_000,
  },
  {
    modelPattern: "gemini-4-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 400_000,
    outMicroPer1M: 3_000_000,
    cacheReadMicroPer1M: 100_000,
    cacheWriteMicroPer1M: 500_000,
  },
  {
    modelPattern: "gemini-4-hydrogen",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1_500_000,
    outMicroPer1M: 7_500_000,
    cacheReadMicroPer1M: 75_000,
    cacheWriteMicroPer1M: 1_500_000,
  },
  {
    modelPattern: "gemini-4-carbon",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 4_000_000,
    outMicroPer1M: 20_000_000,
    cacheReadMicroPer1M: 200_000,
    cacheWriteMicroPer1M: 4_000_000,
  },
  {
    modelPattern: "gemini-4-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 2_000_000,
    outMicroPer1M: 12_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 2_500_000,
  },
  {
    modelPattern: "gemini-4-neon",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 3_000_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 150_000,
    cacheWriteMicroPer1M: 3_000_000,
  },
  {
    modelPattern: "orchestrator",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1_250_000,
    outMicroPer1M: 10_000_000,
    cacheReadMicroPer1M: 312_500,
    cacheWriteMicroPer1M: 1_562_500,
  },
  {
    modelPattern: "gemini-flagship-fallback",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: true,
    inMicroPer1M: 2_500_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 625_000,
    cacheWriteMicroPer1M: 3_125_000,
  },

  // ---- Argon Experimental / Frontier Pool (2026-12 verified: $4/$20/$0.20/$4) ----
  {
    modelPattern: "gemini-4-argon",
    effectiveFromMs: 0,
    bucketGroup: "argon",
    isFlagshipFallback: false,
    inMicroPer1M: 4_000_000,
    outMicroPer1M: 20_000_000,
    cacheReadMicroPer1M: 200_000,
    cacheWriteMicroPer1M: 4_000_000,
  },
  {
    modelPattern: "argon",
    effectiveFromMs: 0,
    bucketGroup: "argon",
    isFlagshipFallback: true,
    inMicroPer1M: 4_000_000,
    outMicroPer1M: 20_000_000,
    cacheReadMicroPer1M: 200_000,
    cacheWriteMicroPer1M: 4_000_000,
  },

  // ---- Third-Party Frontier Pool (Claude & GPT — 2026-12 verified) ----
  {
    modelPattern: "claude-opus-5-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 4_000_000,
    outMicroPer1M: 20_000_000,
    cacheReadMicroPer1M: 400_000,
    cacheWriteMicroPer1M: 5_000_000,
  },
  {
    modelPattern: "claude-sonnet-5-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2_000_000,
    outMicroPer1M: 10_000_000,
    cacheReadMicroPer1M: 200_000,
    cacheWriteMicroPer1M: 2_500_000,
  },
  {
    modelPattern: "claude-haiku-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1_000_000,
    outMicroPer1M: 5_000_000,
    cacheReadMicroPer1M: 100_000,
    cacheWriteMicroPer1M: 1_250_000,
  },
  {
    modelPattern: "claude-sonnet-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3_000_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 300_000,
    cacheWriteMicroPer1M: 3_750_000,
  },
  {
    modelPattern: "claude-sonnet-4-6",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3_000_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 300_000,
    cacheWriteMicroPer1M: 3_750_000,
  },
  {
    modelPattern: "claude-3-7-sonnet",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3_000_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 300_000,
    cacheWriteMicroPer1M: 3_750_000,
  },
  {
    modelPattern: "claude-opus-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 5_000_000,
    outMicroPer1M: 25_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 6_250_000,
  },
  {
    modelPattern: "claude-opus-4-6",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 5_000_000,
    outMicroPer1M: 25_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 6_250_000,
  },
  {
    modelPattern: "gpt-4.1",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2_000_000,
    outMicroPer1M: 8_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 2_000_000,
  },
  {
    modelPattern: "gpt-4o",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2_500_000,
    outMicroPer1M: 10_000_000,
    cacheReadMicroPer1M: 1_250_000,
    cacheWriteMicroPer1M: 2_500_000,
  },
  {
    modelPattern: "gpt-5-mini",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 250_000,
    outMicroPer1M: 2_000_000,
    cacheReadMicroPer1M: 25_000,
    cacheWriteMicroPer1M: 250_000,
  },
  {
    modelPattern: "gpt-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1_250_000,
    outMicroPer1M: 10_000_000,
    cacheReadMicroPer1M: 125_000,
    cacheWriteMicroPer1M: 1_250_000,
  },
  {
    modelPattern: "o3",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2_000_000,
    outMicroPer1M: 8_000_000,
    cacheReadMicroPer1M: 500_000,
    cacheWriteMicroPer1M: 2_000_000,
  },
  {
    modelPattern: "o4-mini",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1_100_000,
    outMicroPer1M: 4_400_000,
    cacheReadMicroPer1M: 275_000,
    cacheWriteMicroPer1M: 1_100_000,
  },
  {
    modelPattern: "gpt-oss-120b",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1_000_000,
    outMicroPer1M: 4_000_000,
    cacheReadMicroPer1M: 250_000,
    cacheWriteMicroPer1M: 1_000_000,
  },
  {
    modelPattern: "3p-flagship-fallback",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: true,
    inMicroPer1M: 15_000_000,
    outMicroPer1M: 75_000_000,
    cacheReadMicroPer1M: 1_500_000,
    cacheWriteMicroPer1M: 18_750_000,
  },
];

const TIER_SUFFIX_RE =
  /(?:-(?:high|medium|low|xhigh|thinking|tiered|preview|experimental|latest|exp|\d{8}))+$/i;
const PAREN_TIER_SUFFIX_RE = /\s*\([^)]*\)\s*$/;

/**
 * Strips tier/date suffixes (e.g. `claude-sonnet-4-6-thinking-high` -> `claude-sonnet-4-6`,
 * `"Claude Opus 4.5"` -> `claude-opus-4-5`, `"Claude Opus 4.6 (Thinking)"` -> `claude-opus-4-6`)
 * while preserving base version numbers (`audit/01` §1.2 `pricing.ts`).
 */
export function normalizeModelIdentifier(rawModel: string | null | undefined): string {
  const cleaned = (rawModel ?? "").trim().toLowerCase();
  if (!cleaned || cleaned === "unknown" || cleaned === "auto") {
    return "unknown";
  }
  const withoutParens = cleaned.replace(PAREN_TIER_SUFFIX_RE, "").trim();
  const hyphenated = withoutParens.replace(/\s+/g, "-");
  const stripped = hyphenated.replace(TIER_SUFFIX_RE, "");
  return stripped || hyphenated || cleaned;
}

/**
 * Classifies a model identifier into its official Antigravity quota pool group.
 * Unknown future models conservatively classify to `"3p"` unless they carry Gemini/Argon markers.
 */
export function classifyModelBucketGroup(
  rawModel: string | null | undefined,
): ModelBucketGroup {
  const norm = (rawModel ?? "").trim().toLowerCase();
  if (norm.includes("argon")) {
    return "argon";
  }
  if (
    norm.startsWith("gemini") ||
    norm.includes("orchestrator") ||
    norm.includes("hydrogen") ||
    norm.includes("carbon") ||
    norm.includes("neon") ||
    norm.includes("flash")
  ) {
    return "gemini";
  }
  return "3p";
}

export function defaultFiveHourBucketForGroup(group: ModelBucketGroup): string {
  switch (group) {
    case "gemini":
      return "gemini-5h";
    case "argon":
      return "argon-5h";
    case "3p":
      return "3p-5h";
  }
}

export function defaultWeeklyBucketForGroup(group: ModelBucketGroup): string {
  switch (group) {
    case "gemini":
      return "gemini-weekly";
    case "argon":
      return "argon-weekly";
    case "3p":
      return "3p-weekly";
  }
}

export function defaultBucketsForGroup(
  group: ModelBucketGroup,
): readonly [string, string] {
  return [
    defaultFiveHourBucketForGroup(group),
    defaultWeeklyBucketForGroup(group),
  ];
}

function assertValidTokenCount(name: string, val: number): bigint {
  if (!Number.isInteger(val) || val < 0 || val > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Invalid non-negative integer token count for ${name}: ${val}`);
  }
  return BigInt(val);
}

/**
 * Selects the best matching price entry at `occurredAtMs`:
 * 1) Exact match on `normalizedModel` or `rawLower` with highest `effectiveFromMs <= occurredAtMs` (excluding fallback rows unless named);
 * 2) Longest prefix match (`rawLower.startsWith(entry.modelPattern)`) with highest `effectiveFromMs <= occurredAtMs`;
 * 3) Conservative Flagship Fallback entry (`isFlagshipFallback: true`) for the model's `bucketGroup` -> `provisional_priced`!
 */
export function resolvePriceCatalogEntry(
  rawModel: string | null | undefined,
  occurredAtMs: number,
  catalog: readonly PriceCatalogEntry[] = DEFAULT_PRICE_CATALOG,
): {
  entry: PriceCatalogEntry;
  pricingStatus: PricingStatus;
  normalizedModel: string;
} {
  const rawLower = (rawModel ?? "").trim().toLowerCase();
  const normalizedModel = normalizeModelIdentifier(rawLower);
  const eligible = catalog.filter((c) => c.effectiveFromMs <= occurredAtMs);

  if (normalizedModel !== "unknown") {
    const dottedToHyphen = normalizedModel.replace(/\./g, "-");
    // 1. Exact match
    const exactMatches = eligible
      .filter(
        (c) =>
          (!c.isFlagshipFallback || c.modelPattern === normalizedModel) &&
          (c.modelPattern === normalizedModel ||
            c.modelPattern === dottedToHyphen ||
            c.modelPattern === rawLower),
      )
      .sort((a, b) => b.effectiveFromMs - a.effectiveFromMs);

    if (exactMatches.length > 0) {
      return {
        entry: exactMatches[0]!,
        pricingStatus: "priced",
        normalizedModel,
      };
    }

    // 2. Longest prefix match on non-fallback entries
    const prefixMatches = eligible
      .filter(
        (c) =>
          !c.isFlagshipFallback &&
          (normalizedModel.startsWith(c.modelPattern) ||
            dottedToHyphen.startsWith(c.modelPattern) ||
            rawLower.startsWith(c.modelPattern)),
      )
      .sort((a, b) => {
        if (b.modelPattern.length !== a.modelPattern.length) {
          return b.modelPattern.length - a.modelPattern.length;
        }
        return b.effectiveFromMs - a.effectiveFromMs;
      });

    if (prefixMatches.length > 0) {
      return {
        entry: prefixMatches[0]!,
        pricingStatus: "priced",
        normalizedModel,
      };
    }
  }

  // 3. Unknown / new model -> Flagship fallback reservation (`provisional_priced`)
  const bucketGroup = classifyModelBucketGroup(rawLower);
  const fallbacks = eligible
    .filter((c) => c.isFlagshipFallback && c.bucketGroup === bucketGroup)
    .sort((a, b) => {
      if (b.inMicroPer1M !== a.inMicroPer1M) {
        return b.inMicroPer1M - a.inMicroPer1M;
      }
      return b.effectiveFromMs - a.effectiveFromMs;
    });

  const fallbackEntry =
    fallbacks[0] ??
    DEFAULT_PRICE_CATALOG.find(
      (c) => c.isFlagshipFallback && c.bucketGroup === "3p",
    )!;

  return {
    entry: fallbackEntry,
    pricingStatus: "provisional_priced",
    normalizedModel,
  };
}

/**
 * Exact `BigInt` integer micro-dollar pricing with half-up rounding and overflow protection (`docs/01` M-01/M-08).
 */
export function priceTokenUsage(params: {
  model: string | null | undefined;
  usage: TokenUsageInput;
  occurredAtMs?: number;
  catalog?: readonly PriceCatalogEntry[];
}): PricedUsageResult {
  const occurredAtMs = params.occurredAtMs ?? Date.now();
  const catalog = params.catalog ?? DEFAULT_PRICE_CATALOG;
  const { entry, pricingStatus, normalizedModel } = resolvePriceCatalogEntry(
    params.model,
    occurredAtMs,
    catalog,
  );

  const inTok = assertValidTokenCount("inputTokens", params.usage.inputTokens);
  const outTok = assertValidTokenCount("outputTokens", params.usage.outputTokens);
  const crTok = assertValidTokenCount(
    "cacheReadTokens",
    params.usage.cacheReadTokens ?? 0,
  );
  const cwTok = assertValidTokenCount(
    "cacheWriteTokens",
    params.usage.cacheWriteTokens ?? 0,
  );
  const extraThinkingTok = params.usage.thinkingAlreadyInOutput
    ? 0n
    : assertValidTokenCount("thinkingTokens", params.usage.thinkingTokens ?? 0);

  const totalTokensBig = inTok + outTok + crTok + cwTok + extraThinkingTok;
  if (totalTokensBig > MAX_SAFE_BIG) {
    throw new RangeError("Total token sum exceeds MAX_SAFE_INTEGER");
  }

  const thinkingRate = BigInt(entry.thinkingMicroPer1M ?? entry.outMicroPer1M);
  const numerator =
    inTok * BigInt(entry.inMicroPer1M) +
    outTok * BigInt(entry.outMicroPer1M) +
    crTok * BigInt(entry.cacheReadMicroPer1M) +
    cwTok * BigInt(entry.cacheWriteMicroPer1M) +
    extraThinkingTok * thinkingRate;

  const costMicroBig = (numerator + HALF_MILLION_BIG) / ONE_MILLION_BIG;
  if (costMicroBig > MAX_SAFE_BIG) {
    throw new RangeError("Computed costMicroUsd exceeds MAX_SAFE_INTEGER");
  }

  return {
    normalizedModel,
    matchedPattern: entry.modelPattern,
    bucketGroup: entry.bucketGroup,
    defaultFiveHourBucketId: defaultFiveHourBucketForGroup(entry.bucketGroup),
    defaultWeeklyBucketId: defaultWeeklyBucketForGroup(entry.bucketGroup),
    pricingStatus,
    totalTokens: Number(totalTokensBig),
    costMicroUsd: Number(costMicroBig),
  };
}

// ============================================================================
// Dynamic Server Price Catalog Persistence (`${PLUGIN_DATA}/price-catalog.json`)
// ============================================================================

export interface PersistedPriceCatalogFile {
  readonly version: number;
  readonly updatedAtMs: number;
  readonly entries: readonly PriceCatalogEntry[];
  readonly etag?: string | null;
  readonly source?: string | null;
}

export interface MergeLivePriceCatalogParams {
  readonly liveItems?: readonly DynamicPriceCatalogItem[];
  readonly liveEntries?: readonly PriceCatalogEntry[];
  readonly manualOverrides?: readonly PriceCatalogEntry[];
  readonly baseCatalog?: readonly PriceCatalogEntry[];
  readonly etag?: string | null;
  readonly source?: string | null;
  readonly version?: number;
  readonly updatedAtMs?: number;
}

export interface MergeLivePriceCatalogResult {
  readonly catalog: PriceCatalogEntry[];
  readonly persisted: PersistedPriceCatalogFile;
  readonly changedCount: number;
}

/**
 * Cleanly merges live ETag-synced pricing catalog updates (`models.dev` / `litellm` / Hub D1)
 * with strict precedence: `manualOverrides` > `liveEntries`/`liveItems` > `baseCatalog` (`DEFAULT_PRICE_CATALOG`).
 */
export function mergeLiveSyncedPriceCatalog(
  params: MergeLivePriceCatalogParams,
): MergeLivePriceCatalogResult {
  const baseCatalog = params.baseCatalog ?? DEFAULT_PRICE_CATALOG;
  const convertedLive = params.liveItems
    ? convertWirePriceCatalogItems(params.liveItems)
    : [];
  const combinedLive = [...convertedLive, ...(params.liveEntries ?? [])];

  const baseByKey = new Map<string, PriceCatalogEntry>();
  for (const entry of baseCatalog) {
    baseByKey.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }

  const mergedByKey = new Map<string, PriceCatalogEntry>(baseByKey);
  let changedCount = 0;

  const applyEntry = (entry: PriceCatalogEntry) => {
    const key = `${entry.modelPattern}@${entry.effectiveFromMs}`;
    const prev = mergedByKey.get(key);
    if (
      !prev ||
      prev.inMicroPer1M !== entry.inMicroPer1M ||
      prev.outMicroPer1M !== entry.outMicroPer1M ||
      prev.cacheReadMicroPer1M !== entry.cacheReadMicroPer1M ||
      prev.cacheWriteMicroPer1M !== entry.cacheWriteMicroPer1M ||
      prev.bucketGroup !== entry.bucketGroup
    ) {
      changedCount += 1;
    }
    mergedByKey.set(key, entry);
  };

  for (const entry of combinedLive) {
    applyEntry(entry);
  }
  for (const override of params.manualOverrides ?? []) {
    applyEntry(override);
  }

  const dynamicEntries = [
    ...combinedLive,
    ...(params.manualOverrides ?? []),
  ];
  const dedupDynamic = new Map<string, PriceCatalogEntry>();
  for (const entry of dynamicEntries) {
    dedupDynamic.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }

  return {
    catalog: [...mergedByKey.values()],
    persisted: {
      version: params.version ?? 1,
      updatedAtMs: params.updatedAtMs ?? Date.now(),
      entries: [...dedupDynamic.values()],
      ...(params.etag !== undefined ? { etag: params.etag } : {}),
      ...(params.source !== undefined ? { source: params.source } : {}),
    },
    changedCount,
  };
}

function normalizeFamilyBucketToGroup(familyBucket: string): ModelBucketGroup {
  const lower = familyBucket.trim().toLowerCase();
  if (lower.includes("argon")) return "argon";
  if (lower.includes("gemini")) return "gemini";
  return "3p";
}

/**
 * Converts server wire `DynamicPriceCatalogItem[]` (USD per 1M tokens) into exact integer micro-USD `PriceCatalogEntry[]`.
 */
export function convertWirePriceCatalogItems(
  items: readonly DynamicPriceCatalogItem[],
): PriceCatalogEntry[] {
  const out: PriceCatalogEntry[] = [];
  for (const item of items) {
    const modelPattern = item.modelPattern.trim().toLowerCase();
    if (!modelPattern) continue;
    const bucketGroup = normalizeFamilyBucketToGroup(item.familyBucket);
    const toMicro = (usd: number) =>
      Math.max(0, Math.round((Number.isFinite(usd) ? usd : 0) * 1_000_000));
    out.push({
      modelPattern,
      effectiveFromMs: item.effectiveFromMs ?? 0,
      bucketGroup,
      isFlagshipFallback: modelPattern.endsWith("fallback"),
      inMicroPer1M: toMicro(item.inputPerM),
      outMicroPer1M: toMicro(item.outputPerM),
      cacheReadMicroPer1M: toMicro(item.cacheReadPerM),
      cacheWriteMicroPer1M: toMicro(item.cacheWritePerM),
    });
  }
  return out;
}

export function mergePriceCatalog(
  dynamicEntries: readonly PriceCatalogEntry[],
  baseCatalog: readonly PriceCatalogEntry[] = DEFAULT_PRICE_CATALOG,
): PriceCatalogEntry[] {
  const byKey = new Map<string, PriceCatalogEntry>();
  for (const entry of baseCatalog) {
    byKey.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }
  for (const entry of dynamicEntries) {
    byKey.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }
  return [...byKey.values()];
}

export function saveDynamicPriceCatalog(
  pluginDataDir: string,
  catalog: PersistedPriceCatalogFile,
): void {
  const filePath = path.join(pluginDataDir, "price-catalog.json");
  atomicWriteFileSync(filePath, JSON.stringify(catalog, null, 2));
}

export function loadDynamicPriceCatalog(
  pluginDataDir: string,
): PersistedPriceCatalogFile | null {
  const filePath = path.join(pluginDataDir, "price-catalog.json");
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(filePath, "utf8"),
    ) as Partial<PersistedPriceCatalogFile>;
    if (
      typeof parsed.version !== "number" ||
      !Array.isArray(parsed.entries)
    ) {
      return null;
    }
    const validEntries = parsed.entries.filter(
      (e): e is PriceCatalogEntry =>
        Boolean(e) &&
        typeof e.modelPattern === "string" &&
        typeof e.inMicroPer1M === "number" &&
        typeof e.outMicroPer1M === "number" &&
        typeof e.cacheReadMicroPer1M === "number" &&
        typeof e.cacheWriteMicroPer1M === "number",
    );
    return {
      version: parsed.version,
      updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : 0,
      entries: validEntries,
      ...(typeof parsed.etag === "string" || parsed.etag === null
        ? { etag: parsed.etag }
        : {}),
      ...(typeof parsed.source === "string" || parsed.source === null
        ? { source: parsed.source }
        : {}),
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Positive Cache Savings, USD/CNY Formatting & Dynamic Context Window Helpers
// ============================================================================

export const DEFAULT_USD_TO_CNY_RATE = 7.25;

export interface CacheSavingsRecordInput {
  readonly model: string | null | undefined;
  readonly cacheReadTokens: number;
  readonly occurredAtMs?: number;
}

/**
 * Estimates USD saved by Prompt Cache hits (`cacheReadTokens * (inputRate - cacheReadRate) / 1e6`).
 * Accepts either a list of per-step/per-model records or a single record.
 */
export function estimateCacheSavingsUsd(
  records: readonly CacheSavingsRecordInput[] | CacheSavingsRecordInput,
  catalog: readonly PriceCatalogEntry[] = DEFAULT_PRICE_CATALOG,
): number {
  const list = Array.isArray(records) ? records : [records];
  let totalSavingsMicroUsd = 0n;
  for (const rec of list) {
    const cr = rec?.cacheReadTokens;
    if (!Number.isFinite(cr) || cr <= 0) continue;
    const { entry } = resolvePriceCatalogEntry(
      rec.model,
      rec.occurredAtMs ?? Date.now(),
      catalog,
    );
    const deltaRate = Math.max(0, entry.inMicroPer1M - entry.cacheReadMicroPer1M);
    if (deltaRate <= 0) continue;
    totalSavingsMicroUsd +=
      (BigInt(Math.trunc(cr)) * BigInt(deltaRate) + HALF_MILLION_BIG) /
      ONE_MILLION_BIG;
  }
  return Number(totalSavingsMicroUsd) / 1_000_000;
}

export interface FormattedUsdAndCny {
  readonly usd: number;
  readonly cny: number;
  readonly cnyRate: number;
  readonly usdText: string;
  readonly cnyText: string;
  readonly combined: string;
}

/**
 * Formats a USD amount alongside its CNY equivalent (default rate `7.25`, configurable).
 */
export function formatUsdAndCny(
  usd: number,
  cnyRate: number = DEFAULT_USD_TO_CNY_RATE,
): FormattedUsdAndCny {
  const safeUsd = Number.isFinite(usd) ? usd : 0;
  const safeRate =
    Number.isFinite(cnyRate) && cnyRate >= 1 && cnyRate <= 20
      ? cnyRate
      : DEFAULT_USD_TO_CNY_RATE;
  const cny = safeUsd * safeRate;
  const fmt = (val: number, sym: string) => {
    const abs = Math.abs(val);
    const sign = val < 0 ? "-" : "";
    const decimals = abs > 0 && abs < 0.01 ? 4 : 2;
    return `${sign}${sym}${abs.toFixed(decimals)}`;
  };
  const usdText = fmt(safeUsd, "$");
  const cnyText = fmt(cny, "¥");
  return {
    usd: safeUsd,
    cny,
    cnyRate: safeRate,
    usdText,
    cnyText,
    combined: `${usdText} (${cnyText})`,
  };
}

export interface EffectiveContextWindowInfo {
  readonly maxTokens: number;
  readonly source: "runtime" | "model_spec" | "default";
  /** Dynamic bloat warning threshold (75% of effective window, capped at 200k for prompt-cache hygiene). */
  readonly bloatThresholdTokens: number;
}

/**
 * Resolves the effective context window size for a model ID (replacing hardcoded `150k`),
 * prioritizing runtime-observed window from LS/protobuf when valid.
 */
export function resolveEffectiveContextWindow(
  modelId: string | null | undefined,
  runtimeObservedMaxTokens?: number | null,
): EffectiveContextWindowInfo {
  if (
    typeof runtimeObservedMaxTokens === "number" &&
    Number.isFinite(runtimeObservedMaxTokens) &&
    runtimeObservedMaxTokens >= 1_024
  ) {
    const maxTokens = Math.trunc(runtimeObservedMaxTokens);
    return {
      maxTokens,
      source: "runtime",
      bloatThresholdTokens: Math.min(200_000, Math.round(maxTokens * 0.75)),
    };
  }
  const clean = (modelId ?? "")
    .trim()
    .split("::")
    .at(-1)!
    .split("/")
    .at(-1)!
    .toLowerCase();

  let maxTokens = 200_000;
  let source: "model_spec" | "default" = "default";
  if (/^(?:gpt-6|gpt-5\.4|gpt-4\.1|gemini)(?=$|[-_.:])/.test(clean) || clean.includes("gemini")) {
    maxTokens = 1_000_000;
    source = "model_spec";
  } else if (/^gpt-5(?=$|[-_.:])/.test(clean)) {
    maxTokens = 400_000;
    source = "model_spec";
  } else if (/^(?:o3|o4|claude|glm-5|qwen3|kimi)(?=$|[-_.:])/.test(clean) || clean.includes("claude")) {
    maxTokens = 200_000;
    source = "model_spec";
  } else if (/^(?:gpt-4o|deepseek|glm|qwen\d*|minimax)(?=$|[-_.:])/.test(clean)) {
    maxTokens = 128_000;
    source = "model_spec";
  }

  return {
    maxTokens,
    source,
    bloatThresholdTokens: Math.min(200_000, Math.round(maxTokens * 0.75)),
  };
}
