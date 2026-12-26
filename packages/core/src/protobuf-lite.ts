import type { LsSchemaHealth } from "./schemas.ts";

const textDecoder = new TextDecoder("utf-8", { fatal: true });
const textEncoder = new TextEncoder();

// Verified Antigravity `ChatModelMetadata.usage` wire tags (`B-11` / `D-10` / LS v2.39.0)
// Includes additive v2.39.0 tags [1, 7, 8, 11, 12] alongside core billing tags [2, 3, 5, 6, 9, 10, 13].
const KNOWN_USAGE_WIRE_TAGS = new Set([1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

class LsSchemaHealthTracker {
  private unknownTagCount = 0;
  private readonly unknownTagSet = new Set<number>();
  private fallbackStreak = 0;
  private totalFallbacks = 0;
  private totalDecoded = 0;
  private lastUpdatedAtMs = 0;

  public recordDecoded(unknownTags: readonly number[], nowMs = Date.now()): void {
    this.totalDecoded += 1;
    this.fallbackStreak = 0;
    this.lastUpdatedAtMs = nowMs;
    for (const tag of unknownTags) {
      this.unknownTagCount += 1;
      if (this.unknownTagSet.size < 16) {
        this.unknownTagSet.add(tag);
      }
    }
  }

  public recordFallback(nowMs = Date.now()): void {
    this.fallbackStreak += 1;
    this.totalFallbacks += 1;
    this.lastUpdatedAtMs = nowMs;
  }

  public snapshot(): LsSchemaHealth {
    // Protobuf is forward-compatible with additive unknown wire tags:
    // drive `drift_detected` / `degraded` strictly from actual decode failures
    // (`fallbackStreak` or high fallback ratio), NEVER additive unknown tags when `fallbackStreak === 0`!
    const totalAttempts = this.totalDecoded + this.totalFallbacks;
    const fallbackRatio =
      totalAttempts >= 10 ? this.totalFallbacks / totalAttempts : 0;
    const status: LsSchemaHealth["status"] =
      this.fallbackStreak >= 5 || (totalAttempts >= 10 && fallbackRatio >= 0.5)
        ? "drift_detected"
        : this.fallbackStreak >= 2 || (totalAttempts >= 10 && fallbackRatio >= 0.2)
          ? "degraded"
          : "ok";
    return {
      status,
      unknownTagCount: this.unknownTagCount,
      unknownTagsSample: [...this.unknownTagSet].sort((a, b) => a - b),
      fallbackStreak: this.fallbackStreak,
      totalDecoded: this.totalDecoded,
      lastUpdatedAtMs: this.lastUpdatedAtMs,
    };
  }

  public reset(): void {
    this.unknownTagCount = 0;
    this.unknownTagSet.clear();
    this.fallbackStreak = 0;
    this.totalFallbacks = 0;
    this.totalDecoded = 0;
    this.lastUpdatedAtMs = 0;
  }
}

const globalLsSchemaHealthTracker = new LsSchemaHealthTracker();

export function getGlobalLsSchemaHealth(): LsSchemaHealth {
  return globalLsSchemaHealthTracker.snapshot();
}

export function resetGlobalLsSchemaHealth(): void {
  globalLsSchemaHealthTracker.reset();
}

export function recordLsSchemaFallback(nowMs: number = Date.now()): LsSchemaHealth {
  globalLsSchemaHealthTracker.recordFallback(nowMs);
  return globalLsSchemaHealthTracker.snapshot();
}

export interface ProtoField {
  readonly tag: number;
  readonly wireType: number;
  readonly varintValue?: bigint;
  readonly bytesValue?: Uint8Array;
}

/**
 * Reads an unsigned base-128 Varint (up to 64 bits / 10 bytes) safely without throwing on truncated buffers.
 */
export function readProtoVarint(
  buf: Uint8Array,
  offset: number,
): { value: bigint; nextOffset: number } | null {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    const pos = offset + i;
    if (pos >= buf.byteLength) {
      return null;
    }
    const byte = buf[pos]!;
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result, nextOffset: pos + 1 };
    }
    shift += 7n;
  }
  return null;
}

/**
 * Zero-dependency shallow Protobuf wire-type scanner (`wireType` 0=Varint, 1=64-bit, 2=Length-delimited, 5=32-bit).
 * Returns `null` if the buffer is not valid protobuf wire data.
 */
