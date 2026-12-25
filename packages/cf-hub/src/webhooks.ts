/**
 * Zero-PII Multi-Platform Notification Webhooks (`generic`, `telegram`, `feishu`,
 * `dingtalk`, `wecom`, `discord`) with hardened SSRF validation, 8 KiB bounded
 * response inspection, JSON error-code verification, 5s timeout, and secret masking.
 */

import {
  type WebhookChannelType,
  type ZeroPiiWebhookEvent,
  hmacSha256Hex,
} from "./types.ts";

export const MAX_WEBHOOK_RESPONSE_BYTES = 8 * 1024;
export const WEBHOOK_FETCH_TIMEOUT_MS = 5_000;

function isPrivateOrReservedIpv4Octets(
  a: number,
  b: number,
  c: number,
  d: number,
): boolean {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved (224.0.0.0+)
  return false;
}

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const nums: [number, number, number, number] = [
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    Number(m[4]),
  ];
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function parseIpv6Groups(rawHost: string): number[] | null {
  const s = rawHost.toLowerCase();
  if (!s.includes(":")) return null;
  const zoneIdx = s.indexOf("%");
  const clean = zoneIdx >= 0 ? s.slice(0, zoneIdx) : s;
  const parts = clean.split("::");
  if (parts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Octets(tok);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        out.push(Number.parseInt(tok, 16));
      }
    }
    return out;
  };

  const left = parseSide(parts[0]!);
  if (!left) return null;
  if (parts.length === 1) {
    return left.length === 8 ? left : null;
  }
  const right = parseSide(parts[1]!);
  if (!right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6Literal(bare: string): boolean {
  const lower = bare.toLowerCase();
  const groups = parseIpv6Groups(lower);
  if (!groups || groups.length !== 8) {
    // Reject unparseable IPv6 literals fail-closed
    return true;
  }
  // ::, ::1, deprecated IPv4-compatible ::/96
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    return true;
  }
  // IPv4-mapped ::ffff:0:0/96
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    return true;
  }
  // IPv4-translated ::ffff:0:0:0/96
  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0xffff &&
    groups[5] === 0
  ) {
    return true;
  }
  // NAT64 well-known 64:ff9b::/96 & local-use 64:ff9b:1::/48
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    (groups[2] === 0 || groups[2] === 1)
  ) {
    return true;
  }
  // 6to4 2002::/16 (can embed private IPv4 targets!)
  if (groups[0] === 0x2002) {
    return true;
  }
  // Teredo 2001:0::/32 & Documentation 2001:db8::/32
  if (groups[0] === 0x2001 && (groups[1] === 0x0000 || groups[1] === 0x0db8)) {
    return true;
  }
  // Discard-only 100::/64
  if (
    groups[0] === 0x0100 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0
  ) {
    return true;
  }
  // Unique Local fc00::/7
  if ((groups[0]! & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((groups[0]! & 0xffc0) === 0xfe80) return true;
  // Site-local fec0::/10
  if ((groups[0]! & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((groups[0]! & 0xff00) === 0xff00) return true;
  return false;
}

export function validateWebhookTargetUrl(
  rawUrl: string,
  opts?: { blockedHosts?: Array<string | undefined | null> },
): { ok: true; normalizedUrl: string } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "invalid_webhook_url" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "webhook_https_required" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "webhook_credentials_in_url_forbidden" };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, error: "webhook_ssrf_blocked" };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host) {
    return { ok: false, error: "invalid_webhook_host" };
  }

  // Block self-targeting DASHBOARD_HOST / AGENT_API_HOST to prevent amplification loops
  if (opts?.blockedHosts && opts.blockedHosts.length > 0) {
    const bareHost = host.replace(/^\[|\]$/g, "");
    for (const bh of opts.blockedHosts) {
      const cleanBlocked = (bh ?? "")
        .trim()
        .toLowerCase()
        .replace(/:\d+$/, "")
        .replace(/\.+$/, "");
      if (cleanBlocked && (bareHost === cleanBlocked || bareHost.endsWith(`.${cleanBlocked}`))) {
        return { ok: false, error: "webhook_ssrf_blocked" };
      }
    }
  }

  // IPv6 literal wrapped in [...] by URL parser
  if (host.startsWith("[") || host.includes(":")) {
    const bare = host.replace(/^\[|\]$/g, "");
    if (isBlockedIpv6Literal(bare)) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    return { ok: true, normalizedUrl: parsed.toString() };
  }

  // Reject localhost and internal/local suffixes
  if (
    host === "localhost" ||
    host === "metadata" ||
    host === "metadata.goog" ||
    host === "metadata.google.internal" ||
    host === "instance-data" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".lan")
  ) {
    return { ok: false, error: "webhook_ssrf_blocked" };
  }

  // Reject single-label hostnames (no dot) or obfuscated integer/hex IP literals
  if (!host.includes(".")) {
    return { ok: false, error: "webhook_ssrf_blocked" };
  }

  // Check dotted numeric / hex / octal IPv4 forms
  if (/^(?:\d+|0x[0-9a-f]+)(?:\.(?:\d+|0x[0-9a-f]+))*$/i.test(host)) {
    const parts = host.split(".");
    if (parts.length !== 4) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    if (
      parts.some(
        (p) => /^0x/i.test(p) || (p.length > 1 && p.startsWith("0")),
      )
    ) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
    const nums = parts.map((p) => Number(p));
    if (isPrivateOrReservedIpv4Octets(nums[0]!, nums[1]!, nums[2]!, nums[3]!)) {
      return { ok: false, error: "webhook_ssrf_blocked" };
    }
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}

