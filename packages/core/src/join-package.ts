import { z } from "zod";
import {
  formatBucketTitle,
  formatDualResetTime,
  isFlowBucket,
} from "./bucket-labels.ts";
import { approvedLanOrigin } from "./lan-http.ts";
import { isLoopbackHost } from "./outbound-auditor.ts";
import { classifyQuotaAlertTier } from "./quota-engine.ts";
import {
  assertZeroForbiddenOutboundData,
  type QuotaStateSnapshot,
  type UiLocale,
  UuidV4Schema,
} from "./schemas.ts";

export const JOIN_PACKAGE_PREFIX = "agy-join://v1/";

const ENROLLMENT_PASTE_URI_RE = /agy-join:\/\/v1\/[A-Za-z0-9_-]+/;
const PASSKEY_LABEL_PREFIX_RE =
  /^(?:family\s*passkey|passkey|password|家庭口令|口令)\s*[:：=]\s*/i;
const DEVICE_LABEL_LINE_RE =
  /^(?:device\s*(?:label|name)|label|设备(?:名称|备注|名)?)\s*[:：=]\s*(.+)$/i;
const MIN_PASTE_PASSKEY_LENGTH = 12;
const MAX_PASTE_PASSKEY_LENGTH = 256;
const MAX_PASTE_DEVICE_LABEL_LENGTH = 64;

export interface ParsedEnrollmentPasteInput {
  readonly joinPackage: string;
  readonly familyPasskey: string | null;
  readonly deviceLabel: string | null;
}