export function scanProtoFields(
  buf: Uint8Array,
  maxFields = 256,
): ProtoField[] | null {
  const fields: ProtoField[] = [];
  let offset = 0;

  while (offset < buf.byteLength && fields.length < maxFields) {
    const keyRes = readProtoVarint(buf, offset);
    if (!keyRes || keyRes.value === 0n) {
      return null;
    }
    const tag = Number(keyRes.value >> 3n);
    const wireType = Number(keyRes.value & 0x07n);
    if (tag <= 0 || tag > 536_870_911) {
      return null;
    }
    offset = keyRes.nextOffset;

    if (wireType === 0) {
      const valRes = readProtoVarint(buf, offset);
      if (!valRes) {
        return null;
      }
      fields.push({ tag, wireType, varintValue: valRes.value });
      offset = valRes.nextOffset;
    } else if (wireType === 1) {
      if (offset + 8 > buf.byteLength) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + 8),
      });
      offset += 8;
    } else if (wireType === 2) {
      const lenRes = readProtoVarint(buf, offset);
      if (!lenRes || lenRes.value < 0n) {
        return null;
      }
      const byteLen = Number(lenRes.value);
      offset = lenRes.nextOffset;
      if (
        !Number.isSafeInteger(byteLen) ||
        offset + byteLen > buf.byteLength
      ) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + byteLen),
      });
      offset += byteLen;
    } else if (wireType === 5) {
      if (offset + 4 > buf.byteLength) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + 4),
      });
      offset += 4;
    } else {
      return null;
    }
  }

  return fields;
}

function tryDecodeModelString(bytes: Uint8Array | undefined): string | null {
  if (!bytes || bytes.byteLength < 2 || bytes.byteLength > 128) {
    return null;
  }
  try {
    const str = textDecoder.decode(bytes).trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/ ()-]{1,120}$/.test(str)) {
      return null;
    }
    let parenDepth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      if (ch === 0x28) {
        parenDepth++;
      } else if (ch === 0x29) {
        parenDepth--;
        if (parenDepth < 0) return null;
      }
    }
    if (parenDepth !== 0) {
      return null;
    }
    return str;
  } catch {
    return null;
  }
}

