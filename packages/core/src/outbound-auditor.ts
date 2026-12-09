import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { z } from "zod";
import {
  assertZeroForbiddenOutboundData,
  OutboundAuditEntrySchema,
  type OutboundAuditEntry,
} from "./schemas.ts";
import {
  ensureDirSync,
  safeUnlinkSync,
  withWindowsFsRetrySync,
} from "./win32-fs-safe.ts";

export const DEFAULT_AUDIT_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB x 2 rolling files (`docs/03` §4.3)
export const DEFAULT_MAX_OUTBOUND_BODY_BYTES = 64 * 1024; // 64 KiB cap for `/pulse` & `/enroll`

export function resolveDefaultOutboundAuditLogPath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const localAppData =
    env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(
    localAppData,
    "agy-family-control",
    "audit",
    "outbound-audit.jsonl",
  );
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "127.0.0.1" || lower === "localhost" || lower === "[::1]";
}

/**
 * Enforces HTTPS-only transport (except explicit localhost in dev/test), zero embedded URL credentials,
 * and zero query-string PII leakage before opening any socket.
 */
export function validateOutboundTargetUrl(
  rawUrl: string,
  options?: { allowLocalhostHttp?: boolean },
): { sanitizedOriginAndPath: string; endpointPath: string; parsedUrl: URL } {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid outbound URL: ${rawUrl}`);
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("Embedded credentials in outbound URL are strictly prohibited");
  }

  const isLocal = isLoopbackHost(parsedUrl.hostname);
  const allowedSecureProtocols = new Set(["https:", "wss:"]);
  const allowedLocalProtocols = new Set(["http:", "ws:", "https:", "wss:"]);

  if (options?.allowLocalhostHttp && isLocal) {
    if (!allowedLocalProtocols.has(parsedUrl.protocol)) {
      throw new Error(`Disallowed local protocol: ${parsedUrl.protocol}`);
    }
  } else if (!allowedSecureProtocols.has(parsedUrl.protocol)) {
    throw new Error(
      `Insecure outbound protocol "${parsedUrl.protocol}" rejected: HTTPS/WSS is strictly required`,
    );
  }

  // Ensure query parameters carry zero forbidden PII
  const queryObj: Record<string, string> = {};
  for (const [k, v] of parsedUrl.searchParams.entries()) {
    queryObj[k] = v;
  }
  assertZeroForbiddenOutboundData(queryObj, "$.urlQuery");

  const endpointPath = `${parsedUrl.pathname}${parsedUrl.search}`;
  const sanitizedOriginAndPath = `${parsedUrl.origin}${endpointPath}`;
  return { sanitizedOriginAndPath, endpointPath, parsedUrl };
}

/**
 * Appends a validated `OutboundAuditEntry` to `outbound-audit.jsonl` with automatic `5 MiB x 2` file rotation.
 */
export function recordOutboundAudit(
  entryInput: OutboundAuditEntry,
  options?: {
    auditFilePath?: string;
    maxFileBytes?: number;
  },
): OutboundAuditEntry {
  assertZeroForbiddenOutboundData(entryInput.payload, "$.audit.payload");
  const validatedEntry = OutboundAuditEntrySchema.parse(entryInput);

  const auditPath = path.resolve(
    options?.auditFilePath ?? resolveDefaultOutboundAuditLogPath(),
  );
  const maxBytes = options?.maxFileBytes ?? DEFAULT_AUDIT_MAX_FILE_BYTES;
  ensureDirSync(path.dirname(auditPath));

  const line = `${JSON.stringify(validatedEntry)}\n`;
  const lineBytes = Buffer.byteLength(line, "utf8");

  withWindowsFsRetrySync(() => {
    let currentSize = 0;
    if (fs.existsSync(auditPath)) {
      currentSize = fs.statSync(auditPath).size;
    }

    if (currentSize > 0 && currentSize + lineBytes > maxBytes) {
      const backupPath = `${auditPath.replace(/\.jsonl$/i, "")}.1.jsonl`;
      safeUnlinkSync(backupPath);
      fs.renameSync(auditPath, backupPath);
    }

    fs.appendFileSync(auditPath, line, { encoding: "utf8", mode: 0o600 });
  });

  return validatedEntry;
}

/**
 * Reads the most recent entries from `outbound-audit.jsonl` (and `.1.jsonl` if needed) for the
 * MCP App "What Was Sent" Privacy Transparency Inspector (`docs/03` §4.3).
 */
export function readRecentOutboundAuditEntries(options?: {
  auditFilePath?: string;
  limit?: number;
}): OutboundAuditEntry[] {
  const auditPath = path.resolve(
    options?.auditFilePath ?? resolveDefaultOutboundAuditLogPath(),
  );
  const backupPath = `${auditPath.replace(/\.jsonl$/i, "")}.1.jsonl`;
  const limit = Math.max(1, Math.min(500, options?.limit ?? 50));

  const lines: string[] = [];
  for (const file of [backupPath, auditPath]) {
    if (!fs.existsSync(file)) {
      continue;
    }
    const text = withWindowsFsRetrySync(() => fs.readFileSync(file, "utf8"));
    for (const ln of text.split(/\r?\n/)) {
      const trimmed = ln.trim();
      if (trimmed.length > 0) {
        lines.push(trimmed);
      }
    }
  }

  const tail = lines.slice(-limit).reverse();
  const entries: OutboundAuditEntry[] = [];
  for (const rawLine of tail) {
    try {
      entries.push(OutboundAuditEntrySchema.parse(JSON.parse(rawLine)));
    } catch {
      // Skip malformed historical line if interrupted by power loss
    }
  }
  return entries;
}

export interface AuditedFetchParams<TPayload> {
  readonly url: string;
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly payload?: TPayload;
  readonly schema?: z.ZodType<TPayload>;
  readonly headers?: Record<string, string>;
  readonly dryRun?: boolean;
  readonly maxBodyBytes?: number;
  readonly auditFilePath?: string;
  readonly maxAuditFileBytes?: number;
  readonly allowLocalhostHttp?: boolean;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof globalThis.fetch;
}

export interface AuditedFetchResult {
  readonly dryRun: boolean;
  readonly serializedBody: string | null;
  readonly byteLength: number;
  readonly auditEntry: OutboundAuditEntry;
  readonly response: Response | null;
}

/**
 * Single Choke-Point Network Egress Gate (`docs/03` §4.3):
 * 1) Validates target URL (`https://` only, zero credentials, zero query PII);
 * 2) Scans payload against 12-category forbidden data denylist AND closed Zod `.strict()` schema BEFORE socket open;
 * 3) Enforces body byte cap (`64 KiB` default) and `redirect: "error"` (blocks `301`/`302` redirect hijacking);
 * 4) Appends exact outbound payload & status code to `outbound-audit.jsonl` (supports `dryRun: true` zero-network preview).
 */
