import {
  type Env,
  base64OrUrlToBytes,
  bytesToBase64Url,
  getNowMs,
  sha256Hex,
  toArrayBuffer,
  utf8Bytes,
} from "./types.ts";

export const HUB_VERSION = "0.9.1";

export const DASHBOARD_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const HSTS_HEADER_VALUE = "max-age=63072000; includeSubDomains; preload";
const STATIC_CACHE_CONTROL = "private, max-age=300, must-revalidate";
const IMMUTABLE_CACHE_CONTROL = "private, max-age=31536000, immutable";

const staticEtagCache = new Map<string, string>();
const serverSecretKeyCache = new Map<string, Promise<CryptoKey>>();

export function isLocalLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return lower === "localhost" || lower === "127.0.0.1" || lower === "::1";
}

export function isInsecureHttpAllowed(url: URL, env?: Partial<Env>): boolean {
  if (
    (env?.ALLOW_INSECURE_HTTP_FOR_TESTS ?? "").trim().toLowerCase() === "true"
  ) {
    return true;
  }
  return isLocalLoopbackHostname(url.hostname);
}

export function isSingleOriginMode(env?: Partial<Env>): boolean {
  return (env?.SINGLE_ORIGIN_MODE ?? "").trim().toLowerCase() === "true";
}

export function buildDashboardSecurityHeaders(
  contentType: string,
  extraHeaders?: Record<string, string>,
): Headers {
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Content-Security-Policy", DASHBOARD_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  headers.set("Strict-Transport-Security", HSTS_HEADER_VALUE);
  headers.set("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return headers;
}

export function buildAgentHeaders(): Headers {
  const headers = new Headers();
  // A header leaves older strict response schemas intact, including on Node hosts without WS.
  headers.set("X-Agy-Release", HUB_VERSION);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Strict-Transport-Security", HSTS_HEADER_VALUE);
  headers.set("Cache-Control", "no-store");
  return headers;
}

/**
 * Enforces HTTPS transport in production (`P0-1`):
 * - `dashboard`: returns `308 Permanent Redirect` to `https://...`
 * - `agent`: returns `403 {"error":"https_required"}` with HSTS
 * Plain `http:` is permitted ONLY when `ALLOW_INSECURE_HTTP_FOR_TESTS === "true"`
 * or when targeting local loopback (`localhost` / `127.0.0.1` / `::1`).
 */
export function enforceHttpsTransport(
  url: URL,
  env: Env,
  routeKind: "dashboard" | "agent",
): Response | null {
  if (url.protocol === "https:") {
    return null;
  }
  if (isInsecureHttpAllowed(url, env)) {
    return null;
  }
  if (routeKind === "dashboard") {
    const httpsTarget = new URL(url.toString());
    httpsTarget.protocol = "https:";
    const headers = buildDashboardSecurityHeaders("text/plain; charset=utf-8", {
      Location: httpsTarget.toString(),
    });
    return new Response(null, { status: 308, headers });
  }
  const nowMs = getNowMs(env);
  return new Response(
    JSON.stringify({ error: "https_required", serverTimeMs: nowMs }),
    { status: 403, headers: buildAgentHeaders() },
  );
}

/**
 * Resolves the strict expected `origin` (`scheme://host[:port]`) for Dashboard
 * CSRF and WebSocket CSWSH validation.
 */
export function resolveExpectedDashboardOrigin(
  url: URL,
  expectedDashboardHost: string,
  env?: Partial<Env>,
): string {
  const allowHttp = isInsecureHttpAllowed(url, env) && url.protocol === "http:";
  const scheme = allowHttp ? "http:" : "https:";
  const cleanExpectedHost = expectedDashboardHost.trim().toLowerCase();
  if (cleanExpectedHost) {
    // Preserve explicit non-default port only when testing on localhost/custom port
    const hasExplicitPort =
      url.port &&
      ((scheme === "https:" && url.port !== "443") ||
        (scheme === "http:" && url.port !== "80"));
    const hostPart =
      hasExplicitPort && url.hostname.toLowerCase() === cleanExpectedHost
        ? `${cleanExpectedHost}:${url.port}`
        : cleanExpectedHost;
    return `${scheme}//${hostPart}`;
  }
  return `${scheme}//${url.host.toLowerCase()}`;
}

/**
 * Strict Origin + CSRF header validation for Dashboard HTTP mutations (`P1-11`).
 * Compares full `parsed.origin` (scheme + host + port), never hostname alone.
 */
export function validateDashboardMutationGuard(
  request: Request,
  expectedDashboardHost: string,
  url: URL,
  env?: Partial<Env>,
): string | null {
  const xrw = request.headers.get("X-Requested-With")?.trim();
  if (xrw !== "agy-fc-dashboard") {
    return "csrf_header_required";
  }

  const secFetchSite = request.headers.get("Sec-Fetch-Site")?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return "origin_mismatch";
  }

  const origin = request.headers.get("Origin")?.trim();
  if (!origin) {
    // Browser fetch requests carrying Sec-Fetch-Site must also carry Origin on mutations
    if (secFetchSite && secFetchSite !== "none") {
      return "origin_required";
    }
    return null;
  }

  try {
    const parsedOrigin = new URL(origin);
    const expectedOrigin = resolveExpectedDashboardOrigin(
      url,
      expectedDashboardHost,
      env,
    );
    if (parsedOrigin.origin.toLowerCase() !== expectedOrigin.toLowerCase()) {
      return "origin_mismatch";
    }
  } catch {
    return "origin_mismatch";
  }
  return null;
}