/**
 * Masks embedded bot/webhook tokens in URLs returned by `listFamilyWebhooks()` (`P1-9`):
 * - Telegram: `https://api.telegram.org/bot<TOKEN>/sendMessage` -> `https://api.telegram.org/bot***<last4>/sendMessage`
 * - Discord: `/api/webhooks/<id>/<token>` -> `/api/webhooks/<id>/***<last4>`
 * - DingTalk / WeCom / Feishu query secrets (`access_token=`, `key=`) & Feishu `/hook/<token>`
 */
export function maskWebhookTargetUrl(
  channelType: WebhookChannelType,
  rawUrl: string,
): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    if (channelType === "telegram" || /\/bot[^/]+\//i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(
        /(\/bot)([^/]+)(\/|$)/i,
        (_m, prefix: string, tok: string, suffix: string) => {
          const tail = tok.length > 4 ? tok.slice(-4) : "";
          return `${prefix}***${tail}${suffix}`;
        },
      );
    }
    if (channelType === "discord" && /\/api\/webhooks\/\d+\/[^/]+/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(
        /(\/api\/webhooks\/\d+\/)([^/]+)/i,
        (_m, prefix: string, tok: string) => {
          const tail = tok.length > 4 ? tok.slice(-4) : "";
          return `${prefix}***${tail}`;
        },
      );
    }
    if (channelType === "feishu" && /\/hook\/[^/]+/i.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(
        /(\/hook\/)([^/]+)/i,
        (_m, prefix: string, tok: string) => {
          const tail = tok.length > 4 ? tok.slice(-4) : "";
          return `${prefix}***${tail}`;
        },
      );
    }
    for (const secretParam of ["access_token", "key", "token", "sign"]) {
      const val = parsed.searchParams.get(secretParam);
      if (val && val.length > 0) {
        const tail = val.length > 4 ? val.slice(-4) : "";
        parsed.searchParams.set(secretParam, `***${tail}`);
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.replace(/(\/bot)([^/]+)/i, "$1***");
  }
}