function toSafeNonNegativeInt(val: bigint | undefined): number | null {
  if (val === undefined || val < 0n || val > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(val);
}

export interface DecodedGenMetadata {
  readonly modelName: string | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly cacheReadTokens: number | null;
  readonly apiProvider: number | null;
  readonly thinkingTokens: number | null;
  readonly responseTokens: number | null;
  readonly serviceTier: string | null;
  readonly unknownUsageTags: readonly number[];
}

/**
 * Decodes Antigravity `gen_metadata.data` (`CortexStepGeneratorMetadata`) binary Protobuf blob (`B-11` verified mapping):
 * - `field 1 (chat_model)`:
 *   - `tag 3` = `modelEnum` (fallback when string model IDs absent)
 *   - `tag 19` = `baseModel`, `tag 21` = `tieredModel`
 *   - `tag 4 (usage)`:
 *     - `tag 2` = `inputTokens`
 *     - `tag 3` = `outputTokens`
 *     - `tag 5` = `cacheReadTokens` (NEVER mapped to `thinkingTokens`!)
 *     - `tag 6` = `apiProvider`
 *     - `tag 9` = `thinkingTokens`
 *     - `tag 10` = `responseTokens`
 *     - `tag 13` = `serviceTier` (UTF-8 string — does NOT abort decoding!)
 */
export function decodeGenMetadataBlob(blob: Uint8Array): DecodedGenMetadata {
  const empty: DecodedGenMetadata = {
    modelName: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    apiProvider: null,
    thinkingTokens: null,
    responseTokens: null,
    serviceTier: null,
    unknownUsageTags: [],
  };
  if (!blob || blob.byteLength === 0) {
    globalLsSchemaHealthTracker.recordFallback();
    return empty;
  }

  const topFields = scanProtoFields(blob, 512);
  if (!topFields) {
    globalLsSchemaHealthTracker.recordFallback();
    return empty;
  }

  let tieredModel: string | null = null;
  let baseModel: string | null = null;
  let modelEnum = 0;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let cacheReadTokens: number | null = null;
  let apiProvider: number | null = null;
  let thinkingTokens: number | null = null;
  let responseTokens: number | null = null;
  let serviceTier: string | null = null;
  const unknownUsageTags: number[] = [];

  for (const tf of topFields) {
    if (tf.tag === 1 && tf.bytesValue) {
      const subFields = scanProtoFields(tf.bytesValue, 512);
      if (subFields) {
        for (const sf of subFields) {
          if (sf.tag === 3 && sf.varintValue !== undefined) {
            modelEnum = toSafeNonNegativeInt(sf.varintValue) ?? modelEnum;
          } else if (sf.tag === 21 && sf.bytesValue) {
            tieredModel = tryDecodeModelString(sf.bytesValue) ?? tieredModel;
          } else if (sf.tag === 19 && sf.bytesValue) {
            baseModel = tryDecodeModelString(sf.bytesValue) ?? baseModel;
          } else if (sf.tag === 4 && sf.wireType === 2 && sf.bytesValue) {
            const usageSub = scanProtoFields(sf.bytesValue, 64);
            if (usageSub) {
              for (const uf of usageSub) {
                if (uf.tag === 2 && uf.varintValue !== undefined) {
                  inputTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? inputTokens;
                } else if (uf.tag === 3 && uf.varintValue !== undefined) {
                  outputTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? outputTokens;
                } else if (uf.tag === 5 && uf.varintValue !== undefined) {
                  cacheReadTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? cacheReadTokens;
                } else if (uf.tag === 6 && uf.varintValue !== undefined) {
                  apiProvider =
                    toSafeNonNegativeInt(uf.varintValue) ?? apiProvider;
                } else if (uf.tag === 9 && uf.varintValue !== undefined) {
                  thinkingTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? thinkingTokens;
                } else if (uf.tag === 10 && uf.varintValue !== undefined) {
                  responseTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? responseTokens;
                } else if (uf.tag === 13 && uf.wireType === 2 && uf.bytesValue) {
                  const decodedTier = decodeProtoUtf8Safe(uf.bytesValue);
                  if (decodedTier) {
                    serviceTier = decodedTier;
                  }
                } else if (!KNOWN_USAGE_WIRE_TAGS.has(uf.tag)) {
                  unknownUsageTags.push(uf.tag);
                }
              }
            }
          }
        }
      }
    }
  }

  const resolvedModel =
    tieredModel ?? baseModel ?? KNOWN_AGY_MODEL_ENUMS.get(modelEnum) ?? null;

  if (
    resolvedModel === null &&
    inputTokens === null &&
    outputTokens === null &&
    cacheReadTokens === null &&
    thinkingTokens === null
  ) {
    globalLsSchemaHealthTracker.recordFallback();
  } else {
    globalLsSchemaHealthTracker.recordDecoded(unknownUsageTags);
  }

  return {
    modelName: resolvedModel,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    apiProvider,
    thinkingTokens,
    responseTokens,
    serviceTier,
    unknownUsageTags,
  };
}

// ============================================================================
// Full Local-Only Generation Metrics Decoder (Context Window & Speed/TTFT)
// STRICTLY FOR LOCAL COMPOSER HUD DISPLAY — NEVER UPLOADED TO CLOUD!
// ============================================================================

export const KNOWN_AGY_MODEL_ENUMS: ReadonlyMap<number, string> = new Map([
  [342, "GPT-OSS 120B (Medium)"],
  [1016, "Gemini 3.1 Pro (High)"],
  [1018, "Gemini 3 Flash"],
  [1019, "Gemini 3.5 Flash Lite"],
  [1021, "Gemini 3.1 Flash Image"],
  [1026, "Claude Opus 4.6 (Thinking)"],
  [1028, "Gemini 3.5 Flash Lite"],
  [1035, "Claude Sonnet 4.6 (Thinking)"],
  [1037, "Claude Opus 4.5"],
  [1050, "Gemini 3.1 Flash Lite"],
  [1071, "Gemini 3.6 Flash (High)"],
  [1132, "Gemini 3.5 Flash (High)"],
  [1198, "Gemini 3.5 Flash Lite"],
  [1298, "Gemini 3.7 Flash"],
  [1318, "Gemini 3.8 Flash (High)"],
  [1319, "Gemini 3.8 Flash (Medium)"],
  [1320, "Gemini 3.8 Flash"],
  [1322, "Gemini 3.8 Flash"],
  [1400, "Claude Opus 5.5"],
  [1401, "Claude Opus 5.5 (Medium)"],
  [1402, "Claude Opus 5.5 (High)"],
  [1403, "Claude Sonnet 5.5"],
  [1404, "Claude Sonnet 5.5"],
  [1405, "Claude Sonnet 5.5"],
  [1417, "Gemini 4 Argon (High)"],
  [1418, "Gemini 4 Argon (Medium)"],
  [1419, "Gemini 4 Argon (Low)"],
  [1427, "Gemini 4 Carbon (High)"],
  [1437, "Gemini 4 Carbon (Medium)"],
  [1438, "Gemini 4 Carbon"],
  [1525, "Gemini 4 Hydrogen (High)"],
  [1526, "Gemini 4 Hydrogen (Medium)"],
  [1527, "Gemini 4 Hydrogen (Low)"],
  [1528, "Gemini 4 Hydrogen (XHigh)"],
  [1530, "Gemini 4 Hydrogen (High)"],
  [1531, "Gemini 4 Hydrogen (XHigh)"],
  [1532, "Gemini 4 Neon (High)"],
  [1533, "Gemini 4 Neon (Medium)"],
  [1534, "Gemini 4 Neon"],
  [1535, "Gemini 4 Neon (XHigh)"],
  [1537, "Orchestrator (Neon)"],
  [1556, "Gemini Helium (High)"],
  [1557, "Gemini Helium (Medium)"],
  [1578, "Gemini 4 Hydrogen"],
  [1667, "Orchestrator (Carbon)"],
  [1668, "Orchestrator (Argon)"],
  [1669, "Gemini 4 Hydrogen (Orchestrator)"],
  [1681, "Gemini 4 Argon"],
]);

export function resolveAgyModelEnum(enumId: number): string | null {
  if (!Number.isInteger(enumId)) {
    return null;
  }
  return KNOWN_AGY_MODEL_ENUMS.get(enumId) ?? null;
}

export interface DecodedDirectStepUsage {
  readonly timestampMs: number | null;
  readonly modelName: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly thinkingTokens: number;
  readonly responseTokens: number;
}

function decodeProtoTimestampMs(bytes: Uint8Array | undefined): number | null {
  if (!bytes || bytes.byteLength === 0) return null;
  const f = scanProtoFields(bytes, 8);
  if (!f) return null;
  let seconds: number | null = null;
  let nanos = 0;
  for (const field of f) {
    if (field.tag === 1 && field.varintValue !== undefined) {
      const s = Number(BigInt.asIntN(64, field.varintValue));
      if (Number.isFinite(s) && s > 0) seconds = s;
    } else if (field.tag === 2 && field.varintValue !== undefined) {
      const n = Number(BigInt.asIntN(64, field.varintValue));
      if (Number.isFinite(n) && n >= 0) nanos = n;
    }
  }
  return seconds !== null ? Math.round(seconds * 1000 + nanos / 1e6) : null;
}

/** Tool execution starts after dispatch, not at the planner's creation timestamp. */
export function decodeToolExecutionMs(blob: Uint8Array): number | null {
  const fields = scanProtoFields(blob);
  const start = decodeProtoTimestampMs(fields?.find(f => f.tag === 32)?.bytesValue);
  const finish = decodeProtoTimestampMs(fields?.find(f => f.tag === 8)?.bytesValue);
  if (start === null || finish === null || !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(finish) || finish < start) return null;
  return finish - start;
}

/**
 * Decodes the exact millisecond step creation timestamp (`steps.metadata` `tag 1` ONLY).
 * Used to restore sub-second precision when `transcript_full.jsonl` truncates `created_at` to whole seconds.
 */
export function decodeStepCreatedTimestampMs(
  blob: Uint8Array,
): number | null {
  if (!blob || blob.byteLength === 0) return null;
  const topFields = scanProtoFields(blob, 256);
  if (!topFields) return null;
  const ts1 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 1 && f.wireType === 2)?.bytesValue,
  );
  if (ts1 !== null && Number.isSafeInteger(ts1) && ts1 > 0) return ts1;
  return null;
}