/**
 * Closes Dashboard Cross-Site WebSocket Hijacking (`P0-3`):
 * REQUIRES an `Origin` header on `GET /api/v1/dashboard/ws` whose exact
 * `parsed.origin` equals `https://<expectedDashboardHost>` (or `http://` only in test/localhost mode).
 */
export function validateDashboardWsOrigin(
  request: Request,
  expectedDashboardHost: string,
  url: URL,
  env?: Partial<Env>,
): string | null {
  const origin = request.headers.get("Origin")?.trim();
  if (!origin) {
    return "origin_required";
  }
  try {
    const parsedOrigin = new URL(origin);
    const expectedOrigin = resolveExpectedDashboardOrigin(
      url,
      expectedDashboardHost,
      env,
    );
    if (parsedOrigin.origin.toLowerCase() !== expectedOrigin.toLowerCase()) {
      return "origin_mismatch";
    }
  } catch {
    return "origin_mismatch";
  }
  return null;
}

/**
 * Computes and caches a deterministic strong build-hash ETag (`"<16-hex>"`) for static assets.
 */
export async function computeStaticAssetEtag(
  assetKey: string,
  content: string,
): Promise<{ etag: string; hashPrefix: string }> {
  const cachedKey = `${assetKey}:${content.length}`;
  let hashPrefix = staticEtagCache.get(cachedKey);
  if (!hashPrefix) {
    const fullHash = await sha256Hex(content);
    hashPrefix = fullHash.slice(0, 16);
    staticEtagCache.set(cachedKey, hashPrefix);
  }
  return { etag: `"${hashPrefix}"`, hashPrefix };
}