export async function readBoundedResponseText(
  resp: Response,
  maxBytes = MAX_WEBHOOK_RESPONSE_BYTES,
): Promise<string> {
  if (!resp) return "";
  if (resp.body && typeof resp.body.getReader === "function") {
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        const remaining = maxBytes - total;
        if (value.byteLength > remaining) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
          await reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
        total += value.byteLength;
      }
    } finally {
      reader.releaseLock?.();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(merged);
  }
  if (typeof resp.text === "function") {
    const txt = await resp.text();
    return txt.slice(0, maxBytes);
  }
  return "";
}

/**
 * Inspects webhook HTTP status + bounded JSON response body error codes
 * (`errcode !== 0`, `code !== 0`, `StatusCode !== 0`, `ok === false`) so platforms
 * returning HTTP 200 with logical errors are accurately detected as failed deliveries.
 */
export async function verifyWebhookResponseSuccess(
  channelType: WebhookChannelType,
  resp: Response,
): Promise<{ delivered: boolean; statusCode: number; errorDetail?: string }> {
  const statusCode = resp.status;
  if (statusCode >= 300 && statusCode < 400) {
    return { delivered: false, statusCode, errorDetail: "redirect_rejected" };
  }
  let rawText = "";
  try {
    rawText = await readBoundedResponseText(resp, MAX_WEBHOOK_RESPONSE_BYTES);
  } catch {
    rawText = "";
  }
  let parsed: Record<string, unknown> | null = null;
  if (rawText && rawText.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(rawText);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        parsed = obj as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    return {
      delivered: false,
      statusCode,
      errorDetail: `http_${statusCode}`,
    };
  }

  if (parsed) {
    if (channelType === "telegram" && parsed.ok === false) {
      return {
        delivered: false,
        statusCode,
        errorDetail: `telegram_error_${String(parsed.error_code ?? "rejected")}`,
      };
    }
    if (channelType === "feishu") {
      const code = parsed.code ?? parsed.StatusCode;
      if (code !== undefined && Number(code) !== 0) {
        return {
          delivered: false,
          statusCode,
          errorDetail: `feishu_error_${String(code)}`,
        };
      }
    }
    if (channelType === "dingtalk" || channelType === "wecom") {
      if (parsed.errcode !== undefined && Number(parsed.errcode) !== 0) {
        return {
          delivered: false,
          statusCode,
          errorDetail: `${channelType}_error_${String(parsed.errcode)}`,
        };
      }
    }
    // Generic JSON APIs that explicitly return `{ ok: false }` or non-zero `errcode`/`code`
    if (channelType === "generic") {
      if (parsed.ok === false) {
        return { delivered: false, statusCode, errorDetail: "generic_ok_false" };
      }
      if (parsed.errcode !== undefined && Number(parsed.errcode) !== 0) {
        return {
          delivered: false,
          statusCode,
          errorDetail: `generic_errcode_${String(parsed.errcode)}`,
        };
      }
    }
  }

  return { delivered: true, statusCode };
}