/**
 * Decodes ONLY the strict finalized step completion timestamp (`steps.metadata` `tag 8` ONLY).
 * NEVER falls back to `tag 7` (`updated_at`) or `tag 1` (`created_at`), preventing later UI/compaction
 * metadata touches from shifting a step's account attribution across an `identity_gaps` boundary.
 */
export function decodeStepStrictCompletionTimestampMs(
  blob: Uint8Array,
): number | null {
  if (!blob || blob.byteLength === 0) return null;
  const topFields = scanProtoFields(blob, 256);
  if (!topFields) return null;
  const ts8 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 8 && f.wireType === 2)?.bytesValue,
  );
  if (ts8 !== null && Number.isSafeInteger(ts8) && ts8 > 0) return ts8;
  return null;
}

/**
 * Decodes the finalized step completion timestamp (`steps.metadata` `tag 8` preferred, `tag 7` fallback)
 * without falling back to `tag 1` (`created_at`), for half-open quota window boundary attribution.
 */
export function decodeStepCompletionTimestampMs(
  blob: Uint8Array,
): number | null {
  if (!blob || blob.byteLength === 0) return null;
  const topFields = scanProtoFields(blob, 256);
  if (!topFields) return null;
  const ts8 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 8 && f.wireType === 2)?.bytesValue,
  );
  if (ts8 !== null && Number.isSafeInteger(ts8) && ts8 > 0) return ts8;
  const ts7 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 7 && f.wireType === 2)?.bytesValue,
  );
  if (ts7 !== null && Number.isSafeInteger(ts7) && ts7 > 0) return ts7;
  return null;
}