function ifNoneMatchMatches(headerValue: string | null, etag: string): boolean {
  if (!headerValue) return false;
  const trimmed = headerValue.trim();
  if (trimmed === "*") return true;
  const cleanTarget = etag.replace(/^W\//i, "");
  return trimmed
    .split(",")
    .map((part) => part.trim().replace(/^W\//i, ""))
    .some((candidate) => candidate === cleanTarget);
}

/**
 * Serves static assets (`/app.js`, `/app.css`, `/favicon.ico`, `/app.<hash>.{js,css}`)
 * with deterministic build-hash `ETag`, `304 Not Modified`, and safe private revalidating cache.
 */
export async function serveStaticAssetWithEtag(
  request: Request,
  opts: {
    assetKey: string;
    body: string;
    contentType: string;
    immutable?: boolean;
  },
): Promise<Response> {
  const { etag } = await computeStaticAssetEtag(opts.assetKey, opts.body);
  const cacheControl = opts.immutable
    ? IMMUTABLE_CACHE_CONTROL
    : STATIC_CACHE_CONTROL;
  const extraHeaders: Record<string, string> = {
    ETag: etag,
    "Cache-Control": cacheControl,
    Vary: "Accept-Encoding",
  };
  if (ifNoneMatchMatches(request.headers.get("If-None-Match"), etag)) {
    return new Response(null, {
      status: 304,
      headers: buildDashboardSecurityHeaders(opts.contentType, extraHeaders),
    });
  }
  return new Response(opts.body, {
    status: 200,
    headers: buildDashboardSecurityHeaders(opts.contentType, extraHeaders),
  });
}

// ============================================================================
// Semver Comparison Utilities (for HTTP 426 Version Gate & version.downgrade)
// ============================================================================

export function parseSemverTuple(raw: string | null | undefined): [number, number, number] | null {
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.trim().replace(/^v/i, "");
  const m = clean.match(/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})(?:[-+][0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a: string | null | undefined, b: string | null | undefined): number | null {
  const ta = parseSemverTuple(a);
  const tb = parseSemverTuple(b);
  if (!ta || !tb) return null;
  for (let i = 0; i < 3; i++) {
    if (ta[i]! !== tb[i]!) {
      return ta[i]! > tb[i]! ? 1 : -1;
    }
  }
  return 0;
}

// ============================================================================
// Server-Side Secret Encryption at Rest (AES-256-GCM via Worker Secret HKDF)
// Protects webhook `secret_token` and embedded bot tokens in D1 at rest.
// ============================================================================

const SEALED_SECRET_PREFIX = "swh1.";

async function deriveServerSecretAesKey(secretMaterial: string): Promise<CryptoKey> {
  const existing = serverSecretKeyCache.get(secretMaterial);
  if (existing) return existing;

  const promise = (async () => {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      toArrayBuffer(utf8Bytes(secretMaterial)),
      "HKDF",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: toArrayBuffer(utf8Bytes("agy-fc-webhook-secret-salt-v1")),
        info: toArrayBuffer(utf8Bytes("agy-fc-webhook-aes256gcm-v1")),
      },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  })();

  if (serverSecretKeyCache.size > 16) {
    serverSecretKeyCache.clear();
  }
  serverSecretKeyCache.set(secretMaterial, promise);
  return promise;
}

function getWebhookSecretCandidates(env?: Partial<Env>): string[] {
  const explicit = env?.WEBHOOK_ENCRYPTION_KEY?.trim() ?? "";
  if (explicit) {
    return [explicit];
  }
  const primary = env?.SERVER_ACCESS_PEPPER?.trim() ?? "";
  if (primary.length < 16) {
    return primary ? [primary] : [];
  }
  const seen = new Set<string>([primary]);
  const out = [primary];
  const rawLegacy = env?.LEGACY_SERVER_ACCESS_PEPPERS?.trim() ?? "";
  if (rawLegacy) {
    for (const part of rawLegacy.split(",")) {
      const p = part.trim();
      if (p.length >= 16 && !seen.has(p)) {
        seen.add(p);
        out.push(p);
        if (out.length >= 9) break;
      }
    }
  }
  return out;
}

function getWebhookSecretMaterial(env?: Partial<Env>): string {
  return getWebhookSecretCandidates(env)[0] ?? "";
}

export async function encryptServerSecret(
  env: Partial<Env> | undefined,
  plaintext: string | null | undefined,
  aadContext: string,
): Promise<string | null> {
  if (plaintext === null || plaintext === undefined || plaintext === "") {
    return null;
  }
  if (plaintext.startsWith(SEALED_SECRET_PREFIX)) {
    return plaintext;
  }
  const secretMat = getWebhookSecretMaterial(env);
  if (!secretMat) {
    return plaintext;
  }
  const key = await deriveServerSecretAesKey(secretMat);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(utf8Bytes(aadContext)),
    },
    key,
    toArrayBuffer(utf8Bytes(plaintext)),
  );
  return `${SEALED_SECRET_PREFIX}${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ct))}`;
}

export async function decryptServerSecret(
  env: Partial<Env> | undefined,
  stored: string | null | undefined,
  aadContext: string,
): Promise<string | null> {
  if (stored === null || stored === undefined || stored === "") {
    return null;
  }
  if (!stored.startsWith(SEALED_SECRET_PREFIX)) {
    // Backward compatibility with legacy plaintext rows created before v0.7.0
    return stored;
  }
  const candidates = getWebhookSecretCandidates(env);
  if (candidates.length === 0) {
    return null;
  }
  const parts = stored.slice(SEALED_SECRET_PREFIX.length).split(".");
  if (parts.length !== 2) return null;
  const iv = base64OrUrlToBytes(parts[0]!);
  const ct = base64OrUrlToBytes(parts[1]!);
  if (!iv || iv.byteLength !== 12 || !ct || ct.byteLength < 17) return null;
  for (const secretMat of candidates) {
    try {
      const key = await deriveServerSecretAesKey(secretMat);
      const pt = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: toArrayBuffer(iv),
          additionalData: toArrayBuffer(utf8Bytes(aadContext)),
        },
        key,
        toArrayBuffer(ct),
      );
      return new TextDecoder("utf-8", { fatal: true }).decode(pt);
    } catch {
      // Try next candidate pepper (if WEBHOOK_ENCRYPTION_KEY is unset and legacy peppers are configured)
    }
  }
  return null;
}