function unwrapMatchingQuotes(val: string): string {
  const trimmed = val.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith("`") && trimmed.endsWith("`")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractPasteDeviceLabel(rawLine: string): string | null {
  const trimmed = rawLine.trim();
  if (!trimmed || ENROLLMENT_PASTE_URI_RE.test(trimmed)) return null;
  const match = DEVICE_LABEL_LINE_RE.exec(trimmed);
  if (!match || !match[1]) return null;
  const cleaned = unwrapMatchingQuotes(match[1]).slice(0, MAX_PASTE_DEVICE_LABEL_LENGTH).trim();
  return cleaned.length > 0 ? cleaned : null;
}

function normalizePastePasskeyCandidate(rawCandidate: string): string | null {
  let candidate = rawCandidate.trim();
  if (!candidate) return null;
  // Ignore lines that are just another join URI or a labeled device name
  if (ENROLLMENT_PASTE_URI_RE.test(candidate)) return null;
  if (DEVICE_LABEL_LINE_RE.test(candidate)) return null;
  // Strip optional common label prefixes (e.g. "Family Passkey: ..." or "家庭口令：...")
  const stripped = candidate.replace(PASSKEY_LABEL_PREFIX_RE, "").trim();
  if (stripped.length >= MIN_PASTE_PASSKEY_LENGTH) {
    candidate = stripped;
  }
  // Unwrap matching quotes or backticks if present
  if (candidate.length >= MIN_PASTE_PASSKEY_LENGTH + 2) {
    candidate = unwrapMatchingQuotes(candidate);
  }
  if (
    candidate.length < MIN_PASTE_PASSKEY_LENGTH ||
    candidate.length > MAX_PASTE_PASSKEY_LENGTH
  ) {
    return null;
  }
  return candidate;
}

/**
 * Formats a clipboard-ready 1-step pairing bundle while keeping `agy-join://v1/...`
 * strictly secret-free:
 *   Line 1: `agy-join://v1/<b64>`
 *   Line 2 (optional): `<familyPasskey>`
 *   Line 3 (optional): `label: <deviceLabel>`
 */
export function formatEnrollmentPasteBundle(
  joinUri: string,
  familyPasskey?: string | null,
  deviceLabel?: string | null,
): string {
  const lines: string[] = [];
  const uri = String(joinUri ?? "").trim();
  if (uri) lines.push(uri);
  const pk = String(familyPasskey ?? "").trim();
  if (pk) lines.push(pk);
  const cleanLabel = String(deviceLabel ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, MAX_PASTE_DEVICE_LABEL_LENGTH);
  if (cleanLabel) lines.push(`label: ${cleanLabel}`);
  return lines.join("\n");
}

/**
 * Parses a single clipboard paste block containing an `agy-join://v1/<b64>` join URI,
 * an optional out-of-band Family Passkey (`>= 12` chars) on a second line or separated
 * by whitespace on the same line, and an optional labeled device name (`label: <name>`).
 *
 * Strictly NEVER alters `encodeJoinPackage` / `decodeJoinPackage` — the URI itself
 * never embeds the passkey.
 */
export function parseEnrollmentPasteInput(raw: string): ParsedEnrollmentPasteInput {
  if (typeof raw !== "string" || !raw.trim()) {
    return { joinPackage: "", familyPasskey: null, deviceLabel: null };
  }
  const normalized = raw.replace(/\r\n?/g, "\n");
  const uriMatch = ENROLLMENT_PASTE_URI_RE.exec(normalized);
  if (!uriMatch) {
    return { joinPackage: "", familyPasskey: null, deviceLabel: null };
  }
  const joinPackage = uriMatch[0];
  const lines = normalized.split("\n");
  const uriLineIdx = lines.findIndex((line) => line.includes(joinPackage));

  // Extract optional labeled device name first so 12+ char labels are never mistaken for passkeys
  let deviceLabel: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (i === uriLineIdx) continue;
    const lbl = extractPasteDeviceLabel(lines[i]!);
    if (lbl) {
      deviceLabel = lbl;
      break;
    }
  }

  // 1. Check whitespace-separated trailing token on the same line after joinPackage
  if (uriLineIdx >= 0) {
    const uriLine = lines[uriLineIdx]!;
    const afterUri = uriLine.slice(uriLine.indexOf(joinPackage) + joinPackage.length);
    if (/^\s+\S/.test(afterUri)) {
      const sameLinePasskey = normalizePastePasskeyCandidate(afterUri);
      if (sameLinePasskey) {
        return { joinPackage, familyPasskey: sameLinePasskey, deviceLabel };
      }
    }
  }

  // 2. Check subsequent non-empty lines first (canonical 2/3-line clipboard bundle)
  for (let i = uriLineIdx + 1; i < lines.length; i++) {
    const cand = normalizePastePasskeyCandidate(lines[i]!);
    if (cand) {
      return { joinPackage, familyPasskey: cand, deviceLabel };
    }
  }

  // 3. Fallback: check preceding non-empty lines (if user pasted passkey above URI)
  for (let i = 0; i < uriLineIdx; i++) {
    const cand = normalizePastePasskeyCandidate(lines[i]!);
    if (cand) {
      return { joinPackage, familyPasskey: cand, deviceLabel };
    }
  }

  return { joinPackage, familyPasskey: null, deviceLabel };
}

const JoinPackagePayloadSchema = z
  .object({
    v: z.literal(1),
    endpointUrl: z.string().url().max(256),
    familyId: UuidV4Schema,
    enrollmentCode: z
      .string()
      .min(6)
      .max(64)
      .regex(/^[A-Za-z0-9._-]+$/, "Enrollment code must be URL-safe ASCII"),
    dashboardUrl: z.string().url().max(256).optional(),
  })
  .strict();

export interface JoinPackageInput {
  readonly endpointUrl: string;
  readonly familyId: string;
  readonly enrollmentCode: string;
  readonly dashboardUrl?: string | null;
}

export interface DecodedJoinPackage {
  readonly version: 1;
  readonly endpointUrl: string;
  readonly familyId: string;
  readonly enrollmentCode: string;
  readonly dashboardUrl?: string;
}

function validateSafeJoinUrl(
  rawUrl: string,
  fieldName: string,
  allowLocalhostHttp: boolean,
): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid ${fieldName} in join package`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${fieldName} must not embed credentials`);
  }
  const isHttps = parsed.protocol === "https:";
  const isAllowedLocalHttp =
    allowLocalhostHttp &&
    parsed.protocol === "http:" &&
    isLoopbackHost(parsed.hostname);
  if (!isHttps && !isAllowedLocalHttp) {
    throw new Error(`${fieldName} must use https://`);
  }
  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Encodes an enrollment join package URI (`agy-join://v1/<base64url>`).
 * Strictly NEVER embeds `familyPasskey` or `ownerMasterKey` — passkey stays out-of-band!
 */