/**
 * Decodes direct numeric usage embedded in `steps (step_type = 15 | 23)` `metadata` blobs
 * (field 9 -> `LLMUsage`: tag 1 modelEnum, tag 2 input, tag 3 output, tag 5 cacheRead,
 * tag 9 thinking, tag 10 response; timestamp from field 8 / 7 / 1).
 */
export function decodeStepDirectUsageMetadata(
  blob: Uint8Array,
): DecodedDirectStepUsage | null {
  if (!blob || blob.byteLength === 0) return null;
  const topFields = scanProtoFields(blob, 256);
  if (!topFields) return null;

  const usageBytes = topFields.find((f) => f.tag === 9 && f.wireType === 2 && f.bytesValue)?.bytesValue;
  if (!usageBytes) return null;
  const usageFields = scanProtoFields(usageBytes, 64);
  if (!usageFields) return null;

  let modelEnum = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let thinkingTokens = 0;
  let responseTokens = 0;

  for (const uf of usageFields) {
    if (uf.tag === 1 && uf.varintValue !== undefined) {
      modelEnum = toSafeNonNegativeInt(uf.varintValue) ?? modelEnum;
    } else if (uf.tag === 2 && uf.varintValue !== undefined) {
      inputTokens = toSafeNonNegativeInt(uf.varintValue) ?? inputTokens;
    } else if (uf.tag === 3 && uf.varintValue !== undefined) {
      outputTokens = toSafeNonNegativeInt(uf.varintValue) ?? outputTokens;
    } else if (uf.tag === 5 && uf.varintValue !== undefined) {
      cacheReadTokens = toSafeNonNegativeInt(uf.varintValue) ?? cacheReadTokens;
    } else if (uf.tag === 9 && uf.varintValue !== undefined) {
      thinkingTokens = toSafeNonNegativeInt(uf.varintValue) ?? thinkingTokens;
    } else if (uf.tag === 10 && uf.varintValue !== undefined) {
      responseTokens = toSafeNonNegativeInt(uf.varintValue) ?? responseTokens;
    }
  }

  if (inputTokens + outputTokens + cacheReadTokens === 0) {
    return null;
  }

  const ts8 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 8 && f.wireType === 2)?.bytesValue,
  );
  const ts7 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 7 && f.wireType === 2)?.bytesValue,
  );
  const ts1 = decodeProtoTimestampMs(
    topFields.find((f) => f.tag === 1 && f.wireType === 2)?.bytesValue,
  );

  return {
    timestampMs: ts8 ?? ts7 ?? ts1 ?? null,
    modelName: KNOWN_AGY_MODEL_ENUMS.get(modelEnum) ?? null,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    thinkingTokens,
    responseTokens,
  };
}

export interface LocalContextCategoryMetric {
  readonly label: string;
  readonly tokens: number;
  readonly children: ReadonlyArray<{ readonly label: string; readonly tokens: number }>;
}

export interface FullLocalGenerationMetrics {
  readonly modelName: string;
  readonly responseModel: string;
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly outputTokens: number;
  readonly thinkingTokens: number;
  readonly responseTokens: number;
  readonly ttftMs: number | null;
  readonly streamingMs: number | null;
  readonly context: {
    readonly usedTokens: number;
    readonly maxTokens: number;
    readonly categories: readonly LocalContextCategoryMetric[];
  } | null;
}

function decodeProtoUtf8Safe(bytes: Uint8Array | undefined): string {
  if (!bytes || bytes.byteLength === 0) return "";
  try {
    return textDecoder.decode(bytes).trim();
  } catch {
    return "";
  }
}

