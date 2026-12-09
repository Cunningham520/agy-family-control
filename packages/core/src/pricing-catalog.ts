import type { PricingStatus } from "./schemas.ts";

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
    inMicroPer1M: 2_500_000,
    outMicroPer1M: 15_000_000,
    cacheReadMicroPer1M: 625_000,
    cacheWriteMicroPer1M: 3_125_000,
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

  // ---- Argon Experimental / Frontier Pool ----
  {
    modelPattern: "argon",
    effectiveFromMs: 0,
    bucketGroup: "argon",
    isFlagshipFallback: true,
    inMicroPer1M: 5_000_000,
    outMicroPer1M: 25_000_000,
    cacheReadMicroPer1M: 1_250_000,
    cacheWriteMicroPer1M: 6_250_000,
  },

  // ---- Third-Party Frontier Pool (Claude & GPT) ----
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
    inMicroPer1M: 15_000_000,
    outMicroPer1M: 75_000_000,
    cacheReadMicroPer1M: 1_500_000,
    cacheWriteMicroPer1M: 18_750_000,
  },
  {
    modelPattern: "claude-opus-4-6",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 15_000_000,
    outMicroPer1M: 75_000_000,
    cacheReadMicroPer1M: 1_500_000,
    cacheWriteMicroPer1M: 18_750_000,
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
  /(?:-(?:high|medium|low|thinking|tiered|preview|experimental|latest|exp|\d{8}))+$/i;

/**
 * Strips tier/date suffixes (e.g. `claude-sonnet-4-6-thinking-high` -> `claude-sonnet-4-6`)
 * while preserving base version numbers (`audit/01` §1.2 `pricing.ts`).
 */
export function normalizeModelIdentifier(rawModel: string | null | undefined): string {
  const cleaned = (rawModel ?? "").trim().toLowerCase();
  if (!cleaned || cleaned === "unknown" || cleaned === "auto") {
    return "unknown";
  }
  const stripped = cleaned.replace(TIER_SUFFIX_RE, "");
  return stripped || cleaned;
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
    // 1. Exact match
    const exactMatches = eligible
      .filter(
        (c) =>
          (!c.isFlagshipFallback || c.modelPattern === normalizedModel) &&
          (c.modelPattern === normalizedModel || c.modelPattern === rawLower),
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
    pricingStatus,
    totalTokens: Number(totalTokensBig),
    costMicroUsd: Number(costMicroBig),
  };
}