function escapeTelegramMarkdownV2(input: string): string {
  return input.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

function summarizeZeroPiiEventLines(
  event: ZeroPiiWebhookEvent,
  dashboardUrl: string,
): { title: string; lines: string[] } {
  const bucketText = event.bucketId ? `Pool: ${event.bucketId}` : "";
  const resetIso =
    event.resetAtMs && event.resetAtMs > 0
      ? new Date(event.resetAtMs).toISOString().replace(/\.\d{3}Z$/, "Z")
      : null;

  switch (event.eventType) {
    case "grant_created":
      return {
        title: "Quota Override Vote Requested",
        lines: [
          bucketText,
          typeof event.extraPct === "number"
            ? `Requested Extra: +${event.extraPct}%`
            : "",
          typeof event.requiredApprovals === "number"
            ? `Approvals Needed: ${event.approveCount ?? 1}/${event.requiredApprovals}`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "grant_decided":
      return {
        title: `Quota Override ${(event.grantStatus ?? "decided").toUpperCase()}`,
        lines: [
          bucketText,
          typeof event.extraPct === "number" ? `Extra: +${event.extraPct}%` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "pool_threshold":
      return {
        title: "Shared Quota Threshold Alert",
        lines: [
          bucketText,
          typeof event.remainingPct === "number"
            ? `Official Remaining: ${event.remainingPct}%`
            : "",
          resetIso ? `Next Reset (UTC): ${resetIso}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "reconciliation_alert":
      return {
        title: "Pool Reconciliation Drift Alert",
        lines: [
          bucketText,
          typeof event.unattributedGapPct === "number"
            ? `Unattributed Gap: ${event.unattributedGapPct}%`
            : "",
          typeof event.ghostDropPct === "number" && event.ghostDropPct > 0
            ? `Shadow Drop: ${event.ghostDropPct}%`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "quota_reset":
      return {
        title: "Quota Pool Refreshed",
        lines: [
          bucketText,
          typeof event.remainingPct === "number"
            ? `Remaining Now: ${event.remainingPct}%`
            : "",
          resetIso ? `Window Until (UTC): ${resetIso}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "prompt_credits_drop":
      return {
        title: "AI Credits Unexpected Decrease",
        lines: [
          "Paid AI Prompt Credits decreased unexpectedly; hard-lock check recommended.",
          `Console: ${dashboardUrl}`,
        ],
      };
    case "slot_queue_ready":
      return {
        title: "Shared Slot Queue Ready",
        lines: [
          bucketText,
          typeof event.queueDepth === "number"
            ? `Active Queue Depth: ${event.queueDepth}`
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "renewal_reminder":
      return {
        title: "Family Plan Renewal Reminder",
        lines: [
          typeof event.daysRemaining === "number"
            ? `Upcoming Cycle In: ${event.daysRemaining} day(s)`
            : "Upcoming family subscription renewal window.",
          `Console: ${dashboardUrl}`,
        ],
      };
    case "policy_violation":
      return {
        title: "Fair Policy Violation Alert",
        lines: [
          event.actorRole ? `Actor Role: ${event.actorRole}` : "",
          event.violationKind ? `Violation: ${event.violationKind}` : "",
          bucketText,
          event.detailCode ? `Code: ${event.detailCode}` : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    case "integrity_alert": {
      const isNonceOnly =
        event.detailCode === "attest_nonce_mismatch" ||
        event.detailCode === "nonce_missing" ||
        event.detailCode === "nonce_wrong";
      return {
        title: isNonceOnly
          ? event.severity === "critical"
            ? "Repeated Sync Nonce Verification Failure"
            : "Sync Nonce Verification Warning"
          : "Plugin Integrity / Anti-Tamper Alert",
        lines: [
          event.actorRole ? `Actor Role: ${event.actorRole}` : "",
          event.violationKind ? `Signal: ${event.violationKind}` : "",
          event.detailCode ? `Code: ${event.detailCode}` : "",
          isNonceOnly
            ? "Note: Sync attestation nonce mismatch (plugin files verified intact unless hash mismatch is also reported)."
            : "",
          `Console: ${dashboardUrl}`,
        ].filter(Boolean),
      };
    }
    case "test_ping":
    default:
      return {
        title: "AGY Family Control Webhook Test",
        lines: [
          "Zero-PII notification channel verified.",
          `Console: ${dashboardUrl}`,
        ],
      };
  }
}

export async function formatZeroPiiWebhookPayload(
  channelType: WebhookChannelType,
  event: ZeroPiiWebhookEvent,
  opts: { secretToken?: string | null; dashboardHost: string },
): Promise<{
  contentType: string;
  body: string;
  headers: Record<string, string>;
}> {
  const cleanHost = (opts.dashboardHost || "agy.example.com").trim().toLowerCase();
  const dashboardUrl = `https://${cleanHost}/`;
  const occurredAtIso = new Date(event.occurredAtMs).toISOString();
  const familyIdShort = event.familyId.slice(0, 8);
  const { title, lines } = summarizeZeroPiiEventLines(event, dashboardUrl);
  const plainTextBlock = `[${event.severity.toUpperCase()}] ${title}\n${lines.join("\n")}\nFamily: ${familyIdShort}\nTime: ${occurredAtIso}`;

  if (channelType === "telegram") {
    const mdLines = [
      `*${escapeTelegramMarkdownV2(title)}*`,
      ...lines.map((l) => escapeTelegramMarkdownV2(l)),
      escapeTelegramMarkdownV2(`Time: ${occurredAtIso}`),
    ];
    const tgPayload: Record<string, unknown> = {
      text: mdLines.join("\n"),
      parse_mode: "MarkdownV2",
      disable_web_page_preview: true,
    };
    const secretTrim = opts.secretToken?.trim() ?? "";
    if (/^-?\d{5,20}$/.test(secretTrim)) {
      tgPayload.chat_id = secretTrim;
    }
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(tgPayload),
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
    };
  }

  if (channelType === "feishu") {
    const payload: Record<string, unknown> = {
      msg_type: "text",
      content: { text: plainTextBlock },
    };
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json; charset=utf-8" },
    };
  }

  if (channelType === "dingtalk" || channelType === "wecom") {
    const payload: Record<string, unknown> = {
      msgtype: "text",
      text: { content: plainTextBlock },
    };
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json; charset=utf-8" },
    };
  }

  if (channelType === "discord") {
    const payload: Record<string, unknown> = {
      content: `**[${event.severity.toUpperCase()}] ${title}**\n${lines.join("\n")}\nTime: ${occurredAtIso}`,
    };
    return {
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json; charset=utf-8" },
    };
  }

  // Generic zero-PII JSON webhook
  const genericPayload: Record<string, unknown> = {
    schema: "agy-fc-webhook-v1",
    eventType: event.eventType,
    severity: event.severity,
    familyIdShort,
    title,
    ...(event.bucketId ? { bucketId: event.bucketId } : {}),
    ...(typeof event.remainingPct === "number"
      ? { remainingPct: event.remainingPct }
      : {}),
    ...(event.resetAtMs && event.resetAtMs > 0
      ? { resetAtIso: new Date(event.resetAtMs).toISOString() }
      : {}),
    ...(event.grantStatus ? { grantStatus: event.grantStatus } : {}),
    ...(typeof event.extraPct === "number" ? { extraPct: event.extraPct } : {}),
    ...(typeof event.approveCount === "number"
      ? { approveCount: event.approveCount }
      : {}),
    ...(typeof event.requiredApprovals === "number"
      ? { requiredApprovals: event.requiredApprovals }
      : {}),
    ...(typeof event.unattributedGapPct === "number"
      ? { unattributedGapPct: event.unattributedGapPct }
      : {}),
    ...(typeof event.ghostDropPct === "number"
      ? { ghostDropPct: event.ghostDropPct }
      : {}),
    ...(typeof event.daysRemaining === "number"
      ? { daysRemaining: event.daysRemaining }
      : {}),
    ...(typeof event.queueDepth === "number"
      ? { queueDepth: event.queueDepth }
      : {}),
    ...(event.violationKind ? { violationKind: event.violationKind } : {}),
    ...(event.actorRole ? { actorRole: event.actorRole } : {}),
    ...(event.detailCode ? { detailCode: event.detailCode } : {}),
    dashboardUrl,
    occurredAtIso,
  };

  const body = JSON.stringify(genericPayload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Agy-Event": event.eventType,
  };
  if (opts.secretToken && opts.secretToken.trim().length > 0) {
    const sigHex = await hmacSha256Hex(opts.secretToken.trim(), body);
    headers["X-Agy-Webhook-Signature"] = `sha256=${sigHex}`;
  }
  return {
    contentType: "application/json; charset=utf-8",
    body,
    headers,
  };
}