function decodeProtoDurationMs(bytes: Uint8Array | undefined): number | null {
  if (!bytes || bytes.byteLength === 0) return null;
  const f = scanProtoFields(bytes, 8);
  if (!f) return null;
  let seconds = 0;
  let nanos = 0;
  for (const field of f) {
    if (field.tag === 1 && field.varintValue !== undefined) {
      seconds = Number(BigInt.asIntN(64, field.varintValue));
    } else if (field.tag === 2 && field.varintValue !== undefined) {
      nanos = Number(BigInt.asIntN(64, field.varintValue));
    }
  }
  const ms = seconds * 1000 + nanos / 1e6;
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
}

/**
 * Decodes detailed local-only metrics (context categories, TTFT, streaming duration, tokens)
 * from `conversations/<id>.db` `gen_metadata.data` for the local Composer HUD.
 * NEVER transmitted to the cloud!
 */
export function decodeFullGenerationMetrics(
  blob: Uint8Array,
): FullLocalGenerationMetrics | null {
  if (!blob || blob.byteLength === 0) return null;
  const topFields = scanProtoFields(blob, 512);
  if (!topFields) return null;

  const chatField = topFields.find((f) => f.tag === 1 && f.bytesValue);
  if (!chatField?.bytesValue) return null;
  const chatFields = scanProtoFields(chatField.bytesValue, 512);
  if (!chatFields) return null;

  let modelEnum = 0;
  let tieredModel = "";
  let responseModel = "";
  let ttftMs: number | null = null;
  let streamingMs: number | null = null;
  let usageBytes: Uint8Array | undefined;
  let startBytes: Uint8Array | undefined;

  for (const cf of chatFields) {
    if (cf.tag === 3 && cf.varintValue !== undefined) {
      modelEnum = toSafeNonNegativeInt(cf.varintValue) ?? 0;
    } else if (cf.tag === 4 && cf.bytesValue) {
      usageBytes = cf.bytesValue;
    } else if (cf.tag === 9 && cf.bytesValue) {
      startBytes = cf.bytesValue;
    } else if (cf.tag === 11 && cf.bytesValue) {
      ttftMs = decodeProtoDurationMs(cf.bytesValue);
    } else if (cf.tag === 12 && cf.bytesValue) {
      streamingMs = decodeProtoDurationMs(cf.bytesValue);
    } else if (cf.tag === 19 && cf.bytesValue) {
      responseModel = decodeProtoUtf8Safe(cf.bytesValue);
    } else if (cf.tag === 21 && cf.bytesValue) {
      tieredModel = decodeProtoUtf8Safe(cf.bytesValue);
    }
  }

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let thinkingTokens = 0;
  let responseTokens = 0;

  if (usageBytes) {
    const usageFields = scanProtoFields(usageBytes, 64);
    if (usageFields) {
      const unknownTags: number[] = [];
      for (const uf of usageFields) {
        if (uf.tag === 2 && uf.varintValue !== undefined) {
          inputTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 3 && uf.varintValue !== undefined) {
          outputTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 5 && uf.varintValue !== undefined) {
          cacheReadTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 9 && uf.varintValue !== undefined) {
          thinkingTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 10 && uf.varintValue !== undefined) {
          responseTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (!KNOWN_USAGE_WIRE_TAGS.has(uf.tag)) {
          unknownTags.push(uf.tag);
        }
      }
      globalLsSchemaHealthTracker.recordDecoded(unknownTags);
    }
  }

  let context: FullLocalGenerationMetrics["context"] = null;
  if (startBytes) {
    const startFields = scanProtoFields(startBytes, 128);
    const ctxBytes = startFields?.find((f) => f.tag === 10 && f.bytesValue)?.bytesValue;
    if (ctxBytes) {
      const ctxFields = scanProtoFields(ctxBytes, 128);
      if (ctxFields) {
        let usedTokens = 0;
        let maxTokens = 0;
        let breakdownBytes: Uint8Array | undefined;
        for (const f of ctxFields) {
          if (f.tag === 1 && f.varintValue !== undefined) {
            usedTokens = toSafeNonNegativeInt(f.varintValue) ?? 0;
          } else if (f.tag === 3 && f.bytesValue) {
            breakdownBytes = f.bytesValue;
          } else if (f.tag === 4 && f.varintValue !== undefined) {
            maxTokens = toSafeNonNegativeInt(f.varintValue) ?? 0;
          }
        }
        if (maxTokens > 0) {
          const categories: LocalContextCategoryMetric[] = [];
          if (breakdownBytes) {
            const bdFields = scanProtoFields(breakdownBytes, 128);
            for (const bf of bdFields ?? []) {
              if (bf.tag !== 1 || !bf.bytesValue) continue;
              const grpFields = scanProtoFields(bf.bytesValue, 128);
              if (!grpFields) continue;
              let label = "";
              let tokens = 0;
              const children: Array<{ label: string; tokens: number }> = [];
              for (const gf of grpFields) {
                if (gf.tag === 1 && gf.bytesValue) {
                  label = decodeProtoUtf8Safe(gf.bytesValue);
                } else if (gf.tag === 4 && gf.varintValue !== undefined) {
                  tokens = toSafeNonNegativeInt(gf.varintValue) ?? 0;
                } else if (gf.tag === 5 && gf.bytesValue) {
                  const cf = scanProtoFields(gf.bytesValue, 32);
                  if (cf) {
                    const cLabel = decodeProtoUtf8Safe(
                      cf.find((x) => x.tag === 1 && x.bytesValue)?.bytesValue,
                    );
                    const cTok =
                      toSafeNonNegativeInt(
                        cf.find((x) => x.tag === 3 && x.varintValue !== undefined)
                          ?.varintValue,
                      ) ?? 0;
                    if (cLabel || cTok > 0) {
                      children.push({ label: cLabel, tokens: cTok });
                    }
                  }
                }
              }
              if (label || tokens > 0) {
                categories.push({ label, tokens, children });
              }
            }
          }
          context = { usedTokens, maxTokens, categories };
        }
      }
    }
  }

  const modelName =
    tieredModel ||
    responseModel ||
    KNOWN_AGY_MODEL_ENUMS.get(modelEnum) ||
    "unknown";

  return {
    modelName,
    responseModel: responseModel || modelName,
    inputTokens,
    cacheReadTokens,
    outputTokens,
    thinkingTokens,
    responseTokens,
    ttftMs,
    streamingMs,
    context,
  };
}

/**
 * Extracts `gen_metadata` row index from `steps (step_type = 15)` `metadata` blob (`field 20 -> field 3`, `audit/01` §1.2).
 */
export function decodeStepGenMetadataIndex(blob: Uint8Array): number | null {
  const topFields = scanProtoFields(blob);
  if (!topFields) {
    return null;
  }
  for (const tf of topFields) {
    if (tf.tag === 20 && tf.bytesValue) {
      const sub = scanProtoFields(tf.bytesValue);
      if (sub) {
        for (const sf of sub) {
          if (sf.tag === 3 && sf.varintValue !== undefined) {
            return toSafeNonNegativeInt(sf.varintValue);
          }
        }
      }
    }
  }
  return null;
}

/**
 * Extracts hidden background compaction tokens from `steps (step_type = 23, CHECKPOINT)` `metadata` blob
 * (`field 9` or `field 28 -> field 2`, `audit/02` §1.3 `database.mjs`).
 */
export function decodeCompactionCheckpointTokens(blob: Uint8Array): number {
  if (!blob || blob.byteLength === 0) {
    return 0;
  }
  const topFields = scanProtoFields(blob);
  if (!topFields) {
    return 0;
  }
  let tokens = 0;
  for (const tf of topFields) {
    if (tf.tag === 9 && tf.varintValue !== undefined) {
      tokens = Math.max(tokens, toSafeNonNegativeInt(tf.varintValue) ?? 0);
    } else if (tf.tag === 28 && tf.bytesValue) {
      const sub = scanProtoFields(tf.bytesValue);
      if (sub) {
        for (const sf of sub) {
          if (sf.tag === 2 && sf.varintValue !== undefined) {
            tokens = Math.max(tokens, toSafeNonNegativeInt(sf.varintValue) ?? 0);
          }
        }
      }
    }
  }
  return tokens;
}

// ============================================================================
// Minimal Wire Encoder Helpers (used for deterministic binary Protobuf tests)
// ============================================================================

function encodeVarintBytes(value: number | bigint): number[] {
  let v = typeof value === "bigint" ? value : BigInt(value);
  if (v < 0n) {
    throw new RangeError("Negative varint not supported in minimal encoder");
  }
  const out: number[] = [];
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}

function encodeLengthDelimitedField(tag: number, payload: Uint8Array): Uint8Array {
  const header = encodeVarintBytes((BigInt(tag) << 3n) | 2n);
  const len = encodeVarintBytes(payload.byteLength);
  const out = new Uint8Array(header.length + len.length + payload.byteLength);
  out.set(header, 0);
  out.set(len, header.length);
  out.set(payload, header.length + len.length);
  return out;
}

function encodeVarintField(tag: number, value: number): Uint8Array {
  const header = encodeVarintBytes((BigInt(tag) << 3n) | 0n);
  const body = encodeVarintBytes(value);
  return new Uint8Array([...header, ...body]);
}

function concatUint8Arrays(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

export function encodeGenMetadataBlob(input: {
  modelEnum?: number;
  baseModel?: string;
  tieredModel?: string;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  apiProvider?: number;
  thinkingTokens?: number;
  responseTokens?: number;
  serviceTier?: string;
  unknownUsageTags?: ReadonlyArray<{ tag: number; value: number }>;
}): Uint8Array {
  const usageParts: Uint8Array[] = [];
  if (input.inputTokens !== undefined) {
    usageParts.push(encodeVarintField(2, input.inputTokens));
  }
  if (input.outputTokens !== undefined) {
    usageParts.push(encodeVarintField(3, input.outputTokens));
  }
  if (input.cacheReadTokens !== undefined) {
    usageParts.push(encodeVarintField(5, input.cacheReadTokens));
  }
  if (input.apiProvider !== undefined) {
    usageParts.push(encodeVarintField(6, input.apiProvider));
  }
  if (input.thinkingTokens !== undefined) {
    usageParts.push(encodeVarintField(9, input.thinkingTokens));
  }
  if (input.responseTokens !== undefined) {
    usageParts.push(encodeVarintField(10, input.responseTokens));
  }
  if (input.serviceTier !== undefined && input.serviceTier.length > 0) {
    usageParts.push(
      encodeLengthDelimitedField(13, textEncoder.encode(input.serviceTier)),
    );
  }
  for (const extra of input.unknownUsageTags ?? []) {
    usageParts.push(encodeVarintField(extra.tag, extra.value));
  }

  const chatParts: Uint8Array[] = [];
  if (input.modelEnum !== undefined && input.modelEnum > 0) {
    chatParts.push(encodeVarintField(3, input.modelEnum));
  }
  if (usageParts.length > 0) {
    chatParts.push(encodeLengthDelimitedField(4, concatUint8Arrays(usageParts)));
  }
  if (input.baseModel) {
    chatParts.push(
      encodeLengthDelimitedField(19, textEncoder.encode(input.baseModel)),
    );
  }
  if (input.tieredModel) {
    chatParts.push(
      encodeLengthDelimitedField(21, textEncoder.encode(input.tieredModel)),
    );
  }
  return encodeLengthDelimitedField(1, concatUint8Arrays(chatParts));
}

export function encodeStepDirectUsageMetadataBlob(input: {
  modelEnum?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  thinkingTokens?: number;
  timestampMs?: number;
}): Uint8Array {
  const usageParts: Uint8Array[] = [];
  if (input.modelEnum !== undefined && input.modelEnum > 0) {
    usageParts.push(encodeVarintField(1, input.modelEnum));
  }
  if (input.inputTokens !== undefined) {
    usageParts.push(encodeVarintField(2, input.inputTokens));
  }
  if (input.outputTokens !== undefined) {
    usageParts.push(encodeVarintField(3, input.outputTokens));
  }
  if (input.cacheReadTokens !== undefined) {
    usageParts.push(encodeVarintField(5, input.cacheReadTokens));
  }
  if (input.thinkingTokens !== undefined) {
    usageParts.push(encodeVarintField(10, input.thinkingTokens));
  }

  const topParts: Uint8Array[] = [];
  if (input.timestampMs !== undefined && input.timestampMs > 0) {
    const secs = Math.floor(input.timestampMs / 1000);
    const nanos = Math.round((input.timestampMs % 1000) * 1e6);
    const tsPayload = concatUint8Arrays([
      encodeVarintField(1, secs),
      ...(nanos > 0 ? [encodeVarintField(2, nanos)] : []),
    ]);
    topParts.push(encodeLengthDelimitedField(8, tsPayload));
  }
  topParts.push(encodeLengthDelimitedField(9, concatUint8Arrays(usageParts)));
  return concatUint8Arrays(topParts);
}

export function encodeStepGenIndexMetadataBlob(genIdx: number): Uint8Array {
  const inner = encodeVarintField(3, genIdx);
  return encodeLengthDelimitedField(20, inner);
}

export function encodeCompactionCheckpointBlob(compactionTokens: number): Uint8Array {
  const nested = encodeVarintField(2, compactionTokens);
  return concatUint8Arrays([
    encodeVarintField(9, compactionTokens),
    encodeLengthDelimitedField(28, nested),
  ]);
}
