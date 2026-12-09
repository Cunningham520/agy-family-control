const textDecoder = new TextDecoder("utf-8", { fatal: true });
const textEncoder = new TextEncoder();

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
    if (/^[A-Za-z0-9][A-Za-z0-9._:/-]{1,120}$/.test(str)) {
      return str;
    }
    return null;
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
  readonly thinkingTokens: number | null;
}

/**
 * Decodes Antigravity `gen_metadata.data` (`CortexStepGeneratorMetadata`) binary Protobuf blob (`audit/01` §1.2 & `audit/02` §1.3):
 * - Extracts `modelName` from nested `field 1 -> field 21 (tiered model_id)` or `field 1 -> field 19 (base model)`
 * - Extracts token usage (`inputTokens`, `outputTokens`, `cacheReadTokens`, and standalone `thinkingTokens`) from
 *   nested usage submessages (`field 1` / `field 2` / `field 3`) without retaining any prompt/response strings!
 */
export function decodeGenMetadataBlob(blob: Uint8Array): DecodedGenMetadata {
  const empty: DecodedGenMetadata = {
    modelName: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    thinkingTokens: null,
  };
  if (!blob || blob.byteLength === 0) {
    return empty;
  }

  const topFields = scanProtoFields(blob);
  if (!topFields) {
    return empty;
  }

  let tieredModel: string | null = null;
  let baseModel: string | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let cacheReadTokens: number | null = null;
  let thinkingTokens: number | null = null;

  for (const tf of topFields) {
    if (tf.tag === 1 && tf.bytesValue) {
      const subFields = scanProtoFields(tf.bytesValue);
      if (subFields) {
        for (const sf of subFields) {
          if (sf.tag === 21 && sf.bytesValue) {
            tieredModel = tryDecodeModelString(sf.bytesValue) ?? tieredModel;
          } else if (sf.tag === 19 && sf.bytesValue) {
            baseModel = tryDecodeModelString(sf.bytesValue) ?? baseModel;
          } else if (sf.tag === 1 && sf.varintValue !== undefined) {
            inputTokens = toSafeNonNegativeInt(sf.varintValue) ?? inputTokens;
          } else if (sf.tag === 2 && sf.varintValue !== undefined) {
            outputTokens = toSafeNonNegativeInt(sf.varintValue) ?? outputTokens;
          } else if (sf.tag === 5 && sf.varintValue !== undefined) {
            thinkingTokens =
              toSafeNonNegativeInt(sf.varintValue) ?? thinkingTokens;
          } else if (sf.tag === 6 && sf.varintValue !== undefined) {
            cacheReadTokens =
              toSafeNonNegativeInt(sf.varintValue) ?? cacheReadTokens;
          } else if (sf.wireType === 2 && sf.bytesValue) {
            // Check nested token usage submessage (e.g. tag 3 / tag 4 usage stats)
            const usageSub = scanProtoFields(sf.bytesValue);
            if (usageSub && usageSub.every((u) => u.wireType === 0)) {
              for (const uf of usageSub) {
                if (uf.tag === 1) {
                  inputTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? inputTokens;
                } else if (uf.tag === 2) {
                  outputTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? outputTokens;
                } else if (uf.tag === 4 || uf.tag === 5) {
                  thinkingTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? thinkingTokens;
                } else if (uf.tag === 3 || uf.tag === 6) {
                  cacheReadTokens =
                    toSafeNonNegativeInt(uf.varintValue) ?? cacheReadTokens;
                }
              }
            }
          }
        }
      }
    } else if (tf.tag === 5 && tf.varintValue !== undefined) {
      thinkingTokens = toSafeNonNegativeInt(tf.varintValue) ?? thinkingTokens;
    }
  }

  return {
    modelName: tieredModel ?? baseModel,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    thinkingTokens,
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
  baseModel?: string;
  tieredModel?: string;
  inputTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  cacheReadTokens?: number;
}): Uint8Array {
  const innerParts: Uint8Array[] = [];
  if (input.inputTokens !== undefined) {
    innerParts.push(encodeVarintField(1, input.inputTokens));
  }
  if (input.outputTokens !== undefined) {
    innerParts.push(encodeVarintField(2, input.outputTokens));
  }
  if (input.thinkingTokens !== undefined) {
    innerParts.push(encodeVarintField(5, input.thinkingTokens));
  }
  if (input.cacheReadTokens !== undefined) {
    innerParts.push(encodeVarintField(6, input.cacheReadTokens));
  }
  if (input.baseModel) {
    innerParts.push(
      encodeLengthDelimitedField(19, textEncoder.encode(input.baseModel)),
    );
  }
  if (input.tieredModel) {
    innerParts.push(
      encodeLengthDelimitedField(21, textEncoder.encode(input.tieredModel)),
    );
  }
  return encodeLengthDelimitedField(1, concatUint8Arrays(innerParts));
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