export function encodeJoinPackage(
  input: JoinPackageInput,
  opts?: { allowLocalhostHttp?: boolean },
): string {
  const allowLocalhostHttp = opts?.allowLocalhostHttp === true;
  const endpointUrl = validateSafeJoinUrl(
    input.endpointUrl,
    "endpointUrl",
    allowLocalhostHttp,
  );
  const dashboardUrl =
    typeof input.dashboardUrl === "string" && input.dashboardUrl.trim().length > 0
      ? validateSafeJoinUrl(input.dashboardUrl, "dashboardUrl", allowLocalhostHttp)
      : undefined;

  const payload = JoinPackagePayloadSchema.parse({
    v: 1,
    endpointUrl,
    familyId: input.familyId.trim(),
    enrollmentCode: input.enrollmentCode.trim(),
    ...(dashboardUrl ? { dashboardUrl } : {}),
  });

  // Extra defense-in-depth against accidental secret injection
  assertZeroForbiddenOutboundData(payload, "joinPackage");

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${JOIN_PACKAGE_PREFIX}${encoded}`;
}

/**
 * Decodes and validates an `agy-join://v1/...` join package URI.
 */
export function decodeJoinPackage(
  uri: string,
  opts?: { allowLocalhostHttp?: boolean; lanHttpDataDir?: string },
): DecodedJoinPackage {
  const trimmed = typeof uri === "string" ? uri.trim() : "";
  if (!trimmed.startsWith(JOIN_PACKAGE_PREFIX)) {
    throw new Error("Join package must start with agy-join://v1/");
  }
  const b64 = trimmed.slice(JOIN_PACKAGE_PREFIX.length);
  if (!b64 || !/^[A-Za-z0-9_-]+$/.test(b64) || b64.length > 2048) {
    throw new Error("Malformed join package payload encoding");
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
  } catch {
    throw new Error("Malformed join package JSON");
  }

  const parsed = JoinPackagePayloadSchema.parse(rawJson);
  if (opts?.lanHttpDataDir && approvedLanOrigin(opts.lanHttpDataDir, parsed.familyId, parsed.endpointUrl)) {
    const { endpointUrl, dashboardUrl, ...fields } = parsed;
    if (dashboardUrl !== undefined && dashboardUrl !== endpointUrl) throw new Error("LAN dashboard origin mismatch");
    // These two exact, locally pinned URL fields are routing metadata, never sent as payload.
    assertZeroForbiddenOutboundData(fields, "joinPackage");
    return { version: 1, endpointUrl, dashboardUrl, familyId: fields.familyId, enrollmentCode: fields.enrollmentCode };
  }
  const allowLocalhostHttp = opts?.allowLocalhostHttp === true;
  const endpointUrl = validateSafeJoinUrl(
    parsed.endpointUrl,
    "endpointUrl",
    allowLocalhostHttp,
  );
  const dashboardUrl = parsed.dashboardUrl
    ? validateSafeJoinUrl(parsed.dashboardUrl, "dashboardUrl", allowLocalhostHttp)
    : undefined;

  assertZeroForbiddenOutboundData(parsed, "joinPackage");

  return {
    version: 1,
    endpointUrl,
    familyId: parsed.familyId,
    enrollmentCode: parsed.enrollmentCode,
    ...(dashboardUrl ? { dashboardUrl } : {}),
  };
}

/**
 * Formats a Zero-PII copyable status card suitable for WeChat / QQ / Telegram / Discord group chat.
 * Contains ONLY bucket remaining %, alert tier, dual reset times, bottleneck bucket, and concurrency readiness —
 * strictly ZERO emails, ZERO nicknames, ZERO device/family/conversation IDs, ZERO URLs, ZERO paths!
 */
export function formatZeroPiiStatusCard(
  snapshot: QuotaStateSnapshot,
  opts?: {
    locale?: UiLocale;
    nowMs?: number;
    timeZone?: string;
  },
): string {
  const locale: UiLocale = opts?.locale ?? snapshot.locale ?? "zh-CN";
  const isEn = locale === "en";
  const nowMs = opts?.nowMs ?? snapshot.quotaUpdatedAtMs ?? snapshot.updatedAtMs ?? Date.now();
  const visibleBuckets = snapshot.buckets.filter((b) => !isFlowBucket(b.bucketId));

  const lines: string[] = [];
  lines.push(
    isEn
      ? "[Antigravity Family Quota Status]"
      : "【Antigravity 家庭共享配额速报】",
  );

  if (visibleBuckets.length === 0) {
    lines.push(
      isEn
        ? "• Quota buckets: No active bucket telemetry yet"
        : "• 配额池：暂无可用配额采样",
    );
  } else {
    for (const bucket of visibleBuckets) {
      const remainPct = Math.max(0, Math.min(100, Math.round(bucket.remainingPpm / 10_000)));
      const tier = classifyQuotaAlertTier({
        officialRemainingPpm: bucket.remainingPpm,
        hardLocked: bucket.remainingPpm === 0,
      });
      const tierLabel = isEn ? tier.labelEn : tier.labelZh;
      const bucketLabel = formatBucketTitle(bucket.bucketId, locale, "short");
      const resetDisplay = formatDualResetTime(
        bucket.resetAtMs,
        nowMs,
        locale,
        opts?.timeZone,
      );
      lines.push(
        isEn
          ? `• ${bucketLabel}: ${remainPct}% left [${tierLabel}] · ${resetDisplay.combined}`
          : `• ${bucketLabel}：剩余 ${remainPct}% [${tierLabel}] · ${resetDisplay.combined}`,
      );
    }
  }

  // Binding bottleneck bucket
  if (snapshot.bindingBucketId) {
    const bottleneckName = formatBucketTitle(snapshot.bindingBucketId, locale, "short");
    lines.push(
      isEn
        ? `• Current bottleneck: ${bottleneckName}`
        : `• 当前瓶颈池：${bottleneckName}`,
    );
  }

  // Gemini fallback hint
  if (snapshot.geminiFallbackHint?.recommended) {
    lines.push(
      isEn
        ? `• Tip: ${snapshot.geminiFallbackHint.reasonEn}`
        : `• 建议：${snapshot.geminiFallbackHint.reasonZh}`,
    );
  }

  // Concurrency / heavy task readiness (counts only, zero member names/IDs)
  const activePeerHeavy = (snapshot.peerActiveLeases ?? []).filter(
    (lease) =>
      !lease.isOwnOtherDevice &&
      lease.expiresAtMs > nowMs &&
      (lease.workloadKind === "heavy_swarm" || lease.workloadKind === "heavy_goal"),
  ).length;
  const queuedSlots = (snapshot.slotQueue ?? []).filter(
    (slot) => slot.reservedUntilMs > nowMs && slot.status !== "released",
  ).length;

  const readinessText =
    activePeerHeavy === 0
      ? isEn
        ? "Clear for heavy tasks (0 active heavy peer tasks)"
        : "空闲可跑重任务（当前 0 个同组重任务）"
      : isEn
        ? `Busy (${activePeerHeavy} active heavy peer task(s); stagger recommended)`
        : `并发繁忙（当前 ${activePeerHeavy} 个同组重任务运行中，建议错峰）`;

  lines.push(
    isEn
      ? `• Concurrency: ${readinessText}${queuedSlots > 0 ? ` · ${queuedSlots} queued` : ""}`
      : `• 并发状态：${readinessText}${queuedSlots > 0 ? ` · ${queuedSlots} 个错峰预约` : ""}`,
  );

  if (snapshot.promptCreditsUnexpectedDrop) {
    lines.push(
      isEn
        ? "• Alert: Unexpected Prompt Credits drop detected — Zero-Credit-Burn lock active."
        : "• 警报：检测到 Prompt Credits 异常扣减，已触发零点锁定保护。",
    );
  }

  return lines.join("\n");
}