export async function auditedFetch<TPayload = undefined>(
  params: AuditedFetchParams<TPayload>,
): Promise<AuditedFetchResult> {
  const { sanitizedOriginAndPath, endpointPath } = validateOutboundTargetUrl(
    params.url,
    { allowLocalhostHttp: params.allowLocalhostHttp },
  );

  // Inspect custom headers for accidental secret/email/IP leakage
  if (params.headers) {
    for (const [hk, hv] of Object.entries(params.headers)) {
      assertZeroForbiddenOutboundData(hv, `$.headers.${hk}`);
    }
  }

  let validatedPayload: unknown = null;
  let serializedBody: string | null = null;
  let byteLength = 0;

  if (params.payload !== undefined) {
    // 1. 12-category denylist scan first
    assertZeroForbiddenOutboundData(params.payload, "$.payload");
    // 2. Closed Zod strict schema validation
    validatedPayload = params.schema
      ? params.schema.parse(params.payload)
      : params.payload;
    serializedBody = JSON.stringify(validatedPayload);
    byteLength = Buffer.byteLength(serializedBody, "utf8");

    const maxBody = params.maxBodyBytes ?? DEFAULT_MAX_OUTBOUND_BODY_BYTES;
    if (byteLength > maxBody) {
      throw new RangeError(
        `Outbound payload size (${byteLength} bytes) exceeds hard cap (${maxBody} bytes)`,
      );
    }
  }

  const dryRun = Boolean(params.dryRun);
  if (dryRun) {
    const auditEntry = recordOutboundAudit(
      {
        timestampMs: Date.now(),
        method: params.method,
        url: sanitizedOriginAndPath,
        endpointPath,
        byteLength,
        dryRun: true,
        statusCode: null,
        schemaValidated: true,
        payload: validatedPayload,
      },
      {
        auditFilePath: params.auditFilePath,
        maxFileBytes: params.maxAuditFileBytes,
      },
    );
    return {
      dryRun: true,
      serializedBody,
      byteLength,
      auditEntry,
      response: null,
    };
  }

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 8_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let statusCode: number | null = null;
  try {
    const headers: Record<string, string> = {
      ...(serializedBody !== null
        ? { "Content-Type": "application/json" }
        : {}),
      ...(params.headers ?? {}),
    };

    const response = await fetchFn(sanitizedOriginAndPath, {
      method: params.method,
      headers,
      body: serializedBody ?? undefined,
      redirect: "error", // Iron rule: reject all 301/302 redirects (e.g. interactive HTML login hijacking)
      signal: controller.signal,
    });
    statusCode = response.status;

    const auditEntry = recordOutboundAudit(
      {
        timestampMs: Date.now(),
        method: params.method,
        url: sanitizedOriginAndPath,
        endpointPath,
        byteLength,
        dryRun: false,
        statusCode,
        schemaValidated: true,
        payload: validatedPayload,
      },
      {
        auditFilePath: params.auditFilePath,
        maxFileBytes: params.maxAuditFileBytes,
      },
    );

    return {
      dryRun: false,
      serializedBody,
      byteLength,
      auditEntry,
      response,
    };
  } catch (err) {
    // Record attempted outbound payload even when transport fails/aborts so user has 100% visibility
    recordOutboundAudit(
      {
        timestampMs: Date.now(),
        method: params.method,
        url: sanitizedOriginAndPath,
        endpointPath,
        byteLength,
        dryRun: false,
        statusCode,
        schemaValidated: true,
        payload: validatedPayload,
      },
      {
        auditFilePath: params.auditFilePath,
        maxFileBytes: params.maxAuditFileBytes,
      },
    );
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
